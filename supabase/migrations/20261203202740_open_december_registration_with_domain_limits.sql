alter table public.batches add column domain_capacity integer check (domain_capacity > 0);

-- Callers hold the batch row lock before taking a seat or approving enrollment.
create function ssg_private.domain_seats_taken(p_batch uuid,p_domain uuid,p_include_reservations boolean)
returns bigint language sql stable security invoker set search_path='' as $$
  select
    (select count(*) from public.enrollments e
      where e.batch_id=p_batch and e.domain_id=p_domain and e.status<>'revoked')
    + (select count(*) from public.applications a
      where a.batch_id=p_batch and a.domain_id=p_domain
        and (a.status='approved' or (p_include_reservations and a.status in ('submitted','reviewing')
          and exists (select 1 from ssg_private.cashfree_orders o where o.application_id=a.id
            and (o.status='paid' or (o.status<>'expired' and o.expires_at>now())))))
        and not exists (select 1 from public.enrollments e where e.application_id=a.id));
$$;
revoke all on function ssg_private.domain_seats_taken(uuid,uuid,boolean) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION ssg_private.paid_intake_v1(p_secret text, p_bucket text, p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  batch public.batches;
  domain public.internship_domains;
  application public.applications;
  payment public.payments;
  ord ssg_private.cashfree_orders;
  selected_policies uuid[];
  current_policies uuid[];
  receipt text := p_data->>'receipt';
  address text := lower(trim(p_data->>'email'));
  legal_name text := trim(p_data->>'name');
  phone text := trim(p_data->>'phone');
  linkedin text := trim(p_data->>'linkedin');
  motivation text := trim(p_data->>'motivation');
  provider_id text := p_data->>'providerId';
  order_status text := p_data->>'outcome';
begin
  if p_action = 'reconcile' then
    if not exists(select from ssg_private.gateway_credentials where digest=sha256(convert_to(p_secret,'UTF8'))) then
      return '{"status":"denied"}';
    end if;
  elsif p_bucket is null or length(p_bucket) <> 64
    or not ssg_private.gateway(p_secret,'cashfree:'||p_action||':'||p_bucket,case when p_action='begin' then 5 else 24 end) then
    return '{"status":"limited"}';
  end if;

  if p_action = 'begin' then
    if receipt is null or receipt !~ '^[a-f0-9]{64}$' or legal_name is null or length(legal_name) not between 2 and 140
      or address is null or length(address)>254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      or linkedin is null or length(linkedin)>300 or linkedin !~ '^https://(www[.])?linkedin[.]com/in/[^[:space:]/?#]+/?$'
      or motivation is null or length(motivation) not between 10 and 3000
      or phone is null or phone !~ '^[6-9][0-9]{9}$' then
      return '{"status":"invalid"}';
    end if;
    if jsonb_typeof(p_data->'policies') is distinct from 'array' then return '{"status":"policies"}'; end if;
    select array_agg(id order by id) into current_policies from public.policy_versions where published_at <= now();
    select array_agg(value::uuid order by value::uuid) into selected_policies from jsonb_array_elements_text(p_data->'policies');
    if coalesce(cardinality(current_policies),0) <> 3 or selected_policies is distinct from current_policies then
      return '{"status":"policies"}';
    end if;
    select * into batch from public.batches
    where code=p_data->>'batch' and published and registration_mode='internal'
      and opens_at<=now() and closes_at>now() for update;
    select * into domain from public.internship_domains where slug=p_data->>'domain' and published and enrollment_enabled;
    if batch.id is null or domain.id is null then return '{"status":"closed"}'; end if;

    select * into ord from ssg_private.cashfree_orders where receipt_hash=receipt;
    if ord.id is not null then
      select * into application from public.applications where id=ord.application_id;
      if application.email is distinct from address or application.batch_id is distinct from batch.id then return '{"status":"conflict"}'; end if;
    else
      if exists(select from public.applications a where a.batch_id=batch.id and a.email=address) then return '{"status":"conflict"}'; end if;
      if (select count(*) from public.enrollments e where e.batch_id=batch.id and e.status<>'revoked')
        + (select count(*) from ssg_private.cashfree_orders o join public.applications a on a.id=o.application_id
           where a.batch_id=batch.id and a.status in ('submitted','reviewing')
             and (o.status='paid' or (o.status<>'expired' and o.expires_at>now()))) >= batch.capacity then
        return '{"status":"full"}';
      end if;
      if batch.domain_capacity is not null
        and ssg_private.domain_seats_taken(batch.id,domain.id,true)>=batch.domain_capacity then
        return '{"status":"full"}';
      end if;
      insert into public.applications(batch_id,domain_id,legal_name,email,phone,linkedin,motivation,intake_source)
      values(batch.id,domain.id,legal_name,address,phone,linkedin,motivation,'cashfree') returning * into application;
      insert into public.policy_acceptances(application_id,policy_id) select application.id,unnest(current_policies);
      insert into public.payments(application_id,amount_minor,currency) values(application.id,50000,'INR') returning * into payment;
      insert into ssg_private.cashfree_orders(application_id,payment_id,receipt_hash,expires_at)
      values(application.id,payment.id,receipt,least(now()+interval '2 hours',batch.starts_at)) returning * into ord;
    end if;
  elsif p_action = 'receipt' then
    select * into ord from ssg_private.cashfree_orders where receipt_hash=receipt;
    if ord.id is null then return '{"status":"missing"}'; end if;
  elsif p_action = 'reconcile' then
    select * into ord from ssg_private.cashfree_orders where id=(p_data->>'order')::uuid for update;
    if ord.id is null then return '{"status":"missing"}'; end if;
    if order_status is null or order_status not in ('paid','failed','cancelled','expired','pending') then return '{"status":"invalid"}'; end if;
    if order_status in ('paid','failed','cancelled') then
      if provider_id is null or length(provider_id) not between 1 and 100 then return '{"status":"invalid"}'; end if;
      if order_status='paid' and (p_data->>'amount' is distinct from '50000' or p_data->>'currency' is distinct from 'INR') then
        return '{"status":"invalid"}';
      end if;
      insert into ssg_private.cashfree_events(order_id,provider_payment_id,status) values(ord.id,provider_id,order_status) on conflict do nothing;
    end if;
    if ord.status<>'paid' and order_status<>'pending' then
      update ssg_private.cashfree_orders set status=order_status where id=ord.id returning * into ord;
      update public.payments set status=case order_status when 'paid' then 'paid' else 'failed' end,
        provider_reference=case when order_status='paid' then provider_id else provider_reference end,updated_at=now() where id=ord.payment_id;
      if order_status='paid' then
        update public.applications set status='reviewing',updated_at=now() where id=ord.application_id and status='submitted';
      end if;
    end if;
    return '{"status":"ok"}';
  else
    return '{"status":"invalid"}';
  end if;

  if application.id is null then select * into application from public.applications where id=ord.application_id; end if;
  select * into domain from public.internship_domains where id=application.domain_id;
  select * into payment from public.payments where id=ord.payment_id;
  select * into batch from public.batches where id=application.batch_id;
  return jsonb_build_object('status','ok','order',ord.id,'expiresAt',ord.expires_at,'outcome',ord.status,
    'application',application.reference,'name',application.legal_name,'email',application.email,'phone',application.phone,
    'domain',domain.title,'batch',batch.code,'paymentReference',payment.provider_reference,'reviewStatus',payment.review_status,'applicationStatus',application.status);
end $function$;

CREATE OR REPLACE FUNCTION ssg_private.admin_write(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
     if selected_batch.domain_capacity is not null
       and ssg_private.domain_seats_taken(app.batch_id,app.domain_id,false)>=selected_batch.domain_capacity then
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
     if selected_batch.domain_capacity is not null
       and (selected_batch.id<>enrollment.batch_id or enrollment.domain_id<>(p_data->>'domain')::uuid)
       and ssg_private.domain_seats_taken(selected_batch.id,(p_data->>'domain')::uuid,true)>=selected_batch.domain_capacity then
       return '{"status":"full"}';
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
end $function$;

do $$
declare opened uuid;
begin
  update public.batches b
  set domain_capacity=10,capacity=10*(select count(*) from public.internship_domains d
      where d.published and d.enrollment_enabled and (b.allowed_domain_ids is null or d.id=any(b.allowed_domain_ids))),
    registration_mode='internal',updated_at=now()
  where b.code='SSG-DEC-2026' and b.published and b.academic_status='active' and b.registration_mode='closed'
    and b.capacity is null and b.opens_at<=now() and b.closes_at>now()
  returning b.id into opened;
  if opened is null then raise exception 'The requested December batch is no longer an eligible closed batch'; end if;
end $$;
