begin;
-- Optional commerce deliberately has no references from academic eligibility functions.
alter table public.payments add column if not exists review_status text not null default 'pending';
create table public.course_store_settings (
 course_id uuid primary key references public.courses(id),
 internship_opens_at timestamptz not null default '2026-12-20T00:00:00+05:30'
);
insert into public.course_store_settings(course_id) select id from public.courses where slug='power-bi-applied-analytics';
create table public.course_store_purchases (
 id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references public.course_enrollments(id),
 offer text not null check(offer in ('linkedin','appreciation','internship')),
 environment text not null check(environment in ('sandbox','production')),
 batch_id uuid references public.batches(id), domain_id uuid references public.internship_domains(id),
 amount_minor integer not null, currency text not null default 'INR' check(currency='INR'),
 status text not null default 'pending' check(status in ('pending','paid')),
 official_name text not null, email text not null, phone text not null,
 application_id uuid references public.applications(id), details jsonb not null default '{}',
 created_at timestamptz not null default now(), paid_at timestamptz,
 check((offer='internship' and batch_id is not null and domain_id is not null and amount_minor=40000) or
 (offer='linkedin' and batch_id is null and domain_id is null and amount_minor=15000) or
 (offer='appreciation' and batch_id is null and domain_id is null and amount_minor=5000))
);
create unique index course_store_purchase_once on public.course_store_purchases(enrollment_id,offer,environment,coalesce(batch_id,'00000000-0000-0000-0000-000000000000'::uuid));
create unique index course_store_application_once on public.course_store_purchases(application_id) where application_id is not null;
create index course_store_paid_queue on public.course_store_purchases(paid_at desc) where status='paid';
create index course_store_batch_idx on public.course_store_purchases(batch_id) where batch_id is not null;
create index course_store_domain_idx on public.course_store_purchases(domain_id) where domain_id is not null;
create table public.course_store_fulfillments (
 purchase_id uuid primary key references public.course_store_purchases(id),
 status text not null default 'requested' check(status in ('requested','in_progress','ready')),
 linkedin_url text, student_note text, feedback text,
 object_path text unique, completed_by uuid references auth.users(id),
 updated_at timestamptz not null default now()
);
create table ssg_private.course_store_orders (
 id uuid primary key default gen_random_uuid(), purchase_id uuid not null references public.course_store_purchases(id),
 status text not null default 'pending' check(status in ('pending','paid','closed')),
 created_at timestamptz not null default now(), paid_at timestamptz
);
create unique index course_store_pending_order on ssg_private.course_store_orders(purchase_id) where status='pending';
create table ssg_private.course_store_letter_uploads (
 id uuid primary key default gen_random_uuid(), purchase_id uuid not null references public.course_store_purchases(id),
 object_path text not null unique, byte_size bigint not null check(byte_size between 5 and 10485760),
 actor uuid not null references auth.users(id), expires_at timestamptz not null default now()+interval '30 minutes',
 completed_at timestamptz
);
create index course_store_letter_actor_idx on ssg_private.course_store_letter_uploads(actor,expires_at) where completed_at is null;
alter table public.course_store_settings enable row level security;
alter table public.course_store_purchases enable row level security;
alter table public.course_store_fulfillments enable row level security;
alter table ssg_private.course_store_orders enable row level security;
alter table ssg_private.course_store_letter_uploads enable row level security;
revoke all on public.course_store_settings,public.course_store_purchases,public.course_store_fulfillments,ssg_private.course_store_orders,ssg_private.course_store_letter_uploads from public,anon,authenticated;

