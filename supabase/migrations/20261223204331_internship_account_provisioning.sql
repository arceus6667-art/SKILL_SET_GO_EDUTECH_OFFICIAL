begin;
create function ssg_private.internship_provision_context(app uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.applications; hits integer;begin
 if not ssg_private.internship_staff() or not exists(select from public.user_roles where user_id=auth.uid() and role in('administrator','super_admin')) then return '{"status":"denied"}';end if;
 insert into ssg_private.rate_buckets(bucket,window_start,hits) values('internship-provision:'||auth.uid(),date_trunc('minute',now()),1)
 on conflict(bucket,window_start) do update set hits=ssg_private.rate_buckets.hits+1 where ssg_private.rate_buckets.hits<4 returning ssg_private.rate_buckets.hits into hits;
 if hits is null then return '{"status":"limited"}';end if;
 select * into a from public.applications where id=app;
 if a.id is null or not ssg_private.paid_approval(app) then return '{"status":"verified_payment_and_approval_required"}';end if;
 if exists(select from auth.users u join public.user_roles r on r.user_id=u.id where lower(u.email)=a.email and r.role<>'student') then return '{"status":"staff_identity"}';end if;
 if exists(select from auth.users u join public.profiles p on p.id=u.id where lower(u.email)=a.email and p.status='suspended') then return '{"status":"suspended"}';end if;
 return jsonb_build_object('status','ok','email',a.email,'name',a.legal_name,'existing_user',(select id from auth.users where lower(email)=a.email limit 1));
end $$;
create function public.ssg_internship_provision_context(p_application uuid) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.internship_provision_context(p_application)$$;
revoke all on function ssg_private.internship_provision_context(uuid),public.ssg_internship_provision_context(uuid) from public,anon,authenticated;
grant execute on function ssg_private.internship_provision_context(uuid),public.ssg_internship_provision_context(uuid) to authenticated;

create function ssg_private.internship_provision_finish(actor uuid,app uuid,uid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare a public.applications; e public.enrollments; p public.profiles; student_code text;begin
 if auth.jwt()->>'role' is distinct from 'service_role' or not exists(select from public.profiles p join public.user_roles r on r.user_id=p.id where p.id=actor and p.status='active' and r.role in('administrator','super_admin')) then return '{"status":"denied"}';end if;
 select * into a from public.applications where id=app for update;
 if a.id is null or not ssg_private.paid_approval(app) then return '{"status":"verified_payment_and_approval_required"}';end if;
 if not exists(select from auth.users where id=uid and lower(email)=a.email) or exists(select from public.user_roles where user_id=uid and role<>'student') then return '{"status":"identity_mismatch"}';end if;
 perform 1 from public.batches where id=a.batch_id for update;
 select * into e from public.enrollments where user_id=uid and batch_id=a.batch_id for update;
 if e.id is not null and (e.application_id is distinct from app or e.domain_id<>a.domain_id or e.status='revoked') then return '{"status":"existing_enrollment"}';end if;
 select * into p from public.profiles where id=uid for update;
 if p.status='suspended' then return '{"status":"suspended"}';end if;
 student_code:=coalesce(p.student_id,'SSG-INT-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)));
 insert into public.profiles(id,display_name,status,student_id) values(uid,a.legal_name,'active',student_code) on conflict(id) do update set status='active',student_id=coalesce(public.profiles.student_id,excluded.student_id);
 insert into public.user_roles(user_id,role) values(uid,'student') on conflict(user_id,role) do nothing;
 if e.id is null then insert into public.enrollments(user_id,application_id,batch_id,domain_id,status,start_date) select uid,app,a.batch_id,a.domain_id,'active',(b.starts_at at time zone 'Asia/Kolkata')::date from public.batches b where b.id=a.batch_id returning * into e;
 insert into public.student_notifications(enrollment_id,kind,title) values(e.id,'enrollment_approved','Your allotted internship account is ready');end if;
 update public.applications set user_id=uid where id=app and (user_id is null or user_id=uid);
 if not found then raise exception 'Application identity changed';end if;
 update ssg_private.onboarding_jobs set enrollment_id=e.id,status='access_ready',lease=null,lease_until=null,last_error=null,updated_at=now() where application_id=app;
 insert into public.audit_logs(actor_id,action,entity_id) values(actor,'internship.account_provisioned',e.id);
 return jsonb_build_object('status','ok','enrollment',e.id,'student_id',student_code);
end $$;
create function public.ssg_internship_provision_finish(p_actor uuid,p_application uuid,p_user uuid) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.internship_provision_finish(p_actor,p_application,p_user)$$;
revoke all on function ssg_private.internship_provision_finish(uuid,uuid,uuid),public.ssg_internship_provision_finish(uuid,uuid,uuid) from public,anon,authenticated;
grant usage on schema ssg_private to service_role;
grant execute on function ssg_private.internship_provision_finish(uuid,uuid,uuid),public.ssg_internship_provision_finish(uuid,uuid,uuid) to service_role;
commit;
