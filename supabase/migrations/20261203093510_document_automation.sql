begin;
alter table public.issued_documents add column title text check(length(title) between 2 and 160),
 add column created_by uuid references public.profiles(id), add column revoked_at timestamptz, add column revocation_reason text,
 add column generated_for uuid unique;
alter table ssg_private.onboarding_jobs add column enrollment_id uuid references public.enrollments(id),
 add column offer_id uuid references public.issued_documents(id), add column lease uuid,
 add column lease_until timestamptz, add column retry_at timestamptz not null default now(),
 add column last_error text, add column manual_run boolean not null default false;
create index onboarding_claim_idx on ssg_private.onboarding_jobs(status,retry_at);
create table ssg_private.document_templates (
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('offer_letter','experience_letter','letter_of_recommendation')),
 version text not null check(length(version) between 1 and 80), background text not null unique, mime text not null,
 layout jsonb not null check(jsonb_typeof(layout)='object'), approved_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(), archived_at timestamptz, unique(kind,version)
);
create unique index document_active_template_idx on ssg_private.document_templates(kind) where archived_at is null;
create table ssg_private.outgoing_mail (
 id uuid primary key default gen_random_uuid(), enroll_id uuid references public.enrollments(id),
 onboarding_id uuid unique references ssg_private.onboarding_jobs(id), recipient text not null,
 subject text not null check(length(subject) between 2 and 180 and subject !~ '[[:cntrl:]]'), body text not null check(length(body) between 2 and 12000),
 attachment_ids uuid[] not null default '{}', signup_until timestamptz, signup_used_at timestamptz, signup_lease uuid, signup_lease_until timestamptz,
 trigger_source text not null check(trigger_source in ('automatic','manual','test')),
 created_by uuid not null references public.profiles(id), scheduled_at timestamptz not null default now(),
 status text not null default 'queued' check(status in ('queued','processing','accepted','delivered','bounced','failed')),
 lease uuid, lease_until timestamptz, first_attempt_at timestamptz, attempts int not null default 0,
 provider_id text unique, error text, sent_at timestamptz, created_at timestamptz not null default now()
);
create index outgoing_mail_claim_idx on ssg_private.outgoing_mail(status,scheduled_at);
create table ssg_private.mail_events (
 id text primary key, provider_id text not null, event_status text not null check(event_status in('delivered','bounced')),
 created_at timestamptz not null default now()
);
create index mail_events_provider_idx on ssg_private.mail_events(provider_id);
alter table ssg_private.document_templates enable row level security;
alter table ssg_private.outgoing_mail enable row level security;
alter table ssg_private.mail_events enable row level security;
revoke all on ssg_private.document_templates,ssg_private.outgoing_mail,ssg_private.mail_events from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ssg-document-templates','ssg-document-templates',false,10485760,array['application/pdf','image/png','image/jpeg'])
on conflict (id) do nothing;
create function ssg_private.document_staff() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(ssg_private.admin_role() in ('administrator','super_admin'),false)
$$;
revoke all on function ssg_private.document_staff() from public,anon,authenticated;
grant execute on function ssg_private.document_staff() to authenticated;
create policy staff_document_read on storage.objects for select to authenticated using (
 bucket_id in ('ssg-student-documents','ssg-document-templates') and ssg_private.document_staff()
);
create policy staff_template_upload on storage.objects for insert to authenticated with check (
 bucket_id='ssg-document-templates' and ssg_private.document_staff()
 and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}$' and split_part(name,'/',1)=auth.uid()::text
);
create function ssg_private.staff_own_draft(obj text) returns boolean
language sql stable security definer set search_path='' as $$
 select ssg_private.document_staff() and exists(select from public.issued_documents d where d.student_storage_path=obj and d.created_by=auth.uid() and d.status='draft')
$$;
revoke all on function ssg_private.staff_own_draft(text) from public,anon,authenticated;
grant execute on function ssg_private.staff_own_draft(text) to authenticated;
create policy staff_document_upload on storage.objects for insert to authenticated with check (
 bucket_id='ssg-student-documents' and ssg_private.staff_own_draft(name)
);

create function ssg_private.paid_approval(app uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select from public.applications a join public.payments p on p.application_id=a.id
 join ssg_private.cashfree_orders o on o.payment_id=p.id and o.application_id=a.id
 join ssg_private.cashfree_events x on x.order_id=o.id and x.provider_payment_id=p.provider_reference
 where a.id=app and a.status='approved' and p.status='paid' and p.review_status='verified' and p.amount_minor=50000
 and p.currency='INR' and o.status='paid' and x.status='paid')
