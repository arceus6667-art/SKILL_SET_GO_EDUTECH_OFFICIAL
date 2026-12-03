begin;

alter table public.assignments
 add column objectives text,
 add column instructions text,
 add column practical_tasks text,
 add column deliverables text,
 add column submission_requirements text,
 add column max_marks smallint not null default 100 check(max_marks between 1 and 1000),
 add column submission_methods text[] not null default '{}' check(submission_methods <@ array['pdf','zip','source','image','github','drive','demo','report','text']),
 add column max_file_bytes integer not null default 4194304 check(max_file_bytes between 1 and 4194304),
 add column deadline_policy text not null default 'strict' check(deadline_policy in ('strict','flexible')),
 add column extensions_allowed boolean not null default false,
 add column withdrawal_allowed boolean not null default false;

create table public.learning_resources (
 id uuid primary key default gen_random_uuid(),
 domain_id uuid references public.internship_domains(id),
 batch_id uuid references public.batches(id),
 module_id uuid references public.weekly_modules(id),
 title text not null, description text,
 category text not null check(category in ('guide','dataset','book','documentation','tutorial','lesson','starter','external')),
 file_type text not null,
 action text not null default 'open' check(action in ('open','download')),
 external_url text check(external_url ~ '^https://[^[:space:]]+$'),
 storage_path text unique,
 published_at timestamptz,
 created_at timestamptz not null default now(),
 check(num_nonnulls(external_url,storage_path)=1)
);
create table public.assignment_resources (
 assignment_id uuid not null references public.assignments(id),
 resource_id uuid not null references public.learning_resources(id),
 is_guide boolean not null default false,
 created_at timestamptz not null default now(),
 primary key(assignment_id,resource_id)
);
create index assignment_resources_resource_idx on public.assignment_resources(resource_id);
create index learning_resources_scope_idx on public.learning_resources(domain_id,batch_id,module_id);
create table public.submissions (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null references public.enrollments(id),
 assignment_id uuid not null references public.assignments(id),
 attempt integer not null check(attempt > 0),
 status text not null default 'draft' check(status in ('draft','submitted','resubmitted','under_review','reviewed','approved','revision_required','rejected','withdrawn')),
 notes text not null default '' check(length(notes)<=4000),
 written_report text not null default '' check(length(written_report)<=16000),
 links jsonb not null default '{}' check(jsonb_typeof(links)='object'),
 submitted_at timestamptz,
 updated_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 unique(enrollment_id,assignment_id,attempt)
);
create index submissions_assignment_idx on public.submissions(assignment_id);
create unique index submissions_one_draft_idx on public.submissions(enrollment_id,assignment_id) where status='draft';
create table public.submission_files (
 id uuid primary key default gen_random_uuid(),
 submission_id uuid not null references public.submissions(id),
 object_path text not null unique,
 original_name text not null check(length(original_name) between 1 and 130),
 mime_type text not null,
 category text not null check(category in ('pdf','zip','source','image')),
 byte_size integer not null check(byte_size between 1 and 4194304),
 abandoned_at timestamptz,
 created_at timestamptz not null default now()
);
create index submission_files_submission_idx on public.submission_files(submission_id);
create table public.submission_reviews (
 id uuid primary key default gen_random_uuid(),
 submission_id uuid not null references public.submissions(id),
 reviewer_id uuid not null references public.profiles(id),
 status text not null check(status in ('under_review','reviewed','approved','revision_required','rejected')),
 marks numeric(6,2),
 max_marks smallint not null check(max_marks between 1 and 1000),
 feedback text,
 requirements text,
 reviewed_at timestamptz not null default now(),
 check(marks is null or (marks>=0 and marks<=max_marks)),
 check(status<>'revision_required' or nullif(trim(requirements),'') is not null)
);
create index submission_reviews_submission_idx on public.submission_reviews(submission_id,reviewed_at desc);
create index submission_reviews_reviewer_idx on public.submission_reviews(reviewer_id);

do $$
declare n text;
begin
 foreach n in array array['learning_resources','assignment_resources','submissions','submission_files','submission_reviews'] loop
  execute format('alter table public.%I enable row level security',n);
  execute format('revoke all on public.%I from public, anon, authenticated',n);
  execute format('grant select on public.%I to authenticated',n);
 end loop;
