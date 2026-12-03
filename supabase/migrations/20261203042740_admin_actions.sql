begin;
create function ssg_private.admin_write(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 staff text := ssg_private.admin_role();
 target uuid := (p_data->>'id')::uuid;
 app public.applications;
 enrollment public.enrollments;
 selected_batch public.batches;
 payment public.payments;
 row_data jsonb;
 num_added integer:=0;
 decision text:=p_data->>'decision';
 notes text:=left(nullif(trim(p_data->>'notes'),''),2000);
 address text;
begin
 if staff is null or staff not in ('super_admin','administrator') then return '{"status":"denied"}'; end if;

 if p_action='review-payment' then
   select * into payment from public.payments where id=target for update;
   if payment.id is null then return '{"status":"missing"}'; end if;
   if decision is null or decision not in ('pending','verified','rejected') then return '{"status":"invalid"}'; end if;
   if decision='verified' and (payment.status<>'paid' or payment.provider_reference is null) then return '{"status":"unpaid"}'; end if;
   update public.payments set review_status=decision,review_notes=notes,reviewed_at=now(),reviewed_by=auth.uid(),updated_at=now()
   where id=target;
 elsif p_action in ('approve','reject','invite') then
   if p_action='invite' then
     select a.* into app from public.applications a join public.enrollments e on e.application_id=a.id
     where e.user_id=target and a.status='approved' and e.status in ('pending','active') order by e.created_at desc limit 1 for update of a;
     if app.id is null then return '{"status":"missing"}'; end if;
     target:=app.id;
   else
     select * into app from public.applications where id=target for update;
     if app.id is null then return '{"status":"missing"}'; end if;
   end if;
   if p_action='reject' then
     if app.status='approved' then return '{"status":"locked"}'; end if;
     update public.applications set status='declined',updated_at=now() where id=target;
   elsif app.status='approved' then
     insert into ssg_private.onboarding_jobs(application_id,requested_by) values(target,auth.uid())
     on conflict(application_id) do update set status='queued',requested_by=auth.uid(),updated_at=now() where ssg_private.onboarding_jobs.status='failed';
   elsif app.status in ('submitted','reviewing') then
     select p.* into payment from public.payments p join ssg_private.cashfree_orders o on o.payment_id=p.id
       where p.application_id=target and p.status='paid' and p.review_status='verified'
       and p.amount_minor=50000 and p.currency='INR' and o.status='paid'
       and exists(select from ssg_private.cashfree_events event where event.order_id=o.id and event.status='paid' and event.provider_payment_id=p.provider_reference)
       limit 1 for update of p;
     if payment.id is null then return '{"status":"unpaid"}'; end if;
     if 3 <> (select count(distinct v.kind) from public.policy_acceptances c join public.policy_versions v on v.id=c.policy_id where c.application_id=target) then
       return '{"status":"policies"}';
     end if;
     select * into selected_batch from public.batches where id=app.batch_id for update;
     if selected_batch.capacity is not null and (select count(*) from public.enrollments e where e.batch_id=app.batch_id and e.status<>'revoked')
       + (select count(*) from public.applications a where a.batch_id=app.batch_id and a.status='approved'
         and not exists(select from public.enrollments e where e.application_id=a.id)) >= selected_batch.capacity then
       return '{"status":"full"}';
     end if;
     update public.applications set status='approved',internship_start=coalesce((p_data->>'start')::date,(selected_batch.starts_at at time zone 'Asia/Kolkata')::date),updated_at=now() where id=target;
     insert into ssg_private.onboarding_jobs(application_id,requested_by) values(target,auth.uid()) on conflict(application_id) do nothing;
   else return '{"status":"locked"}'; end if;
 elsif p_action in ('save-profile','suspend','reactivate','assign-domain') then
   if not exists(select from public.user_roles r where r.user_id=target and r.role='student')
     or exists(select from public.user_roles r where r.user_id=target and r.role<>'student') then return '{"status":"missing"}'; end if;
   perform 1 from public.profiles where id=target for update;
   if p_action='save-profile' then
     if length(trim(coalesce(p_data->>'name',''))) not between 2 and 140 then return '{"status":"invalid"}'; end if;
     update public.profiles set display_name=trim(p_data->>'name'),phone=nullif(left(trim(p_data->>'phone'),32),''),
       city=nullif(left(trim(p_data->>'city'),120),''),linkedin=nullif(left(trim(p_data->>'linkedin'),300),''),
       github=nullif(left(trim(p_data->>'github'),300),''),updated_at=now() where id=target;
   elsif p_action in ('suspend','reactivate') then
     update public.profiles set status=case when p_action='suspend' then 'suspended' else 'active' end,updated_at=now()
     where id=target and ((p_action='suspend' and status='active') or (p_action='reactivate' and status='suspended'));
   else
     select * into enrollment from public.enrollments where id=(p_data->>'enrollment')::uuid and user_id=target for update;
     if enrollment.id is null then return '{"status":"missing"}'; end if;
     if enrollment.status not in ('pending','active')
       or exists(select from public.submission_summaries s where s.enrollment_id=enrollment.id)
       or exists(select from public.submissions s where s.enrollment_id=enrollment.id)
       or exists(select from public.issued_documents d where d.enrollment_id=enrollment.id)
       or exists(select from public.document_entitlements d where d.enrollment_id=enrollment.id)
       or exists(select from public.student_notifications n where n.enrollment_id=enrollment.id) then return '{"status":"locked"}'; end if;
     if not exists(select from public.internship_domains where id=(p_data->>'domain')::uuid and published) then return '{"status":"invalid"}'; end if;
     select * into selected_batch from public.batches where id=(p_data->>'batch')::uuid for update;
     if selected_batch.id is null or not selected_batch.published then return '{"status":"invalid"}'; end if;
     if selected_batch.id<>enrollment.batch_id then
       if exists(select from public.enrollments e where e.user_id=target and e.batch_id=selected_batch.id) then return '{"status":"locked"}'; end if;
       if selected_batch.capacity is not null and
         (select count(*) from public.enrollments e where e.batch_id=selected_batch.id and e.status<>'revoked')
         + (select count(*) from public.applications a where a.batch_id=selected_batch.id and a.status in ('reviewing','approved')
            and not exists(select from public.enrollments e where e.application_id=a.id))
         + (select count(*) from ssg_private.cashfree_orders o join public.applications a on a.id=o.application_id
            where a.batch_id=selected_batch.id and a.status='submitted' and o.status<>'expired' and o.expires_at>now())
            >= selected_batch.capacity then return '{"status":"full"}'; end if;
     end if;
     update public.enrollments set batch_id=selected_batch.id, domain_id=(p_data->>'domain')::uuid,
       start_date=coalesce((p_data->>'start')::date,case when selected_batch.id=enrollment.batch_id then start_date else (selected_batch.starts_at at time zone 'Asia/Kolkata')::date end),
       updated_at=now() where id=enrollment.id;
   end if;
 elsif p_action='import' then
   if jsonb_typeof(p_data->'rows') is distinct from 'array'
      or jsonb_array_length(p_data->'rows') not between 1 and 100 then return '{"status":"invalid"}'; end if;
   select * into selected_batch from public.batches where id=(p_data->>'batch')::uuid for update;
   if selected_batch.id is null then return '{"status":"invalid"}'; end if;
   for row_data in select value from jsonb_array_elements(p_data->'rows') loop
     address:=lower(trim(row_data->>'email'));
     if address is null or length(address)>254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
       or length(coalesce(trim(row_data->>'name'),'')) not between 2 and 140 then raise exception 'Invalid candidate data'; end if;
     insert into public.applications(batch_id,domain_id,legal_name,email,linkedin,motivation,intake_source)
     select selected_batch.id,d.id,trim(row_data->>'name'),address,nullif(row_data->>'linkedin',''),nullif(row_data->>'motivation',''),'staff'
     from public.internship_domains d where d.id=(row_data->>'domain')::uuid and d.published
     on conflict(batch_id,email) do nothing;
     if found then num_added:=num_added+1; end if;
   end loop;
   target:=selected_batch.id;
 elsif p_action='configure-batch' then
   update public.batches set opens_at=(p_data->>'opens')::timestamptz,closes_at=(p_data->>'closes')::timestamptz,
     starts_at=(p_data->>'starts')::timestamptz,capacity=(p_data->>'capacity')::integer,
     published=p_data->>'published'='yes',registration_mode=case when p_data->>'open'='yes' then 'internal' else 'closed' end,updated_at=now()
   where id=target;
   if not found then return '{"status":"missing"}'; end if;
 else return '{"status":"invalid"}'; end if;
 insert into public.audit_logs(actor_id,action,entity_id) values(auth.uid(),'admin.'||p_action,target);
 return jsonb_build_object('status','ok','added',num_added);
end $$;
revoke all on function ssg_private.admin_write(text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.admin_write(text,jsonb) to authenticated;
create function public.ssg_admin_write(p_action text,p_data jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select ssg_private.admin_write(p_action,p_data) $$;
revoke all on function public.ssg_admin_write(text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_admin_write(text,jsonb) to authenticated;
commit;
