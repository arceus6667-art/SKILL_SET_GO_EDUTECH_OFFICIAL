begin;
-- Existing PAID transactions are immutable. Only new reservations use the new fee.
do $patch$declare body text; name text; constraint_name text; start_at integer; end_at integer;begin
 if to_regprocedure('ssg_private.cashfree_dispatch(text,text,text,jsonb)') is not null then
 select pg_get_functiondef('ssg_private.cashfree_dispatch(text,text,text,jsonb)'::regprocedure) into body;
 if position('values(payment_id,a.id,50000' in body)=0 then raise exception 'Review current Cashfree price source before applying';end if;
 body:=replace(body,'if p_action in (''payment_prepare'',''payment_status'') then', $gate$if p_action='payment_prepare' and p_data->>'pricing_version' is distinct from '2027-1000' then return '{"status":"refresh_required"}';end if;
 if p_action in ('payment_prepare','payment_status') then$gate$);
 body:=replace(body,'values(payment_id,a.id,50000','values(payment_id,a.id,100000');
 body:=replace(body,'and amount_minor=50000','and amount_minor in(50000,100000)');
 body:=replace(body,'''phone'',a.phone)', '''phone'',a.phone,''amount_minor'',p.amount_minor)');
 -- Expire uncompleted old-price reservations when a learner opens a new checkout.
 body:=replace(body,'if p_action=''payment_prepare'' and p.id is null then', $text$if p_action='payment_prepare' and p.status='pending' and p.amount_minor<>100000 then
     update public.payments set status='failed',updated_at=now() where id=p.id;
     p.id:=null;
   end if;
   if p_action='payment_prepare' and p.id is null then$text$);
 execute body;
 end if;
 -- Approval retains both historical ordinary and historical course-discount orders.
 foreach name in array array['ssg_private.paid_approval_before_course_store(uuid)','ssg_private.admin_write(text,jsonb)'] loop
 if to_regprocedure(name) is not null then select pg_get_functiondef(to_regprocedure(name)) into body;body:=replace(body,'p.amount_minor=50000','p.amount_minor in(50000,100000)');execute body;end if;
 end loop;

 if to_regprocedure('ssg_private.admin_write(text,jsonb)') is not null then
 select pg_get_functiondef('ssg_private.admin_write(text,jsonb)'::regprocedure) into body;
 start_at:=strpos(body,'select p.* into payment');
 if start_at>0 then
 end_at:=strpos(substring(body from start_at),'limit 1 for update of p;');
 if end_at=0 then raise exception 'Review approval query boundary';end if;
 body:=overlay(body placing $query$select p.* into payment from public.payments p
 where p.application_id=target and p.status='paid' and p.review_status='verified' and p.currency='INR'
 and (p.id=ssg_private.store_paid_payment(target) or (p.amount_minor in(50000,100000) and
 ((p.provider_environment='production' and exists(select from public.audit_logs l where l.entity_id=p.id and l.action='cashfree.payment_verified')) or
 exists(select from ssg_private.cashfree_orders o where o.payment_id=p.id and o.status='paid' and exists(select from ssg_private.cashfree_events event where event.order_id=o.id and event.status='paid' and event.provider_payment_id=p.provider_reference)))))
 limit 1 for update of p;$query$ from start_at for end_at+length('limit 1 for update of p;')-1);
 execute body;end if;end if;
 if to_regprocedure('ssg_private.paid_approval_before_course_store(uuid)') is not null then
 execute $fn$create or replace function ssg_private.paid_approval_before_course_store(app uuid) returns boolean language sql stable set search_path='' as $body$
 select exists(select from public.applications a join public.payments p on p.application_id=a.id
 where a.id=app and a.status='approved' and p.status='paid' and p.review_status='verified' and p.amount_minor in(50000,100000) and p.currency='INR'
 and ((p.provider_environment='production' and exists(select from public.audit_logs l where l.entity_id=p.id and l.action='cashfree.payment_verified')) or exists(select from ssg_private.cashfree_orders o join ssg_private.cashfree_events x on x.order_id=o.id where o.payment_id=p.id and o.application_id=a.id and o.status='paid' and x.provider_payment_id=p.provider_reference and x.status='paid')))
 $body$$fn$;
 end if;
 select pg_get_functiondef('ssg_private.store_action(text,jsonb)'::regprocedure) into body;
 if position('else 40000 end' in body)=0 then raise exception 'Review existing course store price source';end if;
 body:=replace(body,'else 40000 end','else 100000 end');
 body:=replace(body,'env:=p_data->>''environment'';offer_name', $gate$if p_data->>'pricing_version' is distinct from '2027-1000' then raise exception 'Refresh Stores before opening the updated checkout.';end if;
 env:=p_data->>'environment';offer_name$gate$);
 execute body;
 if to_regprocedure('ssg_private.store_paid_payment(uuid)') is not null then
 select pg_get_functiondef('ssg_private.store_paid_payment(uuid)'::regprocedure) into body;
 body:=replace(body,'payment.amount_minor=40000','payment.amount_minor=p.amount_minor');
 body:=replace(body,'p.amount_minor=40000','p.amount_minor in(40000,100000)');execute body;end if;
 for constraint_name in select conname from pg_constraint where conrelid='public.course_store_purchases'::regclass and contype='c' and pg_get_constraintdef(oid) like '%amount_minor = 40000%' loop
 execute format('alter table public.course_store_purchases drop constraint %I',constraint_name);end loop;
 alter table public.course_store_purchases add constraint store_offer_price_versions check(
 (offer='internship' and batch_id is not null and domain_id is not null and amount_minor in(40000,100000)) or
 (offer='linkedin' and batch_id is null and domain_id is null and amount_minor=15000) or
 (offer='appreciation' and batch_id is null and domain_id is null and amount_minor=5000));
end $patch$;
create function ssg_private.internship_payment_expected(p_secret text,p_order text,p_environment text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from ssg_private.gateway_credentials where digest=sha256(convert_to(p_secret,'UTF8'))) then return '{"status":"denied"}';end if;
 return (select jsonb_build_object('status','ok','amount_minor',amount_minor,'currency',currency) from public.payments where provider_reference=p_order and provider_environment=p_environment and status in('pending','paid'));
end $$;
create function public.ssg_internship_payment_expected(p_secret text,p_order text,p_environment text) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.internship_payment_expected(p_secret,p_order,p_environment)$$;
revoke all on function ssg_private.internship_payment_expected(text,text,text),public.ssg_internship_payment_expected(text,text,text) from public,anon,authenticated;
grant execute on function ssg_private.internship_payment_expected(text,text,text),public.ssg_internship_payment_expected(text,text,text) to anon;
update public.internship_domains set fee_minor=100000,currency='INR';
commit;
