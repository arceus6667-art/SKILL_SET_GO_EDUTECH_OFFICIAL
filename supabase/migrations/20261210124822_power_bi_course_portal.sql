begin;
-- Course learning state deliberately has no relationship to internship roles/enrollments.
create table public.course_configuration (
 course_id uuid primary key references public.courses(id), issuer text not null,
 estimated_minutes integer not null check(estimated_minutes > 0), external_courses jsonb not null,
 updated_at timestamptz not null default now()
);
create table public.course_enrollments (
 id uuid primary key default gen_random_uuid(), course_id uuid not null references public.courses(id),
 user_id uuid not null references auth.users(id), certificate_name text,
 name_confirmed_at timestamptz, status text not null default 'active' check(status in ('active','suspended')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(course_id,user_id), check((certificate_name is null) = (name_confirmed_at is null))
);
create index course_enrollments_user_idx on public.course_enrollments(user_id);
create table public.course_evidence (
 id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references public.course_enrollments(id),
 slot text not null check(slot in ('external_1','external_2','practical_1','practical_2','practical_3')),
 status text not null default 'pending_review' check(status in ('pending_review','changes_requested','approved')),
 object_path text not null unique, feedback text, submitted_at timestamptz not null default now(),
 reviewed_at timestamptz, reviewed_by uuid references auth.users(id), unique(enrollment_id,slot)
);
create table public.course_exam_results (
 enrollment_id uuid primary key references public.course_enrollments(id),
 status text not null default 'not_available' check(status in ('not_available','in_progress','passed','failed')),
 score integer check(score between 0 and 30), dashboard_approved boolean not null default false,
 passed_at timestamptz, updated_at timestamptz not null default now(),
 check(status <> 'passed' or (score >= 23 and dashboard_approved and passed_at is not null))
);
create table public.course_credentials (
 enrollment_id uuid primary key references public.course_enrollments(id),
 certificate_name text not null, document_number text not null unique, issued_at timestamptz not null default now(), object_path text
);
create table public.course_audit (
 id bigint generated always as identity primary key, actor_id uuid references auth.users(id),
 enrollment_id uuid references public.course_enrollments(id), action text not null, detail jsonb not null default '{}', created_at timestamptz not null default now()
);
create index course_audit_enrollment_idx on public.course_audit(enrollment_id);
create index course_audit_actor_idx on public.course_audit(actor_id);
create index course_evidence_reviewer_idx on public.course_evidence(reviewed_by);

insert into public.courses(slug,title,summary,description,difficulty,availability,status,approved_at)
values('power-bi-applied-analytics','Power BI Applied Analytics','Build practical analytics skills through two external courses, three assignments and a final assessment.','Issued by Skill Set Go Edutech. Four milestones connect guided learning with applied dashboard work.','Applied analytics','28 estimated learning hours','published',now())
on conflict(slug) do nothing;
insert into public.course_configuration(course_id,issuer,estimated_minutes,external_courses)
select id,'Skill Set Go Edutech',1680,'[
 {"slot":"external_1","title":"Microsoft Power BI","provider":"Infosys Springboard","minutes":692,"url":"https://infyspringboard.onwingspan.com/web/en/login?ref=%2Fapp%2Ftoc%2Flex_auth_0138420035052011529489_shared%2Foverview"},
 {"slot":"external_2","title":"Power BI for Business Professionals","provider":"Infosys Springboard","minutes":316,"url":"https://infyspringboard.onwingspan.com/web/en/login?ref=%2Fapp%2Ftoc%2Flex_auth_01329487630381056036366_shared%2Foverview"}
]'::jsonb from public.courses where slug='power-bi-applied-analytics';

-- Trusted provider identity + OAuth session, never editable user_metadata.
create function ssg_private.course_identity() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null
 and exists(select from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null)
 and exists(select from auth.identities i where i.user_id=auth.uid() and i.provider='google')
 and exists(select from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]')) a where a->>'method'='oauth')
 and not exists(select from public.profiles p where p.id=auth.uid() and p.status='suspended')
$$;
create function ssg_private.course_staff() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and auth.jwt()->>'aal'='aal2' and exists(
 select from public.user_roles r join public.profiles p on p.id=r.user_id join auth.users u on u.id=p.id
 where p.id=auth.uid() and p.status='active' and u.email_confirmed_at is not null and r.role in ('super_admin','administrator'))
