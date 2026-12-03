begin;
alter table public.enrollments add column start_date date,
 add column completion_pass_percent numeric(5,2) check(completion_pass_percent between 0 and 100);
alter table public.profiles add column phone text, add column city text, add column linkedin text, add column github text,
 add column student_profile_version integer not null default 0;
alter table public.issued_documents add column template_version text check(length(template_version) between 1 and 100);
alter table public.support_tickets add column enrollment_id uuid references public.enrollments(id),
 add column reference uuid unique default gen_random_uuid(), add column request_key uuid, add column student_category text;
alter table public.support_tickets drop constraint support_tickets_status_check;
alter table public.support_tickets add constraint support_tickets_status_check check(status in ('open','in_progress','closed','awaiting_student','resolved'));
alter table public.support_tickets add constraint support_tickets_portal_category_check
 check(student_category in ('account','assignments','resources','assessment','certificates','payments','technical','general'));
create unique index support_tickets_student_request_idx on public.support_tickets(user_id,request_key) where request_key is not null;
create index support_tickets_enrollment_idx on public.support_tickets(enrollment_id,created_at desc);
create index support_tickets_student_time_idx on public.support_tickets(user_id,created_at desc);

create table public.document_entitlements (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null references public.enrollments(id),
 document_type text not null check(document_type in ('offer_letter','certificate_of_completion','letter_of_recommendation','experience_letter','student_id_card')),
 source text not null check(source in ('enrollment','purchase','legacy','staff')),
 status text not null default 'granted' check(status in ('granted','revoked')),
 payment_id uuid references public.payments(id),
 granted_at timestamptz not null default now(),
 unique(enrollment_id,document_type)
);
create index document_entitlements_payment_idx on public.document_entitlements(payment_id);
create table public.completion_approvals (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null references public.enrollments(id),
 approver_id uuid not null references public.profiles(id),
 status text not null check(status in ('approved','revoked')),
 threshold numeric(5,2) not null check(threshold between 0 and 100),
 created_at timestamptz not null default now()
);
create index completion_approval_scope_idx on public.completion_approvals(enrollment_id,created_at desc,id);
create index completion_approval_approver_idx on public.completion_approvals(approver_id);
create table public.support_messages (
 id uuid primary key default gen_random_uuid(),
 ticket_id uuid not null references public.support_tickets(id),
 author_id uuid not null references auth.users(id),
 author_role text not null check(author_role in ('student','staff')),
 body text not null check(length(btrim(body)) between 2 and 2500),
 internal_only boolean not null default false,
 request_key uuid unique,
 created_at timestamptz not null default now(),
 check(author_role='staff' or not internal_only)
);
create index support_messages_ticket_time_idx on public.support_messages(ticket_id,created_at,id);
create index support_messages_author_time_idx on public.support_messages(author_id,created_at desc);

alter table public.document_entitlements enable row level security;
alter table public.completion_approvals enable row level security;
alter table public.support_messages enable row level security;
revoke all on public.document_entitlements, public.completion_approvals, public.support_messages from public, anon, authenticated;
grant select(id,enrollment_id,document_type,source,status,payment_id,granted_at) on public.document_entitlements to authenticated;
grant select(id,enrollment_id,status,threshold,created_at) on public.completion_approvals to authenticated;
grant select(id,enrollment_id,reference,subject,message,status,student_category,created_at,updated_at) on public.support_tickets to authenticated;
grant select(id,ticket_id,author_role,body,created_at) on public.support_messages to authenticated;
grant select(id,application_id,amount_minor,currency,status,created_at) on public.payments to authenticated;

create policy ssg_entitlement_owner on public.document_entitlements for select to authenticated using (
 enrollment_id in(select e.id from ssg_private.student_enrollments() e)
);
create policy ssg_completion_owner on public.completion_approvals for select to authenticated using (
 enrollment_id in(select e.id from ssg_private.student_enrollments() e)
);
create policy ssg_support_ticket_owner on public.support_tickets for select to authenticated using (
 user_id=(select auth.uid()) and enrollment_id in(select e.id from ssg_private.student_enrollments() e)
);
create policy ssg_support_messages_owner on public.support_messages for select to authenticated using (
 not internal_only and exists(select from public.support_tickets t where t.id=support_messages.ticket_id
  and t.user_id=(select auth.uid()) and t.enrollment_id in(select e.id from ssg_private.student_enrollments() e))
);
create policy ssg_payment_owner on public.payments for select to authenticated using (
 exists(select from public.enrollments e join public.applications a on a.id=e.application_id
 where e.id in(select x.id from ssg_private.student_enrollments() x)
 and a.id=payments.application_id and a.user_id=(select auth.uid()))
);