end $$;
create policy ssg_resource_scope on public.learning_resources for select to authenticated using (
 published_at <= now() and exists (
  select from ssg_private.student_enrollments() e
  where (learning_resources.domain_id is null or learning_resources.domain_id=e.domain_id) and (learning_resources.batch_id is null or learning_resources.batch_id=e.batch_id)
  and (learning_resources.module_id is null or exists(select from public.weekly_modules m where m.id=learning_resources.module_id and m.domain_id=e.domain_id and m.batch_id=e.batch_id and m.published_at<=now()))
 )
);
create policy ssg_assignment_resource_scope on public.assignment_resources for select to authenticated using (
 assignment_id in(select id from public.assignments) and resource_id in(select id from public.learning_resources)
);
create policy ssg_submission_owner on public.submissions for select to authenticated using (
 exists(select from ssg_private.student_enrollments() e join public.assignments a on a.domain_id=e.domain_id and a.batch_id=e.batch_id
 where e.id=enrollment_id and a.id=assignment_id)
);
create policy ssg_submission_file_owner on public.submission_files for select to authenticated using (submission_id in(select id from public.submissions));
create policy ssg_review_owner on public.submission_reviews for select to authenticated using (submission_id in(select id from public.submissions));

insert into storage.buckets(id,name,public,file_size_limit) values
 ('learning-resources','learning-resources',false,52428800),('assignment-submissions','assignment-submissions',false,4194304)
on conflict(id) do nothing;
create policy ssg_learning_object on storage.objects for select to authenticated using (
 bucket_id='learning-resources' and exists (
  select from public.learning_resources r
  join ssg_private.student_enrollments() e on (r.domain_id is null or r.domain_id=e.domain_id)
                                           and (r.batch_id is null or r.batch_id=e.batch_id)
  where r.storage_path=storage.objects.name and r.published_at<=now()
    and (r.module_id is null or exists(select from public.weekly_modules m
       where m.id=r.module_id and m.domain_id=e.domain_id and m.batch_id=e.batch_id and m.published_at<=now()))
 )
);
create policy ssg_submission_object on storage.objects for select to authenticated using (
 bucket_id='assignment-submissions' and exists(select from public.submission_files f join public.submissions s on s.id=f.submission_id join ssg_private.student_enrollments() e on e.id=s.enrollment_id where f.object_path=storage.objects.name)
);
create policy ssg_submission_object_insert on storage.objects for insert to authenticated with check (
 bucket_id='assignment-submissions' and exists(select from public.submission_files f join public.submissions s on s.id=f.submission_id join ssg_private.student_enrollments() e on e.id=s.enrollment_id
 where f.object_path=storage.objects.name and f.abandoned_at is null and s.status='draft')
);
create policy ssg_submission_object_remove on storage.objects for delete to authenticated using (
 bucket_id='assignment-submissions' and exists(select from public.submission_files f join public.submissions s on s.id=f.submission_id join ssg_private.student_enrollments() e on e.id=s.enrollment_id
 where f.object_path=storage.objects.name and f.abandoned_at is not null)
);

