begin;
alter table public.course_configuration add column approval_mode text not null default 'manual' check(approval_mode in('manual','automatic'));
alter table public.course_evidence add column approval_method text not null default 'manual' check(approval_method in('manual','automatic','bulk_policy'));
alter table public.course_reviews add column approval_method text not null default 'manual' check(approval_method in('manual','automatic','bulk_policy'));
alter table public.course_reviews alter column reviewer_id drop not null;
create function ssg_private.course_official_name(value text) returns boolean language sql immutable set search_path='' as $$
 select length(trim(coalesce(value,''))) between 2 and 160 and value !~ '[[:cntrl:]]' and lower(trim(value)) not in('pending','name pending','unknown','not provided','n/a','under review','student')
$$;
create function ssg_private.course_profile_ready(eid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.course_enrollments e join public.profiles p on p.id=e.user_id where e.id=eid
 and e.name_confirmed_at is not null and e.registration_completed_at is not null and ssg_private.course_official_name(e.certificate_name)
 and p.phone ~ '^[0-9]{10}$' and length(trim(p.country)) between 2 and 80 and length(trim(p.institution)) between 2 and 180
 and length(trim(p.degree)) between 2 and 120 and length(trim(p.specialization)) between 2 and 120 and length(trim(p.academic_year)) between 1 and 40)
$$;
revoke all on function ssg_private.course_official_name(text),ssg_private.course_profile_ready(uuid) from public,anon,authenticated;
create or replace function ssg_private.course_owner(p_enrollment uuid) returns boolean language sql stable security definer set search_path='' as $$
 select ssg_private.course_identity() and exists(select from public.course_enrollments e where e.id=p_enrollment and e.user_id=auth.uid() and e.status='active' and ssg_private.course_profile_ready(e.id))
