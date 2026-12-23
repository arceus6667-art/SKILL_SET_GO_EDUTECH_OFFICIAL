begin;
update public.batches set published=true,registration_mode='internal',academic_status='active',announcement_enabled=true,capacity=coalesce(capacity,120),closes_at='2027-01-14 23:59:00+05:30',updated_at=now() where code='SSG-JAN-2027';
update public.batches set announcement_enabled=false where code='SSG-DEC-2026';
do $templates$ declare actor uuid; item jsonb; rid uuid;begin
 select p.id into actor from public.profiles p join public.user_roles r on r.user_id=p.id where p.status='active' and r.role in('administrator','super_admin') order by p.created_at limit 1;
 if actor is null then raise exception 'Active administrator required';end if;
 for item in select * from jsonb_array_elements('[
 {"kind":"internship_completion","body":"This certifies that {name} has completed the {domain} internship with Skill Set Go Edutech from {start} to {end}. Completion is based on approval of all four weekly submissions and verification of the required external credentials. This document records verified completion of the internship requirements."},
 {"kind":"internship_appreciation","body":"Skill Set Go Edutech appreciates the participation and completion of {name} in the {domain} internship from {start} to {end}. The learner has fulfilled the required weekly submissions and external credential verification. We acknowledge the practical work submitted and approved through the internship programme."},
 {"kind":"internship_recommendation","body":"Skill Set Go Edutech confirms that {name} has completed the {domain} internship from {start} to {end}, including the required practical submissions and external credential verification. On the basis of this verified completion, we recommend the learner for consideration for further learning and entry-level opportunities relevant to this domain. This recommendation confirms completion and does not guarantee employment or independently assessed professional proficiency."}
 ]') loop
 if not exists(select from public.internship_document_templates where kind=item->>'kind' and active) then
 insert into public.internship_document_templates(kind,version,body,signatory,approved_by) values(item->>'kind','2027.01.institutional-v1',item->>'body','Academic Administration, Skill Set Go Edutech',actor) returning id into rid;
 insert into public.audit_logs(actor_id,action,entity_id) values(actor,'internship.template_configured_by_owner_request',rid);
 end if;end loop;end $templates$;