create function ssg_private.store_action(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.course_enrollments; p public.course_store_purchases; o ssg_private.course_store_orders; b public.batches; d public.internship_domains; offer_name text; env text; opening timestamptz; letter_id uuid; task public.course_store_fulfillments; domain_capacity integer; seats bigint;
begin
 if length(p_data::text)>16000 then raise exception 'Store request is too large.'; end if;
 if p_action in ('queue','settings','fulfill','configure','prepare_letter','letter_ticket') then
  if not coalesce(ssg_private.course_staff(),false) then raise exception 'Verified staff access is required.'; end if;
  if p_action='settings' then return (select to_jsonb(s) from public.course_store_settings s where course_id=(select id from public.courses where slug='power-bi-applied-analytics')); end if;
  if p_action='configure' then
   if not coalesce(ssg_private.course_admin(),false) then raise exception 'Administrator access required.'; end if;
   update public.course_store_settings set internship_opens_at=(p_data->>'opens_at')::timestamptz;
   insert into public.course_audit(actor_id,action,detail) values(auth.uid(),'store.configured',p_data);
   return '{"ok":true}';
  end if;
  if p_action='queue' then return coalesce((select jsonb_agg(to_jsonb(x) order by x.paid_at desc) from
   (select sp.*,to_jsonb(f) fulfillment,sb.code batch_code,sd.title domain_title from public.course_store_purchases sp
    join public.course_store_fulfillments f on f.purchase_id=sp.id left join public.batches sb on sb.id=sp.batch_id left join public.internship_domains sd on sd.id=sp.domain_id where sp.status='paid') x),'[]'); end if;
  if p_action='letter_ticket' then
   return (select to_jsonb(t) from ssg_private.course_store_letter_uploads t where t.id=(p_data->>'id')::uuid and t.actor=auth.uid());
  end if;
  select * into p from public.course_store_purchases where id=(p_data->>'id')::uuid and status='paid' for update;
  if not found then raise exception 'Paid purchase not found.'; end if;
  if p_action='prepare_letter' then
   if p.offer<>'appreciation' or coalesce((p_data->>'byte_size')::bigint,0) not between 5 and 10485760 then raise exception 'Upload a PDF up to 10 MB.'; end if;
   if (select count(*) from ssg_private.course_store_letter_uploads where actor=auth.uid() and completed_at is null and expires_at>now())>=5 then raise exception 'Too many unfinished uploads.'; end if;
   letter_id:=gen_random_uuid();
   insert into ssg_private.course_store_letter_uploads(id,purchase_id,object_path,byte_size,actor) values(letter_id,p.id,p.id::text||'/'||letter_id::text||'.pdf',(p_data->>'byte_size')::bigint,auth.uid());
   return jsonb_build_object('id',letter_id,'object_path',p.id::text||'/'||letter_id::text||'.pdf');
  end if;
  if p_data->>'status' not in ('in_progress','ready') or length(coalesce(p_data->>'feedback',''))>8000 then raise exception 'Invalid delivery status.'; end if;
  select * into task from public.course_store_fulfillments where purchase_id=p.id;
  if p_data->>'status'='ready' and ((p.offer='appreciation' and task.object_path is null) or (p.offer='linkedin' and (task.linkedin_url is null or length(btrim(coalesce(p_data->>'feedback','')))<10))) then raise exception 'Complete the requested service before marking it ready.'; end if;
  if p.offer='internship' then raise exception 'Use the existing internship application approval workflow.'; end if;
  update public.course_store_fulfillments set status=p_data->>'status',feedback=p_data->>'feedback',completed_by=auth.uid(),updated_at=now() where purchase_id=p.id;
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),p.enrollment_id,'store.fulfilled',jsonb_build_object('purchase_id',p.id,'status',p_data->>'status'));
  return '{"ok":true}';
 end if;
 select * into e from public.course_enrollments where user_id=auth.uid() and course_id=(select id from public.courses where slug='power-bi-applied-analytics') for update;
 if not coalesce(ssg_private.course_owner(e.id),false) or e.name_confirmed_at is null then raise exception 'Confirm your course enrollment and official name first.'; end if;
 if p_action='state' then
  select internship_opens_at into opening from public.course_store_settings where course_id=e.course_id;
  return jsonb_build_object('opens_at',opening,'is_open',now()>=opening,'server_now',now(),
   'purchases',coalesce((select jsonb_agg(to_jsonb(x)) from (select sp.*,to_jsonb(f) fulfillment,sb.code batch_code,sd.title domain_title from public.course_store_purchases sp left join public.course_store_fulfillments f on f.purchase_id=sp.id left join public.batches sb on sb.id=sp.batch_id left join public.internship_domains sd on sd.id=sp.domain_id where sp.enrollment_id=e.id) x),'[]'),
   'batches',coalesce((select jsonb_agg(jsonb_build_object('id',sb.id,'code',sb.code,'starts_at',sb.starts_at)) from public.batches sb where sb.published and sb.registration_mode='internal' and sb.opens_at<=now() and sb.closes_at>now() and ((select count(*) from public.applications a where a.batch_id=sb.id and a.status not in ('declined','withdrawn'))<sb.capacity or exists(select from public.course_store_purchases own where own.batch_id=sb.id and own.enrollment_id=e.id))),'[]'),
   'domains',coalesce((select jsonb_agg(jsonb_build_object('id',sd.id,'title',sd.title) order by sd.title) from public.internship_domains sd where sd.published and sd.enrollment_enabled),'[]'));
 end if;
 if p_action='linkedin' then
  select * into p from public.course_store_purchases where id=(p_data->>'id')::uuid and enrollment_id=e.id and offer='linkedin' and status='paid' for update;
  if not found or coalesce(p_data->>'url','') !~ '^https://(www[.])?linkedin[.]com/in/[A-Za-z0-9_%.-]+/?$' or length(p_data->>'url')>1000 or length(coalesce(p_data->>'note',''))>2000 then raise exception 'Use a public HTTPS LinkedIn /in/ profile URL and a note up to 2,000 characters.'; end if;
  update public.course_store_fulfillments set linkedin_url=p_data->>'url',student_note=p_data->>'note',status='requested',feedback=null,updated_at=now() where purchase_id=p.id;
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),e.id,'store.profile_submitted',jsonb_build_object('purchase_id',p.id));
  return '{"ok":true}';
 end if;
 if p_action='order' then
  select * into o from ssg_private.course_store_orders where id=replace(p_data->>'order_id','ssgs_','')::uuid;
  select * into p from public.course_store_purchases where id=o.purchase_id and enrollment_id=e.id;
  if not found then raise exception 'Order not found.'; end if;
  return jsonb_build_object('purchase',to_jsonb(p),'order_id','ssgs_'||o.id,'order_uuid',o.id,'order_status',o.status);
 end if;
 if p_action<>'prepare' then raise exception 'Unknown store action.'; end if;
 env:=p_data->>'environment';offer_name:=p_data->>'offer';
 if env not in ('sandbox','production') or offer_name not in ('linkedin','appreciation','internship') or coalesce(p_data->>'phone','') !~ '^[6-9][0-9]{9}$' then raise exception 'Select an offer and enter a valid Indian mobile number.'; end if;
 if offer_name='internship' then
  select internship_opens_at into opening from public.course_store_settings where course_id=e.course_id;
  if opening is null or now()<opening then raise exception 'Internship batches open on 20 December'; end if;
  select * into b from public.batches where id=(p_data->>'batch_id')::uuid for update;
  select * into d from public.internship_domains where id=(p_data->>'domain_id')::uuid;
  if not found or not d.published or not d.enrollment_enabled or b.id is null or not b.published or b.registration_mode<>'internal' or b.opens_at>now() or b.closes_at<=now() then raise exception 'This domain or batch is not available.'; end if;
  if coalesce(p_data->>'institution','')='' or coalesce(p_data->>'degree','')='' or coalesce(p_data->>'academic_year','')='' or p_data->>'policies_accepted' is distinct from 'true' then raise exception 'Complete your internship details and accept the published policies.'; end if;

 end if;
 select * into p from public.course_store_purchases where enrollment_id=e.id and offer=offer_name and environment=env and batch_id is not distinct from b.id for update;
 if found and p.status='paid' then return jsonb_build_object('paid',true,'purchase',to_jsonb(p)); end if;
 if found and p.domain_id is distinct from d.id then raise exception 'Resume your existing selected domain for this batch or contact staff.'; end if;
 if not found then
  insert into public.course_store_purchases(enrollment_id,offer,environment,batch_id,domain_id,amount_minor,official_name,email,phone,details)
  select e.id,offer_name,env,b.id,d.id,case offer_name when 'linkedin' then 15000 when 'appreciation' then 5000 else 40000 end,e.certificate_name,lower(u.email),p_data->>'phone',p_data-'environment'-'offer' from auth.users u where u.id=e.user_id returning * into p;
 end if;
 if offer_name='internship' then
  -- Reserve a seat through the existing application workflow before charging.
  if p.application_id is null and env='production' then
   if (select count(*) from public.applications where batch_id=b.id and status not in ('declined','withdrawn'))>=b.capacity then raise exception 'This batch is full.'; end if;
   if exists(select from public.applications where batch_id=b.id and email=p.email) then raise exception 'You already have an application for this batch. Contact staff before paying.'; end if;
   domain_capacity:=(to_jsonb(b)->>'domain_capacity')::integer;
   if domain_capacity is not null and to_regprocedure('ssg_private.domain_seats_taken(uuid,uuid,boolean)') is not null then
    execute 'select ssg_private.domain_seats_taken($1,$2,true)' into seats using b.id,d.id;
    if seats>=domain_capacity then raise exception 'This domain is full in the selected batch.'; end if;
   end if;
   insert into public.applications(user_id,batch_id,domain_id,legal_name,email,phone,country,institution,degree,academic_year,status)
   values(e.user_id,b.id,d.id,p.official_name,p.email,p.phone,'India',p_data->>'institution',p_data->>'degree',p_data->>'academic_year','submitted') returning id into p.application_id;
   insert into public.policy_acceptances(application_id,policy_id) select p.application_id,id from public.policy_versions where published_at<=now();
   update public.course_store_purchases set application_id=p.application_id where id=p.id;
  end if;
 end if;
 select * into o from ssg_private.course_store_orders where purchase_id=p.id and status='pending';
 if not found then insert into ssg_private.course_store_orders(purchase_id) values(p.id) returning * into o; end if;
 return jsonb_build_object('purchase',to_jsonb(p),'order_id','ssgs_'||o.id,'order_uuid',o.id);