-- This is the only student write entry point. It verifies ownership, role, publication, locking,
-- attempt state and deadlines independently of the web application.
create function ssg_private.assignment_student(p_enrollment uuid,p_assignment uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.enrollments; a public.assignments; s public.submissions; f public.submission_files;
 result_id uuid; file_id uuid; file_size integer; kind text; filename text; mime text;
 item text; val text; note text; report text; urls jsonb;
begin
 select v.* into e from public.enrollments v join public.profiles p on p.id=v.user_id join auth.users u on u.id=p.id
 where v.id=p_enrollment and v.user_id=(select auth.uid()) and v.status in ('active','completed') and p.status='active'
 and u.email_confirmed_at is not null and exists(select from public.user_roles r where r.user_id=v.user_id and r.role='student')
 for update of v;
 if not found then return '{"status":"unavailable"}'; end if;
 select v.* into a from public.assignments v join public.weekly_modules m on m.id=v.module_id
 where v.id=p_assignment and v.batch_id=e.batch_id and v.domain_id=e.domain_id and v.published_at<=now() and m.published_at<=now()
 for share of v;
 if not found then return '{"status":"unavailable"}'; end if;
 select * into s from public.submissions where enrollment_id=e.id and assignment_id=a.id order by attempt desc limit 1 for update;

 if p_action in ('abandon','cleanup') then
   if s.status='draft' then
     update public.submission_files f0 set abandoned_at=clock_timestamp() where f0.submission_id=s.id and f0.abandoned_at is null
       and ((p_action='abandon' and f0.id::text=p_data->>'file') or (p_action='cleanup' and f0.created_at < clock_timestamp()-interval '24 hours'
           and not exists(select from storage.objects o where o.bucket_id='assignment-submissions' and o.name=f0.object_path)));
   end if;
   return jsonb_build_object('status','ok','paths',coalesce((
     select jsonb_agg(f0.object_path) from public.submission_files f0 join public.submissions old on old.id=f0.submission_id
     where old.enrollment_id=e.id and old.assignment_id=a.id and f0.abandoned_at is not null
     and exists(select from storage.objects o where o.bucket_id='assignment-submissions' and o.name=f0.object_path)
   ),'[]'::jsonb));
 end if;

 if p_action='withdraw' then
   if not a.withdrawal_allowed or s.status is null or s.status not in ('submitted','resubmitted') then return '{"status":"locked"}'; end if;
   update public.submissions set status='withdrawn',updated_at=clock_timestamp() where id=s.id;
   update public.submission_summaries set status='draft',submitted_at=null,updated_at=clock_timestamp() where enrollment_id=e.id and assignment_id=a.id;
   return '{"status":"ok"}';
 end if;

 if p_action not in ('draft','reserve','submit') then return '{"status":"invalid"}'; end if;
 if cardinality(a.submission_methods)=0 then return '{"status":"disabled"}'; end if;
 if a.deadline_policy='strict' and a.due_at < clock_timestamp() then return '{"status":"late"}'; end if;
 if s.status is not null and s.status not in ('draft','revision_required','withdrawn') then return '{"status":"locked"}'; end if;
 if p_action='submit' and (s.status is distinct from 'draft' or s.id::text is distinct from p_data->>'attempt') then return '{"status":"locked"}'; end if;
 if s.status is distinct from 'draft' then
   insert into public.submissions(enrollment_id,assignment_id,attempt) values(e.id,a.id,coalesce(s.attempt,0)+1) returning * into s;
 end if;

 if p_action='reserve' then
   kind=p_data->>'kind'; mime=p_data->>'mime'; filename=p_data->>'name';
   if coalesce(length(filename),0) not between 1 and 130 or filename ~ '[[:cntrl:]/]' or position(chr(92) in filename)>0
     or not coalesce(kind=any(a.submission_methods),false) or kind not in ('pdf','zip','source','image')
     or not coalesce((p_data->>'size') ~ '^[1-9][0-9]{0,6}$',false) then return '{"status":"invalid"}'; end if;
   file_size=(p_data->>'size')::integer;
   if file_size>a.max_file_bytes or not (case kind
     when 'pdf' then mime='application/pdf' and filename ~* '[.]pdf$'
     when 'zip' then mime='application/zip' and filename ~* '[.]zip$'
     when 'image' then (mime='image/png' and filename ~* '[.]png$') or (mime='image/jpeg' and filename ~* '[.]jpe?g$') or (mime='image/webp' and filename ~* '[.]webp$')
     when 'source' then mime='text/plain' and filename ~* '[.](txt|py|js|jsx|ts|tsx|html|css|java|c|cpp|h|hpp|cs|go|rs|sql|json|md|ipynb|csv|yaml|yml|xml|sh|r)$'
     else false end) then return '{"status":"invalid_file"}'; end if;
   if p_data ? 'file' then
     select * into f from public.submission_files where id::text=p_data->>'file' and submission_id=s.id and abandoned_at is null;
     if not found or (f.original_name,f.byte_size,f.mime_type) is distinct from (filename,file_size,mime) then return '{"status":"invalid_file"}'; end if;
     return jsonb_build_object('status','ok','file',f.id,'path',f.object_path,'attempt',s.id);
   end if;
   if (select count(*) from public.submission_files f0 where f0.submission_id=s.id and f0.abandoned_at is null)>=8 then return '{"status":"file_limit"}'; end if;
   file_id=gen_random_uuid();
   insert into public.submission_files(id,submission_id,object_path,original_name,mime_type,category,byte_size)
   values(file_id,s.id,e.id||'/'||a.id||'/'||s.id||'/'||file_id,filename,mime,kind,file_size) returning * into f;
   return jsonb_build_object('status','ok','file',f.id,'path',f.object_path,'attempt',s.id);
 end if;

 note=coalesce(p_data->>'notes',''); report=coalesce(p_data->>'report',''); urls=coalesce(p_data->'links','{}');
 if length(note)>4000 or length(report)>16000 or jsonb_typeof(urls)<>'object' then return '{"status":"invalid"}'; end if;
 if length(trim(report))>0 and not (a.submission_methods && array['report','text']) then return '{"status":"invalid"}'; end if;
 for item,val in select key,value from jsonb_each_text(urls) loop
   if not (item=any(a.submission_methods)) or length(val)>700 or val !~ '^https://[^/[:space:]@]+(/[^[:space:]]*)?$'
      or (item='github' and val !~* '^https://github[.]com/[^/?#]+/[^/?#]+')
      or (item='drive' and val !~* '^https://(drive|docs)[.]google[.]com/')
      or item not in ('github','drive','demo') then return '{"status":"invalid_url"}'; end if;
 end loop;
 if p_action='draft' then
   update public.submissions set notes=note,written_report=report,links=urls,updated_at=clock_timestamp() where id=s.id;
   return jsonb_build_object('status','ok','attempt',s.id);
 end if;
 if exists(select from public.submission_files f0 where f0.submission_id=s.id and f0.abandoned_at is null
   and (not(f0.category=any(a.submission_methods)) or f0.byte_size>a.max_file_bytes or not exists(select from storage.objects o
    where o.bucket_id='assignment-submissions' and o.name=f0.object_path and o.metadata->>'size'=f0.byte_size::text and o.metadata->>'mimetype'=f0.mime_type))) then
   return '{"status":"incomplete_upload"}';
 end if;
 if length(trim(report))=0 and urls='{}'::jsonb and not exists(select from public.submission_files where submission_id=s.id and abandoned_at is null) then return '{"status":"empty"}'; end if;
 update public.submissions set notes=note,written_report=report,links=urls,updated_at=clock_timestamp(),submitted_at=clock_timestamp(),status=case when s.attempt>1 then 'resubmitted' else 'submitted' end
 where id=s.id returning id into result_id;
 insert into public.submission_summaries(enrollment_id,assignment_id,status,submitted_at)
 values(e.id,a.id,'submitted',clock_timestamp()) on conflict(enrollment_id,assignment_id) do update
 set status='submitted',submitted_at=excluded.submitted_at,updated_at=clock_timestamp();
 insert into public.student_notifications(enrollment_id,assignment_id,kind,title,body)
 values(e.id,a.id,'announcement','Assignment submitted',a.title);
 return jsonb_build_object('status','ok','attempt',result_id);
end $$;
revoke all on function ssg_private.assignment_student(uuid,uuid,text,jsonb) from public,anon;
grant execute on function ssg_private.assignment_student(uuid,uuid,text,jsonb) to authenticated;
create function public.ssg_assignment_student(p_enrollment uuid,p_assignment uuid,p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select ssg_private.assignment_student(p_enrollment,p_assignment,p_action,p_data)
$$;
revoke all on function public.ssg_assignment_student(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.ssg_assignment_student(uuid,uuid,text,jsonb) to authenticated;

-- Staff workflow has no browser grants. It validates an assigned staff identity and locks
-- the same enrollment and attempt as the student workflow before adding a historical review.
create function ssg_private.record_assignment_review(p_submission uuid,p_reviewer uuid,p_status text,p_marks numeric,p_feedback text,p_requirements text)
returns uuid language plpgsql security definer set search_path='' as $$
declare s public.submissions; maximum smallint; rid uuid; enrollment uuid;
begin
 if not exists(select from public.profiles p join public.user_roles r on r.user_id=p.id where p.id=p_reviewer and p.status='active' and r.role in ('administrator','reviewer')) then raise exception 'Staff role required'; end if;
 select enrollment_id into enrollment from public.submissions where id=p_submission;
 perform 1 from public.enrollments where id=enrollment for update;
 select * into s from public.submissions where id=p_submission for update;
 if not found or not (
   (s.status in ('submitted','resubmitted') and p_status='under_review') or
   (s.status='under_review' and p_status in ('reviewed','revision_required','rejected')) or
   (s.status='reviewed' and p_status='approved')
 ) then raise exception 'Invalid submission transition'; end if;
 if exists(select from public.submissions newer where newer.enrollment_id=s.enrollment_id and newer.assignment_id=s.assignment_id and newer.attempt>s.attempt) then raise exception 'Superseded attempt'; end if;
 select max_marks into maximum from public.assignments where id=s.assignment_id;
 if p_status='approved' and p_marks is null then
   select marks into p_marks from public.submission_reviews where submission_id=s.id and status='reviewed' order by reviewed_at desc limit 1;
 end if;
 insert into public.submission_reviews(submission_id,reviewer_id,status,marks,max_marks,feedback,requirements)
 values(s.id,p_reviewer,p_status,p_marks,maximum,p_feedback,p_requirements) returning id into rid;
 update public.submissions set status=p_status,updated_at=clock_timestamp() where id=s.id;
 update public.submission_summaries set status=case p_status when 'under_review' then 'reviewing' when 'revision_required' then 'returned' when 'rejected' then 'returned' else 'assessed' end,updated_at=clock_timestamp()
 where enrollment_id=s.enrollment_id and assignment_id=s.assignment_id;
 if p_status<>'under_review' then
   insert into public.student_notifications(enrollment_id,assignment_id,kind,title) values(s.enrollment_id,s.assignment_id,'assessment_feedback','Assessment updated');
 end if;
 return rid;
end $$;
revoke all on function ssg_private.record_assignment_review(uuid,uuid,text,numeric,text,text) from public,anon,authenticated;
commit;
