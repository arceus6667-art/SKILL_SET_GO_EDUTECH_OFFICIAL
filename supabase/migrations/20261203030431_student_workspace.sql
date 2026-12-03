begin;

create table public.weekly_modules (
 id uuid primary key default gen_random_uuid(),
 batch_id uuid not null references public.batches(id),
 domain_id uuid not null references public.internship_domains(id),
 week_number smallint not null check (week_number between 1 and 52),
 title text not null,
 required boolean not null default true,
 published_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(batch_id,domain_id,week_number),
 unique(id,batch_id,domain_id)
);
create table public.assignments (
 id uuid primary key default gen_random_uuid(),
 module_id uuid not null,
 batch_id uuid not null,
 domain_id uuid not null,
 title text not null,
 required boolean not null default true,
 due_at timestamptz,
 published_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(module_id,batch_id,domain_id) references public.weekly_modules(id,batch_id,domain_id),
 unique(id,batch_id,domain_id)
);
create table public.schedule_events (
 id uuid primary key default gen_random_uuid(),
 batch_id uuid not null references public.batches(id),
 domain_id uuid not null references public.internship_domains(id),
 assignment_id uuid,
 title text not null,
 week_number smallint check (week_number between 1 and 52),
 starts_at timestamptz not null,
 completed_at timestamptz,
 published_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(assignment_id,batch_id,domain_id) references public.assignments(id,batch_id,domain_id)
);
create table public.submission_summaries (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null references public.enrollments(id),
 assignment_id uuid not null references public.assignments(id),
 status text not null default 'draft' check(status in ('draft','submitted','reviewing','assessed','returned')),
 submitted_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(enrollment_id,assignment_id),
 check (status = 'draft' or submitted_at is not null)
);
create table public.student_notifications (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null references public.enrollments(id),
 assignment_id uuid references public.assignments(id),
 kind text not null check(kind in ('enrollment_approved','assignment_published','deadline_reminder','assessment_feedback','document_issued','announcement')),
 title text not null check(length(title) between 1 and 160),
 body text check(length(body) <= 800),
 read_at timestamptz,
 created_at timestamptz not null default now()
);
create table public.student_preferences (
 user_id uuid primary key references public.profiles(id),
 preferred_enrollment_id uuid references public.enrollments(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index weekly_modules_domain_idx on public.weekly_modules(domain_id);
create index student_assignments_timeline_idx on public.assignments(batch_id,domain_id,due_at);
create index student_assignments_module_idx on public.assignments(module_id,batch_id,domain_id);
create index student_schedule_timeline_idx on public.schedule_events(batch_id,domain_id,starts_at);
create index student_schedule_domain_idx on public.schedule_events(domain_id);
create index student_schedule_assignment_idx on public.schedule_events(assignment_id,batch_id,domain_id);
create index student_submissions_assignment_idx on public.submission_summaries(assignment_id);
create index student_notifications_time_idx on public.student_notifications(enrollment_id,created_at desc);
create index student_notifications_unread_idx on public.student_notifications(enrollment_id) where read_at is null;
create index student_notifications_assignment_idx on public.student_notifications(assignment_id);
create index student_preferences_enrollment_idx on public.student_preferences(preferred_enrollment_id);

do $$
declare table_name text;
begin
 foreach table_name in array array['weekly_modules','assignments','schedule_events','submission_summaries','student_notifications','student_preferences'] loop
  execute format('alter table public.%I enable row level security', table_name);
  execute format('revoke all on public.%I from public, anon, authenticated', table_name);
  execute format('grant select on public.%I to authenticated', table_name);
 end loop;
end $$;

-- Invoker helpers use the existing self-read policies on profiles, roles and enrollments.
grant usage on schema ssg_private to authenticated;
create function ssg_private.student_enrollments()
returns table (id uuid, batch_id uuid, domain_id uuid)
language sql stable security invoker set search_path = '' as $$
 select e.id, e.batch_id, e.domain_id
 from public.enrollments e
 where e.user_id = (select auth.uid()) and e.status in ('active','completed')
 and exists(select from public.profiles p where p.id=e.user_id and p.status='active')
 and exists(select from public.user_roles r where r.user_id=e.user_id and r.role='student')
$$;
revoke all on function ssg_private.student_enrollments() from public, anon;
grant execute on function ssg_private.student_enrollments() to authenticated;

create policy student_own_domain on public.internship_domains for select to authenticated
using (id in (select e.domain_id from ssg_private.student_enrollments() e));
create policy student_own_batch on public.batches for select to authenticated
using (id in (select e.batch_id from ssg_private.student_enrollments() e));

create policy student_published_modules on public.weekly_modules for select to authenticated using (
 published_at <= now() and (batch_id,domain_id) in (select e.batch_id,e.domain_id from ssg_private.student_enrollments() e)
);
create policy student_published_assignments on public.assignments for select to authenticated using (
 published_at <= now()
 and (batch_id,domain_id) in (select e.batch_id,e.domain_id from ssg_private.student_enrollments() e)
 and module_id in (select id from public.weekly_modules)
);
create policy student_published_schedule on public.schedule_events for select to authenticated using (
 published_at <= now() and (batch_id,domain_id) in (select e.batch_id,e.domain_id from ssg_private.student_enrollments() e)
 and (assignment_id is null or assignment_id in (select id from public.assignments))
);
create policy student_submission_ownership on public.submission_summaries for select to authenticated using (
 exists (select from ssg_private.student_enrollments() e join public.assignments a on a.batch_id=e.batch_id and a.domain_id=e.domain_id where e.id=enrollment_id and a.id=assignment_id)
);
create policy student_notification_ownership on public.student_notifications for select to authenticated
using (
 exists (select from ssg_private.student_enrollments() e where e.id=enrollment_id
   and (assignment_id is null or exists(select from public.assignments a where a.id=assignment_id and a.batch_id=e.batch_id and a.domain_id=e.domain_id)))
);
grant update (read_at) on public.student_notifications to authenticated;
create policy student_notification_mark_read on public.student_notifications for update to authenticated
using (enrollment_id in (select e.id from ssg_private.student_enrollments() e) and read_at is null)
with check (enrollment_id in (select e.id from ssg_private.student_enrollments() e) and read_at is not null);
create policy student_preference_ownership on public.student_preferences for select to authenticated
using (user_id = (select auth.uid()) and exists(select from ssg_private.student_enrollments()));
grant insert (user_id,preferred_enrollment_id), update (preferred_enrollment_id) on public.student_preferences to authenticated;
create policy student_preference_insert on public.student_preferences for insert to authenticated
with check (user_id=(select auth.uid()) and preferred_enrollment_id in (select e.id from ssg_private.student_enrollments() e));
create policy student_preference_update on public.student_preferences for update to authenticated
using (user_id=(select auth.uid()) and exists(select from ssg_private.student_enrollments()))
with check (user_id=(select auth.uid()) and preferred_enrollment_id in (select e.id from ssg_private.student_enrollments() e));

-- Extend issued records with an optional file reference. The verification identifier and
-- existing document numbers remain untouched.
alter table public.issued_documents add column student_storage_path text;
create unique index issued_documents_student_path_idx on public.issued_documents(student_storage_path) where student_storage_path is not null;
grant select (id,user_id,enrollment_id,document_type,issued_on,status,student_storage_path) on public.issued_documents to authenticated;
create policy student_own_issued_document on public.issued_documents for select to authenticated using (
 user_id=(select auth.uid()) and enrollment_id in (select e.id from ssg_private.student_enrollments() e)
 and status='valid' and issued_on <= (now() at time zone 'Asia/Kolkata')::date
 and (expires_on is null or expires_on >= (now() at time zone 'Asia/Kolkata')::date)
);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ssg-student-documents','ssg-student-documents',false,10485760,array['application/pdf'])
on conflict (id) do nothing;
create policy ssg_student_issued_file on storage.objects for select to authenticated using (
 bucket_id='ssg-student-documents'
 and exists (
   select from public.issued_documents d
   join ssg_private.student_enrollments() e on e.id=d.enrollment_id
   where d.student_storage_path=storage.objects.name and d.user_id=(select auth.uid()) and d.status='valid'
 )
);
commit;