create function ssg_private.credential_type(value text) returns text
language sql immutable set search_path='' as $$
 select case regexp_replace(lower(trim(value)), '[^a-z0-9]+', '_', 'g')
 when 'internship_offer_letter' then 'offer_letter'
 when 'offer' then 'offer_letter'
 when 'completion_certificate' then 'certificate_of_completion'
 when 'certificate' then 'certificate_of_completion'
 when 'lor' then 'letter_of_recommendation'
 when 'recommendation_letter' then 'letter_of_recommendation'
 when 'experience_certificate' then 'experience_letter'
 else regexp_replace(lower(trim(value)), '[^a-z0-9]+', '_', 'g') end
$$;
revoke all on function ssg_private.credential_type(text) from public,anon,authenticated;

-- Only trusted routines call this aggregate. An approved completion requires a configured
-- threshold, real marks for every mandatory assignment, and a scoped staff decision.
create function ssg_private.completion_progress(p_enrollment uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 with enrolled as (select * from public.enrollments where id=p_enrollment),
 weeks as (
  select m.id from public.weekly_modules m join enrolled e on (e.batch_id,e.domain_id)=(m.batch_id,m.domain_id)
  where m.required and m.published_at<=now()
 ), checked as (
  select w.id,
  count(a.id)>0 and bool_and(coalesce(s.status<>'withdrawn' and s.submitted_at is not null, summary.submitted_at is not null)) as submitted,
  count(a.id)>0 and bool_and(case when a.id is null then false when s.id is null then coalesce(summary.status='assessed',false)
    else s.status in ('reviewed','approved') and r.id is not null end) as assessed,
  count(a.id)>0 and bool_and(coalesce(s.status in ('reviewed','approved') and r.marks*100>=e.completion_pass_percent*r.max_marks,false)) as passed
  from weeks w cross join enrolled e
  left join public.assignments a on a.module_id=w.id and a.required and a.published_at<=now()
  left join lateral(select sp.id,sp.status,sp.submitted_at from public.submissions sp where sp.enrollment_id=e.id and sp.assignment_id=a.id and sp.status<>'draft' order by sp.attempt desc limit 1) s on true
  left join lateral(select rv.id,rv.marks,rv.max_marks from public.submission_reviews rv where rv.submission_id=s.id and rv.status in ('approved','reviewed') and rv.marks is not null order by rv.reviewed_at desc,rv.id desc limit 1) r on true
  left join public.submission_summaries summary on summary.enrollment_id=e.id and summary.assignment_id=a.id
  group by w.id
 )
 select jsonb_build_object('required',count(*),'submitted',count(*) filter(where submitted),'assessed',count(*) filter(where assessed),
 'passed',count(*)>0 and bool_and(passed),'threshold',(select completion_pass_percent from enrolled),
 'approval',(select ca.status from public.completion_approvals ca where ca.enrollment_id=p_enrollment and ca.threshold=(select completion_pass_percent from enrolled) order by ca.created_at desc,ca.id desc limit 1))
 from checked
$$;
revoke all on function ssg_private.completion_progress(uuid) from public,anon,authenticated;

create function ssg_private.student_services(p_enrollment uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.enrollments; u auth.users; pr public.profiles; t public.support_tickets;
 subject text; body text; category text; request_key_value uuid; ticket_key uuid;
 pv text; new_name text; phone_value text; city_value text; linkedin_value text; github_value text;
begin
 select v.* into e from public.enrollments v
 join public.profiles p on p.id=v.user_id
 where v.id=p_enrollment and v.user_id=(select auth.uid()) and v.status in ('active','completed') and p.status='active'
 and exists(select from public.user_roles r where r.user_id=v.user_id and r.role='student') for share of v;
 if not found then return '{"status":"unavailable"}'; end if;
 select * into u from auth.users where id=e.user_id and email_confirmed_at is not null and email is not null;
 if not found then return '{"status":"unavailable"}'; end if;
 if p_action='certification' then
  return jsonb_build_object('status','ok','email',u.email,'progress',ssg_private.completion_progress(e.id),
   'payments',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'amount_minor',p.amount_minor,'currency',p.currency,'status',p.status,'created_at',p.created_at) order by p.created_at desc)
     from public.payments p join public.applications a on a.id=p.application_id where p.application_id=e.application_id
     and (a.user_id=u.id or (a.user_id is null and a.email=lower(u.email)))),'[]'::jsonb),
   'documents',coalesce((select jsonb_agg(jsonb_build_object(
     'id',d.id,'kind',ssg_private.credential_type(d.document_type),'issued',d.issued_on,
     'token',d.verification_token,
     'validity',case when d.status='revoked' then 'revoked' when d.expires_on < (now() at time zone 'Asia/Kolkata')::date then 'expired' else 'valid' end,
     'downloadable',d.status='valid' and (d.expires_on is null or d.expires_on >= (now() at time zone 'Asia/Kolkata')::date)
       and exists(select from storage.objects o where o.bucket_id='ssg-student-documents' and o.name=d.student_storage_path)
   ) order by d.issued_on desc,d.created_at desc) from public.issued_documents d
   where d.user_id=u.id and d.enrollment_id=e.id and d.status in ('valid','revoked') and d.issued_on <= (now() at time zone 'Asia/Kolkata')::date),'[]'::jsonb));
 elsif p_action='profile_read' then
  select * into pr from public.profiles where id=u.id;
  return jsonb_build_object('status','ok','email',u.email,'studentId',pr.student_id,'name',pr.display_name,'phone',coalesce(pr.phone,(select phone from public.applications where id=e.application_id and user_id=u.id)),
    'city',pr.city,'linkedin',coalesce(pr.linkedin,(select linkedin from public.applications where id=e.application_id and user_id=u.id)),
    'github',pr.github,'version',pr.student_profile_version,'startDate',coalesce(e.start_date,(select (starts_at at time zone 'Asia/Kolkata')::date from public.batches where id=e.batch_id)));
 elsif p_action='profile_save' then
  pv=p_data->>'version'; new_name=btrim(coalesce(p_data->>'name','')); phone_value=btrim(coalesce(p_data->>'phone',''));
  city_value=btrim(coalesce(p_data->>'city','')); linkedin_value=btrim(coalesce(p_data->>'linkedin','')); github_value=btrim(coalesce(p_data->>'github',''));
  if not coalesce(pv ~ '^[0-9]{1,9}$',false) or length(new_name) not between 2 and 140 or new_name ~ '[[:cntrl:]]'
   or length(city_value)>100 or city_value ~ '[[:cntrl:]]'
   or (phone_value<>'' and (phone_value !~ '^[+]?[0-9 ()-]{7,24}$' or length(regexp_replace(phone_value,'[^0-9]','','g')) not between 7 and 15))
   or (linkedin_value<>'' and (length(linkedin_value)>250 or linkedin_value !~* '^https://(www[.])?linkedin[.]com/in/[a-z0-9_%.-]+/?$'))
   or (github_value<>'' and (length(github_value)>250 or github_value !~* '^https://github[.]com/[a-z0-9-]+/?$')) then return '{"status":"invalid"}'; end if;
  update public.profiles set display_name=new_name,phone=phone_value,city=city_value,linkedin=linkedin_value,github=github_value,
   student_profile_version=student_profile_version+1,updated_at=clock_timestamp()
  where id=u.id and status='active' and student_profile_version=pv::integer returning * into pr;
  if not found then return '{"status":"stale"}'; end if;
  insert into public.audit_logs(actor_id,action,entity_id) values(u.id,'student.profile_updated',u.id);
  return jsonb_build_object('status','ok','version',pr.student_profile_version);
 elsif p_action not in ('ticket','reply') then
  return '{"status":"invalid"}';
 end if;

 body=btrim(coalesce(p_data->>'message',''));
 if length(body) not between 2 and 2500 or not coalesce((p_data->>'key') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$',false) then return '{"status":"invalid"}'; end if;
 request_key_value=(p_data->>'key')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(u.id::text,315));
 if p_action='ticket' then
   select * into t from public.support_tickets x where x.user_id=u.id and x.enrollment_id=e.id and x.request_key=request_key_value;
   if found then return jsonb_build_object('status','ok','reference',t.reference); end if;
   if (select count(*) from public.support_tickets x where x.user_id=u.id and x.created_at>=clock_timestamp()-interval '15 minutes')>=4 then return '{"status":"limited"}'; end if;
   subject=btrim(coalesce(p_data->>'subject','')); category=p_data->>'category';
   if length(subject) not between 4 and 140 or subject ~ '[[:cntrl:]]' or not coalesce(category in ('account','assignments','resources','assessment','certificates','payments','technical','general'),false) then return '{"status":"invalid"}'; end if;
   insert into public.support_tickets(user_id,enrollment_id,email,subject,message,category,student_category,request_key)
   values(u.id,e.id,u.email,subject,body,case category when 'account' then 'login' when 'assignments' then 'assignments' when 'certificates' then 'credentials' else 'other' end,category,request_key_value)
   returning * into t;
   insert into public.audit_logs(actor_id,action,entity_id) values(u.id,'student.support_created',t.id);
 else
   if not coalesce((p_data->>'ticket') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$',false) then return '{"status":"invalid"}'; end if;
   ticket_key=(p_data->>'ticket')::uuid;
   select * into t from public.support_tickets x where x.id=ticket_key and x.user_id=u.id and x.enrollment_id=e.id for update;
   if not found then return '{"status":"unavailable"}'; end if;
   if exists(select from public.support_messages m where m.ticket_id=t.id and m.author_id=u.id and m.request_key=request_key_value) then return jsonb_build_object('status','ok','reference',t.reference); end if;
   if t.status not in ('open','in_progress','awaiting_student') then return '{"status":"closed"}'; end if;
   if (select count(*) from public.support_messages m where m.author_id=u.id and m.author_role='student' and m.created_at>=clock_timestamp()-interval '15 minutes')>=12 then return '{"status":"limited"}'; end if;
   insert into public.support_messages(ticket_id,author_id,author_role,body,request_key) values(t.id,u.id,'student',body,request_key_value);
   update public.support_tickets set status=case when status='awaiting_student' then 'in_progress' else status end,updated_at=clock_timestamp() where id=t.id;
 end if;
 return jsonb_build_object('status','ok','reference',t.reference);
end $$;
revoke all on function ssg_private.student_services(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.student_services(uuid,text,jsonb) to authenticated;
create function public.ssg_student_services(p_enrollment uuid,p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select ssg_private.student_services(p_enrollment,p_action,p_data)
$$;
revoke all on function public.ssg_student_services(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_student_services(uuid,text,jsonb) to authenticated;

-- Future trusted staff service: accepts only a verified, authorized staff actor from its
-- server session. This contract has no public or authenticated client execute grant.
create function ssg_private.workspace_staff(p_staff uuid,p_target uuid,p_action text,p_data jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare e public.enrollments; t public.support_tickets; p jsonb; output_id uuid; kind text;
 next_status text; message text; private_note boolean; attached_path text; version text; recipient text; programme text; number text; expiry date;
begin
 if not exists(select from public.profiles pr join public.user_roles r on r.user_id=pr.id join auth.users u on u.id=pr.id
   where pr.id=p_staff and pr.status='active' and u.email_confirmed_at is not null
   and (r.role='administrator' or (p_action='support_reply' and r.role='reviewer'))) then raise exception 'Staff role required'; end if;
 if p_action='support_reply' then
   select * into t from public.support_tickets where id=p_target and enrollment_id is not null and user_id is not null for update;
   if not found or not exists(select from public.enrollments v where v.id=t.enrollment_id and v.user_id=t.user_id) then raise exception 'Ticket unavailable'; end if;
   message=btrim(coalesce(p_data->>'message','')); private_note=coalesce(p_data->'internal'='true'::jsonb,false);
   next_status=coalesce(p_data->>'status',t.status);
   if next_status not in ('open','in_progress','awaiting_student','resolved','closed') or length(message) not between 2 and 2500 then raise exception 'Invalid message'; end if;
   insert into public.support_messages(ticket_id,author_id,author_role,body,internal_only) values(t.id,p_staff,'staff',message,private_note) returning id into output_id;
   if not private_note then
     update public.support_tickets set status=next_status,updated_at=clock_timestamp() where id=t.id;
     insert into public.student_notifications(enrollment_id,kind,title) values(t.enrollment_id,'support_reply','Academy support replied');
   end if;
 else
   select * into e from public.enrollments where id=p_target and status in ('active','completed') for update;
   if not found then raise exception 'Enrollment unavailable'; end if;
   p=ssg_private.completion_progress(e.id);
   if p_action in ('approve_completion','revoke_completion') then
     if e.completion_pass_percent is null or (p_action='approve_completion' and (p->>'passed') is distinct from 'true') then raise exception 'Passing requirements are incomplete'; end if;
     if p_action='revoke_completion' and (p->>'approval') is distinct from 'approved' then raise exception 'No approval to revoke'; end if;
     if p_action='approve_completion' and p->>'approval'='approved' then raise exception 'Completion already approved'; end if;
     insert into public.completion_approvals(enrollment_id,approver_id,status,threshold)
     values(e.id,p_staff,case p_action when 'approve_completion' then 'approved' else 'revoked' end,e.completion_pass_percent) returning id into output_id;
   elsif p_action='issue_document' then
     kind=ssg_private.credential_type(coalesce(p_data->>'kind','')); attached_path=p_data->>'path'; version=btrim(coalesce(p_data->>'template','')); number=p_data->>'number';
     if kind not in ('offer_letter','certificate_of_completion','letter_of_recommendation','experience_letter','student_id_card')
       or not exists(select from public.document_entitlements g where g.enrollment_id=e.id and g.document_type=kind and g.status='granted') then raise exception 'An active entitlement is required'; end if;
     if kind in ('certificate_of_completion','letter_of_recommendation','experience_letter') and
       ((p->>'passed') is distinct from 'true' or (p->>'approval') is distinct from 'approved') then raise exception 'Completion has not been approved'; end if;
     if length(version) not between 1 and 100 or not coalesce(number ~ '^[A-Z0-9-]{12,96}$',false)
       or not coalesce(attached_path like e.id::text||'/%',false)
       or not exists(select from storage.objects o where o.bucket_id='ssg-student-documents' and o.name=attached_path and o.metadata->>'mimetype'='application/pdf') then raise exception 'Approved template and stored PDF required'; end if;
     if exists(select from public.issued_documents d where d.enrollment_id=e.id and d.user_id=e.user_id and ssg_private.credential_type(d.document_type)=kind and d.status='valid' and (d.expires_on is null or d.expires_on >= (now() at time zone 'Asia/Kolkata')::date)) then raise exception 'A valid document already exists'; end if;
     select a.legal_name into recipient from public.applications a where a.id=e.application_id and a.user_id=e.user_id;
     if recipient is null then recipient=btrim(coalesce(p_data->>'verified_recipient','')); end if;
     if length(recipient) not between 2 and 140 or recipient ~ '[[:cntrl:]]' then raise exception 'A verified recipient name is required'; end if;
     select title into programme from public.internship_domains where id=e.domain_id;
     expiry=nullif(p_data->>'expires_on','')::date;
     insert into public.issued_documents(enrollment_id,user_id,document_number,document_type,recipient_display_name,programme_title,issued_on,expires_on,status,student_storage_path,template_version)
     values(e.id,e.user_id,number,kind,recipient,programme,(now() at time zone 'Asia/Kolkata')::date,expiry,'valid',attached_path,version) returning id into output_id;
     insert into public.student_notifications(enrollment_id,kind,title) values(e.id,'document_issued','An internship document is available');
   else raise exception 'Unsupported staff action'; end if;
 end if;
 insert into public.audit_logs(actor_id,action,entity_id) values(p_staff,'workspace.'||p_action,output_id);
 return output_id;
end $$;
revoke all on function ssg_private.workspace_staff(uuid,uuid,text,jsonb) from public,anon,authenticated;

alter table public.student_notifications drop constraint student_notifications_kind_check;
alter table public.student_notifications add constraint student_notifications_kind_check
 check(kind in ('enrollment_approved','assignment_published','deadline_reminder','assessment_feedback','document_issued','announcement','support_reply'));
commit;