$$;
alter function ssg_private.course_registration(text,jsonb) rename to course_registration_before_profile_gate;
revoke all on function ssg_private.course_registration_before_profile_gate(text,jsonb) from public,anon,authenticated;
create function ssg_private.course_registration(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;begin
 if p_action='complete' and (not ssg_private.course_official_name(p_data->>'name') or p_data->>'name_confirmed' is distinct from 'true') then raise exception 'Enter and confirm your official name; placeholders such as Pending are not accepted.';end if;
 result:=ssg_private.course_registration_before_profile_gate(p_action,p_data);
 if p_action='state' then result:=result||jsonb_build_object('completed',ssg_private.course_profile_ready((result->>'enrollment_id')::uuid),'action_required','Complete or correct your official name and required profile details to proceed.');end if;
 return result;
end $$;
revoke all on function ssg_private.course_registration(text,jsonb) from public,anon;
grant execute on function ssg_private.course_registration(text,jsonb) to authenticated;
create function ssg_private.course_accept_policy(evidence_id uuid,method text,actor uuid default null) returns boolean language plpgsql security definer set search_path='' as $$
declare ev public.course_evidence;v public.course_submission_versions;begin
 if method not in('automatic','bulk_policy') then raise exception 'Unknown approval method';end if;
 select * into ev from public.course_evidence where id=evidence_id for update;
 if ev.id is null or ev.status='approved' then return false;end if;
 select * into v from public.course_submission_versions where id=ev.current_version_id and enrollment_id=ev.enrollment_id and slot=ev.slot;
 if v.id is null or not exists(select from storage.objects o where o.bucket_id='course-evidence' and o.name=v.object_path and (o.metadata->>'size')::bigint=v.byte_size and o.metadata->>'mimetype'=v.mime_type) then return false;end if;
 insert into public.course_reviews(submission_id,decision,feedback,checklist,reviewer_id,approval_method)
 values(v.id,'approved','Submitted and accepted under the course automatic-approval policy. No manual academic or issuer verification was performed.','{"policy_acceptance":true,"manual_verification":false}',actor,method);
 update public.course_evidence set status='approved',approval_method=method,feedback='Submitted and accepted under the course automatic-approval policy. No manual academic or issuer verification was performed.',reviewed_at=now(),reviewed_by=null where id=ev.id;
 insert into public.course_audit(actor_id,enrollment_id,action,detail) values(actor,ev.enrollment_id,'course.policy_accepted',jsonb_build_object('submission_id',v.id,'version',v.version,'slot',v.slot,'approval_method',method));
 if ssg_private.course_profile_ready(ev.enrollment_id) and ssg_private.course_complete(ev.enrollment_id) then perform ssg_private.issue_course_credential(ev.enrollment_id);end if;
 return true;
end $$;
revoke all on function ssg_private.course_accept_policy(uuid,text,uuid) from public,anon,authenticated;
create function ssg_private.course_approval_trigger() returns trigger language plpgsql security definer set search_path='' as $$begin
 if (select c.approval_mode from public.course_configuration c join public.course_enrollments e on e.course_id=c.course_id where e.id=new.enrollment_id)='automatic' then perform ssg_private.course_accept_policy(new.id,'automatic',null);end if;
 return new;
end $$;
revoke all on function ssg_private.course_approval_trigger() from public,anon,authenticated;
create trigger course_apply_approval_policy after insert or update of current_version_id on public.course_evidence for each row execute function ssg_private.course_approval_trigger();
create function ssg_private.course_review_method_trigger() returns trigger language plpgsql security definer set search_path='' as $$begin
 if new.current_version_id is distinct from old.current_version_id or new.reviewed_by is not null then new.approval_method:='manual';end if;return new;
end $$;
revoke all on function ssg_private.course_review_method_trigger() from public,anon,authenticated;
create trigger course_track_review_method before update on public.course_evidence for each row execute function ssg_private.course_review_method_trigger();
alter function ssg_private.course_finish(uuid,text) rename to course_finish_before_approval_policy;
revoke all on function ssg_private.course_finish_before_approval_policy(uuid,text) from public,anon,authenticated;
create function ssg_private.course_finish(p_ticket uuid,p_secret text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; details jsonb;begin
 perform pg_advisory_xact_lock(170326,1);
 result:=ssg_private.course_finish_before_approval_policy(p_ticket,p_secret);
 select jsonb_build_object('status',e.status,'approval_method',e.approval_method,'version',v.version) into details from ssg_private.course_upload_tickets t join public.course_evidence e on (e.enrollment_id,e.slot)=(t.enrollment_id,t.slot) join public.course_submission_versions v on v.id=e.current_version_id where t.id=p_ticket;
 return result||coalesce(details,'{}');
end $$;
revoke all on function ssg_private.course_finish(uuid,text) from public,anon;
grant execute on function ssg_private.course_finish(uuid,text) to authenticated;
create function ssg_private.course_approval_admin(v jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare eid uuid;cid uuid;accepted int:=0;begin
 if not coalesce(ssg_private.course_admin(),false) then raise exception 'Administrator MFA is required.';end if;
 if v->>'action' not in('set_mode','approve_all') then raise exception 'Unknown approval action';end if;
 perform pg_advisory_xact_lock(170326,1);
 select id into cid from public.courses where slug='power-bi-applied-analytics';
 if v->>'action'='set_mode' then
 if coalesce(v->>'mode','') not in('manual','automatic') then raise exception 'Choose manual or automatic.';end if;
 update public.course_configuration set approval_mode=v->>'mode',updated_at=now() where course_id=cid;
 insert into public.course_audit(actor_id,action,detail) values(auth.uid(),'course.approval_mode_changed',jsonb_build_object('mode',v->>'mode'));
 end if;
 if v->>'action'='approve_all' or v->>'mode'='automatic' then
 for eid in select ev.id from public.course_evidence ev join public.course_enrollments e on e.id=ev.enrollment_id where e.course_id=cid and ev.status<>'approved' order by ev.id loop
 if ssg_private.course_accept_policy(eid,'bulk_policy',auth.uid()) then accepted:=accepted+1;end if;
 end loop;end if;
 return jsonb_build_object('ok',true,'accepted',accepted,'mode',(select approval_mode from public.course_configuration where course_id=cid));
end $$;
create function public.ssg_course_approval_admin(p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.course_approval_admin(p_data)$$;
revoke all on function ssg_private.course_approval_admin(jsonb),public.ssg_course_approval_admin(jsonb) from public,anon;
grant execute on function ssg_private.course_approval_admin(jsonb),public.ssg_course_approval_admin(jsonb) to authenticated;
-- Owner requested automatic acceptance of all existing current submissions. Old versions and grades remain unchanged.
do $backlog$declare evidence_key uuid;actor uuid;begin
 select p.id into actor from public.profiles p join public.user_roles r on r.user_id=p.id where p.status='active' and r.role in('administrator','super_admin') order by p.created_at limit 1;
 update public.course_configuration set approval_mode='automatic' where course_id=(select id from public.courses where slug='power-bi-applied-analytics');
 for evidence_key in select ev.id from public.course_evidence ev join public.course_enrollments e on e.id=ev.enrollment_id where e.course_id=(select id from public.courses where slug='power-bi-applied-analytics') and ev.status<>'approved' order by ev.id loop
 perform ssg_private.course_accept_policy(evidence_key,'bulk_policy',actor);
 end loop;
end $backlog$;

-- Publish the actual objective score immediately without inventing a practical grade.
alter function public.ssg_exam(text,jsonb) rename to ssg_exam_before_score_summary;
revoke all on function public.ssg_exam_before_score_summary(text,jsonb) from public,anon,authenticated;
create function ssg_private.exam_score_summary(action text,data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;a ssg_private.exam_attempts;begin
 result:=public.ssg_exam_before_score_summary(action,data);
 if result->'attempt' is not null then
 select * into a from ssg_private.exam_attempts where id=(result->'attempt'->>'id')::uuid;
 if a.id is not null and ssg_private.course_owner(a.enrollment_id) and a.status<>'in_progress' then
 result:=jsonb_set(result,'{attempt}',(result->'attempt')||jsonb_build_object('mcq_marks',a.mcq_marks,'dashboard_status',case when a.operation_verified and a.operation_path is not null then 'submitted' else 'not_submitted' end));
 end if;end if;return result;
end $$;
create function public.ssg_exam(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select ssg_private.exam_score_summary(p_action,p_data)$$;
revoke all on function ssg_private.exam_score_summary(text,jsonb),public.ssg_exam(text,jsonb) from public,anon;
grant execute on function ssg_private.exam_score_summary(text,jsonb),public.ssg_exam(text,jsonb) to authenticated;

-- Let open student portals detect coursework approvals without waiting for an exam-grade change.
alter function ssg_private.course_academic_status() rename to course_academic_status_before_acceptance;
revoke all on function ssg_private.course_academic_status_before_acceptance() from public,anon,authenticated;
create function ssg_private.course_academic_status() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;begin
 result:=ssg_private.course_academic_status_before_acceptance();
 return result||jsonb_build_object('submissions',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'slot',v.slot,'status',v.status,'version',v.current_version_id,'approval_method',v.approval_method) order by v.slot) from public.course_evidence v join public.course_enrollments e on e.id=v.enrollment_id where e.user_id=auth.uid() and e.course_id=(select id from public.courses where slug='power-bi-applied-analytics')),'[]'));
end $$;
revoke all on function ssg_private.course_academic_status() from public,anon;
grant execute on function ssg_private.course_academic_status() to authenticated;
commit;
