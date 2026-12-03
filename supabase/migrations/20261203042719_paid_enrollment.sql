begin;
alter table public.applications
  alter column phone drop not null, alter column country drop not null,
  alter column institution drop not null, alter column degree drop not null,
  alter column academic_year drop not null,
  add column internship_start date,
  add column motivation text check (length(motivation) between 10 and 3000),
  add column intake_source text not null default 'historical' check (intake_source in ('historical','cashfree','staff'));
alter table public.payments
  add column review_status text not null default 'pending' check (review_status in ('pending','verified','rejected')),
  add column review_notes text check (length(review_notes) <= 2000),
  add column reviewed_by uuid references public.profiles(id),
  add column reviewed_at timestamptz;

create table ssg_private.cashfree_orders (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id),
  payment_id uuid not null unique references public.payments(id),
  receipt_hash text not null unique check (receipt_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','failed','cancelled','expired','paid')),
  created_at timestamptz not null default now()
);
create index cashfree_order_application_idx on ssg_private.cashfree_orders(application_id);
create table ssg_private.cashfree_events (
  order_id uuid not null references ssg_private.cashfree_orders(id),
  provider_payment_id text not null check(length(provider_payment_id) between 1 and 100),
  status text not null check (status in ('failed','cancelled','paid')),
  created_at timestamptz not null default now(),
  primary key (order_id, provider_payment_id, status)
);
alter table ssg_private.cashfree_orders enable row level security;
alter table ssg_private.cashfree_events enable row level security;
revoke all on ssg_private.cashfree_orders, ssg_private.cashfree_events from public,anon,authenticated;

create function ssg_private.paid_intake(p_secret text,p_bucket text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
end $$;
revoke all on function ssg_private.paid_intake(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.paid_intake(text,text,text,jsonb) to anon;
create function public.ssg_paid_intake(p_secret text,p_bucket text,p_action text,p_data jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select ssg_private.paid_intake(p_secret,p_bucket,p_action,p_data)
$$;
revoke all on function public.ssg_paid_intake(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_paid_intake(text,text,text,jsonb) to anon;
commit;
