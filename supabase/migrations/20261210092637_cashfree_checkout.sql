begin;
alter table public.payments add column provider_environment text check (provider_environment in ('production','sandbox'));
create function ssg_private.cashfree_dispatch(p_secret text,p_bucket text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.applications; p public.payments; payment_id uuid; env text:=p_data->>'environment';
begin
 if length(p_bucket)<>64 or not ssg_private.gateway(p_secret,p_action||':'||p_bucket,20) then return '{"status":"limited"}'; end if;
 if env is null or env not in ('production','sandbox') then return '{"status":"unavailable"}'; end if;
 if p_action in ('payment_prepare','payment_status') then
   select * into a from public.applications where reference=(p_data->>'reference')::uuid and status not in ('declined','withdrawn') for update;
   if not found then return '{"status":"not_found"}'; end if;
   select * into p from public.payments where application_id=a.id and provider_environment=env and status in ('pending','paid') order by (status='paid') desc,created_at desc limit 1;
   if found and p.status='paid' then return '{"status":"paid"}'; end if;
   if p_action='payment_prepare' and p.id is null then
     payment_id:=gen_random_uuid();
     insert into public.payments(id,application_id,amount_minor,currency,provider_reference,provider_environment)
      values(payment_id,a.id,50000,'INR','ssg_'||payment_id,env) returning * into p;
     insert into public.audit_logs(action,entity_id) values('cashfree.order_reserved',p.id);
   end if;
   if p.id is null then return '{"status":"none"}'; end if;
   return jsonb_build_object('status','ok','payment_id',p.id,'application_id',a.id,'order_id',p.provider_reference,'name',a.legal_name,'email',a.email,'phone',a.phone);
 elsif p_action='payment_expire' then
   update public.payments set status='failed',updated_at=now() where provider_reference=p_data->>'order_id' and provider_environment=env and status='pending';
   return '{"status":"ok"}';
 elsif p_action='payment_confirm' then
   select * into p from public.payments where provider_reference=p_data->>'order_id' and provider_environment=env and amount_minor=50000 and currency='INR' for update;
   if not found or p.status not in ('pending','paid') then return '{"status":"not_found"}'; end if;
   if p.status='pending' then
     update public.payments set status='paid',updated_at=now() where id=p.id;
     insert into public.audit_logs(action,entity_id) values(case when env='production' then 'cashfree.payment_verified' else 'cashfree.sandbox_verified' end,p.id);
   end if;
   return '{"status":"paid"}';
 end if;
 return '{"status":"unavailable"}';
end $$;
revoke all on function ssg_private.cashfree_dispatch(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.cashfree_dispatch(text,text,text,jsonb) to anon;
create or replace function public.ssg_gateway(p_secret text,p_bucket text,p_action text,p_data jsonb) returns jsonb
language sql security invoker set search_path='' as $$
 select case when p_action in ('payment_prepare','payment_status','payment_confirm','payment_expire') then ssg_private.cashfree_dispatch(p_secret,p_bucket,p_action,p_data)
 else ssg_private.dispatch(p_secret,p_bucket,p_action,p_data) end
$$;
revoke all on function public.ssg_gateway(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_gateway(text,text,text,jsonb) to anon;
update public.internship_domains set fee_minor=50000,currency='INR' where published;
-- The owner requested that enrollment reopen for the existing published batch.
update public.batches set closes_at=starts_at-interval '1 second', registration_mode='internal',announcement_enabled=true,updated_at=now()
 where code='SSG-DEC-2026' and published and starts_at>now() and capacity is not null;
commit;