$$;
create function ssg_private.course_owner(p_enrollment uuid) returns boolean language sql stable security definer set search_path='' as $$
 select ssg_private.course_identity() and exists(select from public.course_enrollments e where e.id=p_enrollment and e.user_id=auth.uid() and e.status='active')
$$;
revoke all on function ssg_private.course_identity(),ssg_private.course_staff(),ssg_private.course_owner(uuid) from public,anon;
grant usage on schema ssg_private to authenticated;
grant execute on function ssg_private.course_identity(),ssg_private.course_staff(),ssg_private.course_owner(uuid) to authenticated;

alter table public.course_configuration enable row level security;
alter table public.course_enrollments enable row level security;
alter table public.course_evidence enable row level security;
alter table public.course_exam_results enable row level security;
alter table public.course_credentials enable row level security;
alter table public.course_audit enable row level security;
revoke all on public.course_configuration,public.course_enrollments,public.course_evidence,public.course_exam_results,public.course_credentials,public.course_audit from public,anon,authenticated;
grant select on public.course_configuration to anon,authenticated;
grant select on public.course_enrollments,public.course_evidence,public.course_exam_results,public.course_credentials,public.course_audit to authenticated;
create policy course_config_public on public.course_configuration for select to anon,authenticated using(exists(select from public.courses c where c.id=course_id and c.status='published' and c.approved_at<=now()));
create policy course_enrollment_read on public.course_enrollments for select to authenticated using(ssg_private.course_owner(id) or ssg_private.course_staff());
create policy course_evidence_read on public.course_evidence for select to authenticated using(ssg_private.course_owner(enrollment_id) or ssg_private.course_staff());
create policy course_exam_read on public.course_exam_results for select to authenticated using(ssg_private.course_owner(enrollment_id) or ssg_private.course_staff());
create policy course_credential_read on public.course_credentials for select to authenticated using(ssg_private.course_owner(enrollment_id) or ssg_private.course_staff());
create policy course_audit_staff on public.course_audit for select to authenticated using(ssg_private.course_staff());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('course-evidence','course-evidence',false,8388608,array['application/pdf']);
create function ssg_private.course_upload_path(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select ssg_private.course_identity() and exists(select from public.course_enrollments e
 where e.user_id=auth.uid() and e.status='active' and e.name_confirmed_at is not null
 and p_path ~ ('^'||e.id::text||'/[a-f0-9-]{36}\.pdf$'))
$$;
revoke all on function ssg_private.course_upload_path(text) from public,anon;
grant execute on function ssg_private.course_upload_path(text) to authenticated;
create policy course_file_insert on storage.objects for insert to authenticated with check(bucket_id='course-evidence' and ssg_private.course_upload_path(name));
create policy course_file_read on storage.objects for select to authenticated using(bucket_id='course-evidence' and (ssg_private.course_upload_path(name) or ssg_private.course_staff()));
create policy course_file_orphan_remove on storage.objects for delete to authenticated using(bucket_id='course-evidence' and ssg_private.course_upload_path(name) and not exists(select from public.course_evidence e where e.object_path=name));

create function ssg_private.course_action(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c uuid; e public.course_enrollments; n text; old_name text; file_path text; ev public.course_evidence; items jsonb; item jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in with Google to continue.'; end if;
 select id into c from public.courses where slug='power-bi-applied-analytics' and status='published' and approved_at<=now();
 if c is null then raise exception 'This course is not available.'; end if;
 if p_action in ('configure','review') then
  if not ssg_private.course_staff() then raise exception 'Administrator verification is required.'; end if;
  if p_action='configure' then
   items:=p_data->'external_courses';
   if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)<>2 then raise exception 'Two external courses are required.'; end if;
   for item in select value from jsonb_array_elements(items) loop
    if coalesce(btrim(item->>'title'),'')='' or length(item->>'title')>180 or item->>'provider' is distinct from 'Infosys Springboard'
     or coalesce((item->>'minutes')::int,0) not between 1 and 10080
     or coalesce(item->>'url','') !~ '^https://infyspringboard\.onwingspan\.com/web/en/login\?ref=%2[Ff]app%2[Ff]toc%2[Ff][A-Za-z0-9_%.-]+%2[Ff]overview$'
     then raise exception 'Check the course title, duration and Infosys destination link.'; end if;
   end loop;
   if items->0->>'slot' is distinct from 'external_1' or items->1->>'slot' is distinct from 'external_2' then raise exception 'Invalid milestones.'; end if;
   update public.course_configuration set external_courses=items,updated_at=now() where course_id=c;
   insert into public.course_audit(actor_id,action,detail) values(auth.uid(),'course.configuration_updated',jsonb_build_object('course_id',c));
   return '{"ok":true}';
  end if;
  select * into ev from public.course_evidence where id=(p_data->>'id')::uuid for update;
  if not found or ev.object_path is distinct from p_data->>'object_path' or ev.status<>'pending_review' then raise exception 'This submission changed. Refresh before reviewing.'; end if;
  if p_data->>'status' not in ('approved','changes_requested') or length(coalesce(p_data->>'feedback',''))>2000 then raise exception 'Invalid review.'; end if;
  if p_data->>'status'='changes_requested' and length(btrim(coalesce(p_data->>'feedback','')))=0 then raise exception 'Explain the requested changes.'; end if;
  update public.course_evidence set status=p_data->>'status',feedback=nullif(btrim(p_data->>'feedback'),''),reviewed_at=now(),reviewed_by=auth.uid() where id=ev.id;
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),ev.enrollment_id,'course.evidence_reviewed',jsonb_build_object('slot',ev.slot,'status',p_data->>'status'));
  return '{"ok":true}';
 end if;
 if not ssg_private.course_identity() then raise exception 'Continue with Google to access this course.'; end if;
 if p_action='enroll' then
  insert into public.course_enrollments(course_id,user_id) values(c,auth.uid()) on conflict(course_id,user_id) do nothing;
  if found then insert into public.course_audit(actor_id,action) values(auth.uid(),'course.enrolled'); end if;
 end if;
 select * into e from public.course_enrollments where course_id=c and user_id=auth.uid() for update;
 if e.id is null or e.status<>'active' then raise exception 'Course access is unavailable. Contact support.'; end if;
 if p_action='enroll' then
  insert into public.course_exam_results(enrollment_id) values(e.id) on conflict do nothing;
  return to_jsonb(e);
 end if;
 if p_action='name' then
  if exists(select from public.course_credentials where enrollment_id=e.id) then raise exception 'Your certificate has been issued. Contact staff for name corrections.'; end if;
  n:=normalize(btrim(p_data->>'name'),NFC);
  if n is null or length(n) not between 2 and 160 or n~'[[:cntrl:]]' or p_data->>'confirmed' is distinct from 'true'
    or n<>normalize(btrim(coalesce(p_data->>'confirm_name','')),NFC) then raise exception 'Enter and confirm your official certificate name.'; end if;
  old_name:=e.certificate_name;
  update public.course_enrollments set certificate_name=n,name_confirmed_at=now(),updated_at=now() where id=e.id;
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),e.id,'course.name_confirmed',jsonb_build_object('previous',old_name,'name',n));
  return '{"ok":true}';
 end if;
 if p_action='submit' then
  if e.name_confirmed_at is null then raise exception 'Confirm your certificate name first.'; end if;
  if p_data->>'slot' not in ('external_1','external_2','practical_1','practical_2','practical_3') then raise exception 'Invalid submission slot.'; end if;
  file_path:=p_data->>'object_path';
  if file_path !~ ('^'||e.id::text||'/[a-f0-9-]{36}\.pdf$') or not exists(select from storage.objects where bucket_id='course-evidence' and name=file_path) then raise exception 'Upload a PDF before submitting.'; end if;
  insert into public.course_evidence(enrollment_id,slot,object_path) values(e.id,p_data->>'slot',file_path)
  on conflict(enrollment_id,slot) do update set object_path=excluded.object_path,status='pending_review',feedback=null,submitted_at=now(),reviewed_at=null,reviewed_by=null
  where course_evidence.status='changes_requested';
  if not found then raise exception 'This submission is already pending or approved.'; end if;
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),e.id,'course.evidence_submitted',jsonb_build_object('slot',p_data->>'slot','object_path',file_path));
  return '{"ok":true}';
 end if;
 raise exception 'Unknown course action.';
end $$;
revoke all on function ssg_private.course_action(text,jsonb) from public,anon;
grant execute on function ssg_private.course_action(text,jsonb) to authenticated;
create function public.ssg_course_action(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select ssg_private.course_action(p_action,p_data)$$;
revoke all on function public.ssg_course_action(text,jsonb) from public,anon;
grant execute on function public.ssg_course_action(text,jsonb) to authenticated;
commit;