$$;
revoke all on function ssg_private.paid_approval(uuid) from public,anon,authenticated;

create function ssg_private.document_context(enrollment uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('student_name',coalesce(a.legal_name,p.display_name),'student_id',p.student_id,
 'internship_domain',d.title,'batch_id',b.code,'start_date',coalesce(e.start_date,a.internship_start,(b.starts_at at time zone 'Asia/Kolkata')::date),
 'end_date',(b.ends_at at time zone 'Asia/Kolkata')::date,'email',u.email,'enrollment',e.id,'user',e.user_id)
 from public.enrollments e join public.profiles p on p.id=e.user_id join auth.users u on u.id=e.user_id
 join public.batches b on b.id=e.batch_id join public.internship_domains d on d.id=e.domain_id
 left join public.applications a on a.id=e.application_id where e.id=enrollment and e.status in ('active','completed') and p.status='active'
$$;
revoke all on function ssg_private.document_context(uuid) from public,anon,authenticated;

create function ssg_private.reserve_document(enrollment uuid,kind text,caption text,actor uuid,job uuid default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare ctx jsonb; cred public.issued_documents; template ssg_private.document_templates; new_id uuid:=gen_random_uuid();
begin
 if kind not in ('offer_letter','experience_letter','letter_of_recommendation','student_id_card','certificate_of_completion')
  or length(trim(caption)) not between 2 and 160 then return '{"status":"invalid"}'; end if;
 perform 1 from public.enrollments where id=enrollment for update;
 ctx:=ssg_private.document_context(enrollment);
 if ctx is null then return '{"status":"missing"}'; end if;
 if not exists(select from public.document_entitlements d where d.enrollment_id=enrollment and d.document_type=kind and d.status='granted') then
   return '{"status":"entitlement"}';
 end if;
 if kind in ('experience_letter','letter_of_recommendation','certificate_of_completion')
   and ((select a.status from public.completion_approvals a where a.enrollment_id=enrollment order by a.created_at desc,a.id desc limit 1) is distinct from 'approved')
 then return '{"status":"completion"}'; end if;
 select * into cred from public.issued_documents d where d.enrollment_id=enrollment and ssg_private.credential_type(d.document_type)=kind
   and ((job is not null and d.generated_for=job) or (d.status='valid' and (d.expires_on is null or d.expires_on >= (now() at time zone 'Asia/Kolkata')::date)))
 order by d.created_at desc limit 1;
 if cred.id is not null and cred.status='revoked' then return '{"status":"revoked"}'; end if;
 if cred.id is null then
   insert into public.issued_documents(id,enrollment_id,user_id,document_number,document_type,recipient_display_name,programme_title,issued_on,
     status,student_storage_path,created_by,title,generated_for)
   values(new_id,enrollment,(ctx->>'user')::uuid,'SSG-'||upper(substr(replace(new_id::text,'-',''),1,24)),kind,
      ctx->>'student_name',ctx->>'internship_domain',(now() at time zone 'Asia/Kolkata')::date,
      'draft',enrollment||'/'||new_id||'.pdf',actor,trim(caption),job) returning * into cred;
 end if;
 select * into template from ssg_private.document_templates t where t.kind=reserve_document.kind and t.archived_at is null;
 return jsonb_build_object('status','ok','document',to_jsonb(cred),'template',to_jsonb(template),'context',ctx);
end $$;
revoke all on function ssg_private.reserve_document(uuid,text,text,uuid,uuid) from public,anon,authenticated;

create function ssg_private.publish_document(target uuid,version_label text,actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare d public.issued_documents; kind text;
begin
 select * into d from public.issued_documents where id=target;
 if d.id is null then return '{"status":"missing"}'; end if;
 perform 1 from public.enrollments where id=d.enrollment_id for update;
 select * into d from public.issued_documents where id=target for update;
 kind:=ssg_private.credential_type(d.document_type);
 if d.status='valid' then return '{"status":"ok"}'; end if;
 if d.status<>'draft' or d.created_by<>actor then return '{"status":"denied"}'; end if;
 if not exists(select from public.document_entitlements x where x.enrollment_id=d.enrollment_id and x.document_type=kind and x.status='granted') then
   return '{"status":"entitlement"}'; end if;
 if kind in ('experience_letter','letter_of_recommendation','certificate_of_completion') and
  ((select a.status from public.completion_approvals a where a.enrollment_id=d.enrollment_id order by a.created_at desc,a.id desc limit 1) is distinct from 'approved')
 then return '{"status":"completion"}'; end if;
 if exists(select from public.issued_documents x where x.enrollment_id=d.enrollment_id and ssg_private.credential_type(x.document_type)=kind 
   and x.status='valid' and (x.expires_on is null or x.expires_on>=(now() at time zone 'Asia/Kolkata')::date)) then return '{"status":"duplicate"}'; end if;
 if not exists(select from storage.objects o where o.bucket_id='ssg-student-documents' and o.name=d.student_storage_path
   and o.metadata->>'mimetype'='application/pdf' and (o.metadata->>'size')::bigint between 1 and 10485760) then return '{"status":"file"}'; end if;
 update public.issued_documents set status='valid',template_version=left(version_label,100),updated_at=now() where id=target;
 insert into public.student_notifications(enrollment_id,kind,title) values(d.enrollment_id,'document_issued','An internship document is available');
 insert into public.audit_logs(actor_id,action,entity_id) values(actor,'document.publish',target);
 return '{"status":"ok"}';
end $$;
revoke all on function ssg_private.publish_document(uuid,text,uuid) from public,anon,authenticated;

create function public.ssg_automation_worker(op text,v jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j ssg_private.onboarding_jobs; mail ssg_private.outgoing_mail; a public.applications; e public.enrollments;
 usr auth.users; profile public.profiles; actor uuid; lease_key uuid:=(v->>'lease')::uuid; oid uuid:=(v->>'id')::uuid;
 requested_user uuid:=(v->>'user')::uuid; target uuid; supplied text; state text; setup jsonb;
 reserve jsonb; intro text; subj text; context jsonb; alphabet text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
 if (auth.jwt()->>'role') is distinct from 'service_role' then return '{"status":"denied"}'; end if;
 select value into setup from public.platform_settings where key='automation';
 setup:=coalesce(setup,'{}'::jsonb);
 if op in ('onboarding_claim','mail_claim') and setup->>'paused'='true' then return '{"status":"empty"}'; end if;
 if op='onboarding_claim' then
   select * into j from ssg_private.onboarding_jobs q
   where (q.manual_run or setup->>'provision'='true') and attempts<8 and retry_at<=now()
     and (status='queued' or (status='processing' and lease_until<now()))
   order by q.created_at,q.id limit 1 for update skip locked;
   if not found then return '{"status":"empty"}'; end if;
   if not ssg_private.paid_approval(j.application_id) then
     update ssg_private.onboarding_jobs set status='failed',last_error='payment_or_approval' where id=j.id;
     return '{"status":"blocked"}';
   end if;
   select * into a from public.applications where id=j.application_id;
   select u.* into usr from auth.users u where lower(u.email)=a.email and u.deleted_at is null limit 1;
   if usr.id is not null and exists(select from public.user_roles r where r.user_id=usr.id and r.role<>'student') then
     update ssg_private.onboarding_jobs set status='failed',last_error='staff_identity' where id=j.id;
     return '{"status":"blocked"}';
   end if;
   update ssg_private.onboarding_jobs set status='processing',attempts=attempts+1,lease=gen_random_uuid(),
    lease_until=now()+interval '3 minutes',updated_at=now() where id=j.id returning * into j;
   return jsonb_build_object('status','ok','id',j.id,'lease',j.lease,'email',a.email,'user',usr.id,'manual',j.manual_run,'settings',setup);
 elsif op in ('provision','reserve_offer','publish_offer','welcome','onboarding_error') then
   select * into j from ssg_private.onboarding_jobs where id=oid and lease=lease_key and status='processing' and lease_until>now() for update;
   if not found then return '{"status":"lease"}'; end if;
   if op='onboarding_error' then
     update ssg_private.onboarding_jobs set status=case when attempts>=8 or v->>'error' in ('template_missing','manual_offer','manual_email','staff_identity','existing_batch','email_unconfigured')
       then 'failed' else 'queued' end, lease=null,lease_until=null,retry_at=now()+make_interval(mins=>least(2^attempts,60)::int),
       last_error=left(v->>'error',100),updated_at=now() where id=oid;
     return '{"status":"ok"}';
   end if;
   if not ssg_private.paid_approval(j.application_id) then return '{"status":"payment_or_approval"}'; end if;
   select * into a from public.applications where id=j.application_id for update;
   if op='provision' then
     select * into usr from auth.users where id=requested_user and lower(email)=a.email and deleted_at is null;
     if usr.id is null or exists(select from public.user_roles r where r.user_id=requested_user and r.role<>'student') then return '{"status":"staff_identity"}'; end if;
     perform 1 from public.batches where id=a.batch_id for update;
     select * into e from public.enrollments where user_id=usr.id and batch_id=a.batch_id for update;
     if e.id is not null and (e.application_id is distinct from a.id or e.domain_id<>a.domain_id or e.status='revoked') then return '{"status":"existing_batch"}'; end if;
     insert into public.profiles(id,display_name,status,phone,linkedin) values(usr.id,a.legal_name,'active',a.phone,a.linkedin) on conflict(id) do nothing;
     select * into profile from public.profiles where id=usr.id for update;
     if profile.status='suspended' then return '{"status":"staff_identity"}'; end if;
     if profile.student_id is null then
       for attempt in 1..20 loop
         select string_agg(substr(alphabet,1+floor(random()*length(alphabet))::int,1),'') into supplied from generate_series(1,6);
         begin
           update public.profiles set student_id=supplied,status='active' where id=usr.id;
           exit;
         exception when unique_violation then
           if attempt=20 then raise; end if;
         end;
       end loop;
     else update public.profiles set status='active' where id=usr.id and status='pending'; end if;
     insert into public.user_roles(user_id,role) values(usr.id,'student') on conflict(user_id,role) do nothing;
     if e.id is null then
       insert into public.enrollments(user_id,application_id,batch_id,domain_id,status,start_date,completion_pass_percent)
       select usr.id,a.id,a.batch_id,a.domain_id,'active',coalesce(a.internship_start,(b.starts_at at time zone 'Asia/Kolkata')::date),b.pass_percent
       from public.batches b where id=a.batch_id returning * into e;
       insert into public.student_notifications(enrollment_id,kind,title) values(e.id,'enrollment_approved','Your enrollment is approved');
     end if;
     update public.applications set user_id=usr.id,updated_at=now() where id=a.id and (user_id is null or user_id=usr.id);
     if not found then raise exception 'Application has a different identity'; end if;
     insert into public.document_entitlements(enrollment_id,document_type,source,payment_id)
       select e.id,k,'enrollment',(select p.id from public.payments p where p.application_id=a.id and p.status='paid' and p.review_status='verified' limit 1)
       from unnest(array['offer_letter','experience_letter','letter_of_recommendation']) k on conflict(enrollment_id,document_type) do nothing;
     update ssg_private.onboarding_jobs set enrollment_id=e.id,updated_at=now() where id=j.id;
     return jsonb_build_object('status','ok','context',ssg_private.document_context(e.id));
   elsif op='reserve_offer' then
     if j.enrollment_id is null then return '{"status":"enrollment"}'; end if;
     reserve:=ssg_private.reserve_document(j.enrollment_id,'offer_letter','Internship Offer Letter',j.requested_by,j.id);
     if reserve->>'status'='ok' then update ssg_private.onboarding_jobs set offer_id=(reserve->'document'->>'id')::uuid where id=j.id; end if;
     return reserve;
   elsif op='publish_offer' then
     return ssg_private.publish_document(j.offer_id,v->>'version',j.requested_by);
   elsif op='welcome' then
     select d.id into target from public.issued_documents d where d.id=j.offer_id and d.status='valid' and d.enrollment_id=j.enrollment_id;
     if target is null then return '{"status":"missing"}'; end if;
     context:=ssg_private.document_context(j.enrollment_id);
     if context is null then return '{"status":"missing"}'; end if;
     subj:=v->>'subject'; intro:=v->>'body';
     insert into ssg_private.outgoing_mail(enroll_id,onboarding_id,recipient,subject,body,attachment_ids,signup_until,trigger_source,created_by)
     values(j.enrollment_id,j.id,context->>'email',subj,intro,array[target],now()+interval '48 hours','automatic',j.requested_by) on conflict(onboarding_id) do nothing;
     update ssg_private.onboarding_jobs set lease=null,lease_until=null,status='processing',last_error=null,updated_at=now() where id=j.id;
     return '{"status":"ok"}';
   end if;
 elsif op='mail_claim' then
   update ssg_private.outgoing_mail set status='failed',error='requires_provider_reconciliation',lease=null,lease_until=null
     where first_attempt_at<=now()-interval '23 hours' and (status='queued' or (status='processing' and lease_until<now()));
   select * into mail from ssg_private.outgoing_mail q where scheduled_at<=now() and attempts<8
     and (status='queued' or (status='processing' and lease_until<now()))
     and (first_attempt_at is null or first_attempt_at>now()-interval '23 hours') order by scheduled_at,id limit 1 for update skip locked;
   if not found then return '{"status":"empty"}'; end if;
   update ssg_private.outgoing_mail set status='processing',attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now()),
     lease=gen_random_uuid(),lease_until=now()+interval '3 minutes' where id=mail.id returning * into mail;
   return jsonb_build_object('status','ok','job',to_jsonb(mail),'settings',setup,'documents',coalesce((select jsonb_agg(jsonb_build_object(
     'path',d.student_storage_path,'number',d.document_number)) from public.issued_documents d
      where d.id=any(mail.attachment_ids) and d.enrollment_id=mail.enroll_id and d.status='valid'),'[]'));
 elsif op in ('mail_accept','mail_error') then
   select * into mail from ssg_private.outgoing_mail where id=oid and lease=lease_key and status='processing' and lease_until>now() for update;
   if not found then return '{"status":"lease"}'; end if;
   if op='mail_accept' then
     select case when bool_or(event_status='bounced') then 'bounced' when bool_or(event_status='delivered') then 'delivered' else 'accepted' end into state
       from ssg_private.mail_events where provider_id=v->>'provider_id';
     update ssg_private.outgoing_mail set status=state,provider_id=v->>'provider_id',sent_at=now(),lease=null,lease_until=null,error=null where id=oid;
     if mail.onboarding_id is not null then update ssg_private.onboarding_jobs set status='sent',updated_at=now() where id=mail.onboarding_id; end if;
   else
     state:=case when v->>'terminal'='true' or mail.attempts>=8 then 'failed' else 'queued' end;
     update ssg_private.outgoing_mail set status=state,error=left(v->>'error',100),lease=null,lease_until=null,
       scheduled_at=now()+make_interval(mins=>least(2^mail.attempts,60)::int) where id=oid;
     if state='failed' and mail.onboarding_id is not null then
       update ssg_private.onboarding_jobs set status='failed',last_error='email_failed',updated_at=now() where id=mail.onboarding_id;
     end if;
   end if;
   return '{"status":"ok"}';
 elsif op='mail_event' then
   if v->>'event' not in ('delivered','bounced') then return '{"status":"invalid"}'; end if;
   insert into ssg_private.mail_events(id,provider_id,event_status) values(v->>'event_id',v->>'provider_id',v->>'event') on conflict do nothing;
   if found then
      update ssg_private.outgoing_mail set status=v->>'event' where provider_id=v->>'provider_id' and status in ('accepted','delivered');
   end if;
   return '{"status":"ok"}';
 elsif op='activate' then
   update ssg_private.outgoing_mail set signup_lease=gen_random_uuid(),signup_lease_until=now()+interval '1 minute'
   where id=oid and signup_until>now() and signup_used_at is null and status in ('accepted','delivered') and onboarding_id is not null
     and (signup_lease_until is null or signup_lease_until<now())
   returning * into mail;
   if not found then return '{"status":"expired"}'; end if;
   context:=ssg_private.document_context(mail.enroll_id);
   if context is null or lower(context->>'email')<>mail.recipient then return '{"status":"denied"}'; end if;
   return jsonb_build_object('status','ok','email',mail.recipient,'user',context->>'user','lease',mail.signup_lease);
 elsif op in ('activate_finish','activate_release') then
   update ssg_private.outgoing_mail set signup_lease=null,signup_lease_until=null,
      signup_used_at=case when op='activate_finish' then now() else signup_used_at end
   where id=oid and signup_lease=lease_key and signup_used_at is null and signup_lease_until>now();
   return case when found then '{"status":"ok"}'::jsonb else '{"status":"lease"}'::jsonb end; end if;
 return '{"status":"invalid"}';
end $$;
revoke all on function public.ssg_automation_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_automation_worker(text,jsonb) to service_role;
commit;