alter table public.profiles add column must_change_password boolean not null default false;
create table ssg_private.student_account_jobs(id uuid primary key default gen_random_uuid(),email text not null unique,student_id text not null unique,name text not null,batch_id uuid not null references public.batches(id),domain_id uuid not null references public.internship_domains(id),reason text not null,created_by uuid not null references public.profiles(id),created_at timestamptz not null default now(),user_id uuid references auth.users(id),enrollment_id uuid references public.enrollments(id));
create table ssg_private.student_bootstrap(user_id uuid primary key references auth.users(id),initial_password_hash text not null,completed_at timestamptz);
alter table ssg_private.student_account_jobs enable row level security;
alter table ssg_private.student_bootstrap enable row level security;
revoke all on ssg_private.student_account_jobs,ssg_private.student_bootstrap from public,anon,authenticated;
create function ssg_private.account_creation_context(v jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
 declare j ssg_private.student_account_jobs; uid uuid; email text:=lower(trim(v->>'email')); code text:=upper(trim(v->>'student_id'));hits int;begin
 if not ssg_private.internship_staff() or not exists(select from public.user_roles where user_id=auth.uid() and role in('administrator','super_admin')) then return '{"status":"denied"}';end if;
 if coalesce(email,'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or length(email)>254 or coalesce(code,'') !~ '^[A-Z0-9-]{4,32}$' or length(trim(coalesce(v->>'name',''))) not between 2 and 140 or length(trim(coalesce(v->>'reason',''))) not between 3 and 1000 then return '{"status":"invalid"}';end if;
 perform pg_advisory_xact_lock(hashtextextended(email,1702));
 select * into j from ssg_private.student_account_jobs x where x.email=email;
 if j.id is not null and (j.created_by<>auth.uid() or j.student_id<>code or j.batch_id<>(v->>'batch')::uuid or j.domain_id<>(v->>'domain')::uuid) then return '{"status":"existing_request"}';end if;
 if j.enrollment_id is not null then return jsonb_build_object('status','complete','student_id',j.student_id,'enrollment',j.enrollment_id);end if;
 select u.id into uid from auth.users u where lower(u.email)=email;
 if uid is not null and not exists(select from auth.users u where u.id=uid and u.raw_app_meta_data->>'ssg_manual_job'=j.id::text) then return '{"status":"existing_identity"}';end if;
 if exists(select from public.profiles p where upper(p.student_id)=code and p.id is distinct from uid) then return '{"status":"duplicate_student_id"}';end if;
 if not exists(select from public.batches b where b.id=(v->>'batch')::uuid and b.published and b.registration_mode='internal' and now()>=b.opens_at and now()<b.closes_at) or not exists(select from public.internship_domains d where d.id=(v->>'domain')::uuid and d.published and d.enrollment_enabled) then return '{"status":"registration_closed"}';end if;
 insert into ssg_private.rate_buckets(bucket,window_start,hits) values('manual-account:'||auth.uid(),date_trunc('minute',now()),1) on conflict(bucket,window_start) do update set hits=ssg_private.rate_buckets.hits+1 where ssg_private.rate_buckets.hits<4 returning ssg_private.rate_buckets.hits into hits;
 if hits is null then return '{"status":"limited"}';end if;
 if j.id is null then insert into ssg_private.student_account_jobs(email,student_id,name,batch_id,domain_id,reason,created_by) values(email,code,trim(v->>'name'),(v->>'batch')::uuid,(v->>'domain')::uuid,trim(v->>'reason'),auth.uid()) returning * into j;end if;
 return jsonb_build_object('status','ok','job',j.id,'email',j.email,'existing_user',uid);
end $$;
create function public.ssg_account_creation_context(p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.account_creation_context(p_data)$$;
revoke all on function ssg_private.account_creation_context(jsonb),public.ssg_account_creation_context(jsonb) from public,anon,authenticated;
grant execute on function ssg_private.account_creation_context(jsonb),public.ssg_account_creation_context(jsonb) to authenticated;
create function ssg_private.account_creation_finish(actor uuid,job uuid,uid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
 declare j ssg_private.student_account_jobs; eid uuid; initial_hash text;begin
 if auth.jwt()->>'role' is distinct from 'service_role' or not exists(select from public.profiles p join public.user_roles r on r.user_id=p.id where p.id=actor and p.status='active' and r.role in('administrator','super_admin')) then return '{"status":"denied"}';end if;
 select * into j from ssg_private.student_account_jobs where id=job for update;
 if j.id is null or j.created_by<>actor then return '{"status":"denied"}';end if;
 if j.enrollment_id is not null then return jsonb_build_object('status','ok','enrollment',j.enrollment_id,'student_id',j.student_id);end if;
 select encrypted_password into initial_hash from auth.users where id=uid and lower(email)=j.email and raw_app_meta_data->>'ssg_manual_job'=j.id::text;
 if initial_hash is null or initial_hash='' or exists(select from public.user_roles where user_id=uid and role<>'student') then return '{"status":"identity_mismatch"}';end if;
 perform 1 from public.batches where id=j.batch_id and published and registration_mode='internal' and now()<closes_at and now()>=opens_at for update;
 if not found then return '{"status":"registration_closed"}';end if;
 if exists(select from public.enrollments where user_id=uid and batch_id=j.batch_id) then return '{"status":"existing_enrollment"}';end if;
 insert into public.profiles(id,display_name,student_id,status,must_change_password) values(uid,j.name,j.student_id,'active',true);
 insert into public.user_roles(user_id,role) values(uid,'student');
 insert into ssg_private.student_bootstrap(user_id,initial_password_hash) values(uid,initial_hash);
 insert into public.enrollments(user_id,batch_id,domain_id,status,start_date) select uid,j.batch_id,j.domain_id,'active',(starts_at at time zone 'Asia/Kolkata')::date from public.batches where id=j.batch_id returning id into eid;
 update ssg_private.student_account_jobs set user_id=uid,enrollment_id=eid where id=job;
 insert into public.audit_logs(actor_id,action,entity_id) values(actor,'internship.manual_student_access_created',eid);
 return jsonb_build_object('status','ok','enrollment',eid,'student_id',j.student_id);
end $$;
create function public.ssg_account_creation_finish(p_actor uuid,p_job uuid,p_user uuid) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.account_creation_finish(p_actor,p_job,p_user)$$;
revoke all on function ssg_private.account_creation_finish(uuid,uuid,uuid),public.ssg_account_creation_finish(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function ssg_private.account_creation_finish(uuid,uuid,uuid),public.ssg_account_creation_finish(uuid,uuid,uuid) to service_role;
create function ssg_private.password_change_complete() returns jsonb language plpgsql security definer set search_path='' as $$begin
 if not exists(select from auth.users where id=auth.uid() and email_confirmed_at is not null) then return '{"status":"denied"}';end if;
 if exists(select from ssg_private.student_bootstrap b join auth.users u on u.id=b.user_id where b.user_id=auth.uid() and b.completed_at is null and b.initial_password_hash=u.encrypted_password) then return '{"status":"new_password_required"}';end if;
 update public.profiles set must_change_password=false where id=auth.uid();
 update ssg_private.student_bootstrap set completed_at=coalesce(completed_at,now()) where user_id=auth.uid();
 insert into public.audit_logs(actor_id,action,entity_id) values(auth.uid(),'internship.student_password_changed',auth.uid());return '{"status":"ok"}';end $$;
create function public.ssg_password_change_complete() returns jsonb language sql security invoker set search_path='' as $$select ssg_private.password_change_complete()$$;
revoke all on function ssg_private.password_change_complete(),public.ssg_password_change_complete() from public,anon,authenticated;
grant execute on function ssg_private.password_change_complete(),public.ssg_password_change_complete() to authenticated;
do $guards$declare fn text;begin
 select pg_get_functiondef('ssg_private.internship_owner(uuid)'::regprocedure) into fn;
 fn:=replace(fn,'p.status=''active''','p.status=''active'' and not p.must_change_password');execute fn;
end $guards$;
commit;