end $$;
revoke all on function ssg_private.store_action(text,jsonb) from public,anon;
grant execute on function ssg_private.store_action(text,jsonb) to authenticated;
create function public.ssg_course_store(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select ssg_private.store_action(p_action,p_data)$$;
revoke all on function public.ssg_course_store(text,jsonb) from public,anon;
grant execute on function public.ssg_course_store(text,jsonb) to authenticated;

create function public.ssg_store_confirm(p_secret text,p_order text,p_environment text,p_amount integer,p_currency text,p_paid boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare o ssg_private.course_store_orders; p public.course_store_purchases;
begin
 if not exists(select from ssg_private.gateway_credentials where digest=pg_catalog.sha256(pg_catalog.convert_to(p_secret,'UTF8'))) then raise exception 'Server verification required.'; end if;
 select * into o from ssg_private.course_store_orders where id=replace(p_order,'ssgs_','')::uuid;
 select * into p from public.course_store_purchases where id=o.purchase_id for update;
 if not found or p.environment is distinct from p_environment or p.amount_minor is distinct from p_amount or p_currency is distinct from 'INR' then raise exception 'Payment binding mismatch.'; end if;
 select * into o from ssg_private.course_store_orders where id=o.id for update;
 if not p_paid then
  update ssg_private.course_store_orders set status='closed' where id=o.id and status='pending';
  return '{"paid":false}';
 end if;
 update ssg_private.course_store_orders set status='paid',paid_at=coalesce(paid_at,now()) where id=o.id;
 if p.status='paid' then return '{"paid":true}'; end if;
 update public.course_store_purchases set status='paid',paid_at=now() where id=p.id;
 insert into public.course_store_fulfillments(purchase_id) values(p.id) on conflict do nothing;
 if p.application_id is not null and p.environment='production' then
  insert into public.payments(application_id,amount_minor,currency,provider_reference,status) values(p.application_id,p.amount_minor,'INR',p_order,'paid');
  if exists(select from information_schema.columns where table_schema='public' and table_name='payments' and column_name='review_status') then
   execute 'update public.payments set review_status=''verified'' where provider_reference=$1' using p_order;
  end if;
 end if;
 insert into public.course_audit(enrollment_id,action,detail) values(p.enrollment_id,'store.payment_verified',jsonb_build_object('purchase_id',p.id,'order_id',p_order,'environment',p.environment));
 return '{"paid":true}';
end $$;
revoke all on function public.ssg_store_confirm(text,text,text,integer,text,boolean) from public;
grant execute on function public.ssg_store_confirm(text,text,text,integer,text,boolean) to anon,authenticated;

-- Preserve the live gateway's regular-price checks; add only this verified discount path.
create function ssg_private.store_paid_payment(app uuid) returns uuid language sql stable set search_path='' as $$
 select payment.id from public.course_store_purchases p
 join ssg_private.course_store_orders o on o.purchase_id=p.id and o.status='paid'
 join public.payments payment on payment.application_id=app and payment.provider_reference='ssgs_'||o.id::text and payment.status='paid' and payment.review_status='verified' and payment.amount_minor=40000 and payment.currency='INR'
 where p.application_id=app and p.offer='internship' and p.status='paid' and p.environment='production' and p.amount_minor=40000 and p.currency='INR' limit 1
$$;
revoke all on function ssg_private.store_paid_payment(uuid) from public,anon,authenticated;
do $wrapper$begin
 if to_regprocedure('ssg_private.paid_approval(uuid)') is not null then
  alter function ssg_private.paid_approval(uuid) rename to paid_approval_before_course_store;
  execute $fn$create function ssg_private.paid_approval(app uuid) returns boolean language sql stable set search_path='' as $body$
   select ssg_private.paid_approval_before_course_store(app) or (exists(select from public.applications a where a.id=app and a.status='approved') and ssg_private.store_paid_payment(app) is not null)
  $body$$fn$;
  revoke all on function ssg_private.paid_approval(uuid),ssg_private.paid_approval_before_course_store(uuid) from public,anon,authenticated;
 end if;
end $wrapper$;

-- Patch only the inspected approval payment query. Every other live admin rule remains intact.
-- Fail closed if the deployed function has changed, so release review can re-inspect it.
do $adapter$
declare body text; old_query text; first_pos integer; last_pos integer;
begin
 if to_regprocedure('ssg_private.admin_write(text,jsonb)') is not null then
  body:=pg_get_functiondef('ssg_private.admin_write(text,jsonb)'::regprocedure);
  first_pos:=position('select p.* into payment from public.payments p join ssg_private.cashfree_orders o on o.payment_id=p.id' in body);
  if first_pos=0 then raise exception 'Re-inspect the existing admin payment approval query before releasing the store.'; end if;
  last_pos:=position('limit 1 for update of p;' in substring(body from first_pos));
  if last_pos=0 then raise exception 'Existing admin approval query has changed.'; end if;
  old_query:=substring(body from first_pos for last_pos+length('limit 1 for update of p;')-1);
  if position('p.amount_minor=50000' in old_query)=0 or position('ssg_private.cashfree_events' in old_query)=0 or length(old_query)>1500 then raise exception 'Existing admin approval query needs review.'; end if;
  body:=replace(body,old_query,$query$select p.* into payment from public.payments p
   where p.application_id=target and p.status='paid' and p.review_status='verified' and p.currency='INR'
    and (p.id=ssg_private.store_paid_payment(target) or
     (p.amount_minor=50000 and exists(select from ssg_private.cashfree_orders o where o.payment_id=p.id and o.status='paid'
       and exists(select from ssg_private.cashfree_events event where event.order_id=o.id and event.status='paid' and event.provider_payment_id=p.provider_reference))))
   limit 1 for update of p;$query$);
  execute body;
 end if;
 if to_regprocedure('ssg_private.domain_seats_taken(uuid,uuid,boolean)') is not null then
  alter function ssg_private.domain_seats_taken(uuid,uuid,boolean) rename to domain_seats_before_course_store;
  execute $fn$create function ssg_private.domain_seats_taken(p_batch uuid,p_domain uuid,p_include_reservations boolean) returns bigint language sql stable set search_path='' as $body$
   select ssg_private.domain_seats_before_course_store(p_batch,p_domain,p_include_reservations) +
    (select count(*) from public.course_store_purchases p join public.applications a on a.id=p.application_id
     where p.batch_id=p_batch and p.domain_id=p_domain and p.environment='production' and a.status in ('submitted','reviewing')
      and p_include_reservations and (p.status='paid' or exists(select from ssg_private.course_store_orders o where o.purchase_id=p.id and o.status='pending' and o.created_at>now()-interval '30 minutes'))
      and not exists(select from public.enrollments e where e.application_id=a.id))
  $body$$fn$;
  revoke all on function ssg_private.domain_seats_taken(uuid,uuid,boolean),ssg_private.domain_seats_before_course_store(uuid,uuid,boolean) from public,anon,authenticated;
 end if;
end $adapter$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('course-store-letters','course-store-letters',false,10485760,array['application/pdf']);
create function ssg_private.store_file_allowed(path text,writing boolean default false) returns boolean language sql stable security definer set search_path='' as $$
 select case when writing then coalesce(ssg_private.course_staff(),false) and exists(select from ssg_private.course_store_letter_uploads t where t.object_path=path and t.actor=auth.uid() and t.expires_at>now() and t.completed_at is null)
 else coalesce(ssg_private.course_staff(),false) or exists(select from public.course_store_purchases p join public.course_store_fulfillments f on f.purchase_id=p.id where f.object_path=path and f.status='ready' and p.status='paid' and ssg_private.course_owner(p.enrollment_id)) end
$$;
revoke all on function ssg_private.store_file_allowed(text,boolean) from public,anon;
grant execute on function ssg_private.store_file_allowed(text,boolean) to authenticated;
create policy store_letter_upload on storage.objects for insert to authenticated with check(bucket_id='course-store-letters' and ssg_private.store_file_allowed(name,true));
create policy store_letter_read on storage.objects for select to authenticated using(bucket_id='course-store-letters' and ssg_private.store_file_allowed(name,false));
create function public.ssg_store_finish_letter(p_id uuid,p_secret text) returns jsonb language plpgsql security definer set search_path='' as $$
declare t ssg_private.course_store_letter_uploads; p public.course_store_purchases;
begin
 if not coalesce(ssg_private.course_staff(),false) or not exists(select from ssg_private.gateway_credentials where digest=pg_catalog.sha256(pg_catalog.convert_to(p_secret,'UTF8'))) then raise exception 'Verified server and staff required.'; end if;
 select * into t from ssg_private.course_store_letter_uploads where id=p_id and actor=auth.uid() for update;
 if not found then raise exception 'Upload not found.'; end if;
 if t.completed_at is not null then return '{"ok":true}'; end if;
 if t.expires_at<now() or not exists(select from storage.objects where bucket_id='course-store-letters' and name=t.object_path and (metadata->>'size')::bigint=t.byte_size and metadata->>'mimetype'='application/pdf') then raise exception 'File verification failed.'; end if;
 select * into p from public.course_store_purchases where id=t.purchase_id for update;
 update public.course_store_fulfillments set object_path=t.object_path,status='ready',completed_by=auth.uid(),updated_at=now() where purchase_id=p.id;
 update ssg_private.course_store_letter_uploads set completed_at=now() where id=t.id;
 insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),p.enrollment_id,'store.letter_published',jsonb_build_object('purchase_id',p.id,'upload_id',t.id));
 return '{"ok":true}';
end $$;
revoke all on function public.ssg_store_finish_letter(uuid,text) from public,anon;
grant execute on function public.ssg_store_finish_letter(uuid,text) to authenticated;

create function ssg_private.store_internship_delivery() returns trigger language plpgsql security definer set search_path='' as $$
declare purchased public.course_store_purchases;
begin
 select * into purchased from public.course_store_purchases where application_id=new.application_id and environment='production' and status='paid' and offer='internship';
 if found then
  update public.course_store_fulfillments set status=case when new.status in ('active','completed') then 'ready' else 'requested' end,updated_at=now() where purchase_id=purchased.id;
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),purchased.enrollment_id,'store.internship_access_updated',jsonb_build_object('purchase_id',purchased.id,'internship_enrollment_id',new.id,'status',new.status));
 end if;
 return new;
end $$;
revoke all on function ssg_private.store_internship_delivery() from public,anon,authenticated;
create trigger store_internship_delivery after insert or update of status on public.enrollments for each row execute function ssg_private.store_internship_delivery();
commit;
