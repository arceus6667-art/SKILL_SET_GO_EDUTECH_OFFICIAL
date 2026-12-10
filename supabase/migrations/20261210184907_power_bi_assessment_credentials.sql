begin;
-- This migration is a release artifact. Apply to a test database before production.
create table public.course_exam_schedules (
 id uuid primary key default gen_random_uuid(), course_id uuid not null references public.courses(id),
 title text not null, opens_at timestamptz not null, last_start_at timestamptz not null,
 published boolean not null default false, created_by uuid not null references auth.users(id), updated_at timestamptz not null default now(),check(last_start_at>=opens_at)
);
create index exam_schedule_course_idx on public.course_exam_schedules(course_id);
create index exam_schedule_author_idx on public.course_exam_schedules(created_by);
alter table public.course_exam_schedules enable row level security;
revoke all on public.course_exam_schedules from public,anon,authenticated;
grant select on public.course_exam_schedules to authenticated;
create policy exam_schedule_read on public.course_exam_schedules for select to authenticated using(ssg_private.course_staff() or (published and exists(select from public.course_enrollments e where e.course_id=course_exam_schedules.course_id and ssg_private.course_owner(e.id))));
create table ssg_private.exam_questions (
 id uuid primary key default gen_random_uuid(), code text unique not null,
 topic text not null check(topic in ('power_query','modeling','dax','visual_design','interpretation')),
 prompt text not null check(length(prompt) between 10 and 2000), choices jsonb not null check(jsonb_typeof(choices)='array' and jsonb_array_length(choices)=4),
 correct_answer integer not null check(correct_answer between 0 and 3), active boolean not null default true, updated_at timestamptz not null default now()
);
create table ssg_private.exam_attempts (
 id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references public.course_enrollments(id), schedule_id uuid not null references public.course_exam_schedules(id),
 attempt_no integer not null, started_at timestamptz not null default clock_timestamp(), deadline timestamptz not null,
 status text not null default 'in_progress' check(status in ('in_progress','under_review','finalized')),
 submitted_at timestamptz, timed_out boolean not null default false, correct_answers integer, mcq_marks integer,
 observation text not null default '' check(length(observation)<=4000), observation_revision integer not null default 0,
 operation_path text, operation_file_name text, operation_verified boolean not null default false, operation_incomplete boolean not null default true,
 rubric jsonb, operation_marks integer, total_marks integer, feedback text, graded_by uuid references auth.users(id), graded_at timestamptz,
 unique(enrollment_id,attempt_no),check(deadline=started_at+interval '120 minutes')
);
create unique index exam_one_running_attempt on ssg_private.exam_attempts(enrollment_id) where status='in_progress';
create index exam_attempt_schedule_idx on ssg_private.exam_attempts(schedule_id);
create index exam_attempt_grader_idx on ssg_private.exam_attempts(graded_by);
create index exam_attempt_deadline_idx on ssg_private.exam_attempts(deadline) where status='in_progress';
create table ssg_private.exam_attempt_questions (
 attempt_id uuid not null references ssg_private.exam_attempts(id), position integer not null check(position between 1 and 30),
 source_id uuid not null references ssg_private.exam_questions(id), prompt text not null, choices jsonb not null, correct_answer integer not null,
 primary key(attempt_id,position)
);
create index exam_question_source_idx on ssg_private.exam_attempt_questions(source_id);
create table ssg_private.exam_answers (
 attempt_id uuid not null, position integer not null, answer integer check(answer between 0 and 3), revision integer not null default 1, saved_at timestamptz not null default clock_timestamp(),
 primary key(attempt_id,position), foreign key(attempt_id,position) references ssg_private.exam_attempt_questions(attempt_id,position)
);
create table ssg_private.exam_uploads (
 id uuid primary key default gen_random_uuid(),attempt_id uuid not null references ssg_private.exam_attempts(id),
 object_path text not null unique,file_name text not null,byte_size bigint not null check(byte_size between 5 and 52428800),
 created_at timestamptz not null default clock_timestamp(), verified_at timestamptz
);
create index exam_upload_attempt_idx on ssg_private.exam_uploads(attempt_id);
create table ssg_private.exam_retake_grants (
 id uuid primary key default gen_random_uuid(),enrollment_id uuid not null references public.course_enrollments(id),reason text not null check(length(btrim(reason))>=10),
 granted_by uuid not null references auth.users(id),created_at timestamptz not null default now(), used_at timestamptz
);
create index exam_retake_enrollment_idx on ssg_private.exam_retake_grants(enrollment_id);
create index exam_retake_author_idx on ssg_private.exam_retake_grants(granted_by);
do $$declare t text;begin foreach t in array array['exam_questions','exam_attempts','exam_attempt_questions','exam_answers','exam_uploads','exam_retake_grants'] loop execute format('alter table ssg_private.%I enable row level security',t);execute format('revoke all on ssg_private.%I from public,anon,authenticated',t);end loop;end $$;
-- Replace this course's previous 23/30 constraint with the requested 70/100 assessment.
do $$declare c record;begin for c in select conname from pg_constraint where conrelid='public.course_exam_results'::regclass and contype='c' loop execute format('alter table public.course_exam_results drop constraint %I',c.conname);end loop;end $$;
alter table public.course_exam_results add column attempt_id uuid references ssg_private.exam_attempts(id), add column mcq_marks integer, add column operation_marks integer;
alter table public.course_exam_results add check(status in ('not_available','in_progress','under_review','passed','failed')),add check(score between 0 and 100),add check(mcq_marks between 0 and 60),add check(operation_marks between 0 and 40),add check(status<>'passed' or (score>=70 and dashboard_approved and passed_at is not null and attempt_id is not null));
create index exam_result_attempt_idx on public.course_exam_results(attempt_id);
alter table public.course_credentials add column verification_token uuid not null default gen_random_uuid() unique,
 add column status text not null default 'valid' check(status in ('valid','revoked')),
 add column revocation_reason text,add column revoked_at timestamptz;

create function ssg_private.exam_ready(p_enrollment uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.course_enrollments e where e.id=p_enrollment and e.status='active' and e.name_confirmed_at is not null and length(btrim(e.certificate_name))>=2)
 and (select count(*) from public.course_evidence where enrollment_id=p_enrollment and status='approved' and slot in ('external_1','external_2','practical_1','practical_2','practical_3'))=5
 and exists(select from public.course_datasets d join public.course_enrollments e on e.course_id=d.course_id where e.id=p_enrollment and d.approved_at is not null)
$$;
create function ssg_private.exam_owner(p_attempt uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select from ssg_private.exam_attempts a where a.id=p_attempt and ssg_private.course_owner(a.enrollment_id))$$;
create function ssg_private.exam_attach(p_attempt uuid) returns void language plpgsql security definer set search_path='' as $$
declare a ssg_private.exam_attempts;t ssg_private.exam_uploads;
begin
 select * into a from ssg_private.exam_attempts where id=p_attempt for update;
 if not found or a.status='finalized' then return;end if;
 select t0.* into t from ssg_private.exam_uploads t0 join storage.objects o on o.bucket_id='course-exam-operations' and o.name=t0.object_path
 where t0.attempt_id=a.id and o.created_at<=least(a.deadline,coalesce(a.submitted_at,clock_timestamp())) and (o.metadata->>'size')::bigint=t0.byte_size and o.metadata->>'mimetype'='application/octet-stream' order by (t0.verified_at is not null) desc,o.created_at desc limit 1;
 if found then update ssg_private.exam_attempts set operation_path=t.object_path,operation_file_name=t.file_name,operation_verified=t.verified_at is not null,operation_incomplete=length(btrim(observation))<10 where id=a.id;end if;
end $$;
create function ssg_private.exam_finalize(p_attempt uuid,p_timeout boolean default false) returns void language plpgsql security definer set search_path='' as $$
declare a ssg_private.exam_attempts;n integer;
begin
 select * into a from ssg_private.exam_attempts where id=p_attempt for update;
 if not found or a.status<>'in_progress' then return;end if;
 if p_timeout and clock_timestamp()<a.deadline then return;end if;
 select count(*) into n from ssg_private.exam_attempt_questions q join ssg_private.exam_answers r using(attempt_id,position) where q.attempt_id=a.id and q.correct_answer=r.answer;
 update ssg_private.exam_attempts set status='under_review',submitted_at=least(clock_timestamp(),deadline),timed_out=clock_timestamp()>=deadline,correct_answers=n,mcq_marks=n*2 where id=a.id;
 perform ssg_private.exam_attach(a.id);
 update public.course_exam_results set status='under_review',attempt_id=a.id,score=null,mcq_marks=null,operation_marks=null,dashboard_approved=false,passed_at=null,updated_at=now() where enrollment_id=a.enrollment_id;
 insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),a.enrollment_id,'course.exam_submitted',jsonb_build_object('attempt_id',a.id,'timeout',clock_timestamp()>=a.deadline));
end $$;
create function ssg_private.exam_expire() returns integer language plpgsql security definer set search_path='' as $$
declare a record;n integer:=0;begin for a in select id from ssg_private.exam_attempts where status='in_progress' and deadline<=clock_timestamp() order by deadline limit 200 for update skip locked loop perform ssg_private.exam_finalize(a.id,true);n:=n+1;end loop;return n;end $$;
-- Invoked by the DB cron role only. Client actions also finalize expired attempts lazily.
revoke all on function ssg_private.exam_ready(uuid),ssg_private.exam_owner(uuid),ssg_private.exam_attach(uuid),ssg_private.exam_finalize(uuid,boolean),ssg_private.exam_expire() from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('course-exam-operations','course-exam-operations',false,52428800,array['application/octet-stream']);
create function ssg_private.exam_file_access(p_path text,p_write boolean) returns boolean language sql stable security definer set search_path='' as $$
 select (not p_write and ssg_private.course_staff()) or exists(select from ssg_private.exam_uploads t join ssg_private.exam_attempts a on a.id=t.attempt_id where t.object_path=p_path and ssg_private.exam_owner(a.id) and (not p_write or (a.status='in_progress' and clock_timestamp()<a.deadline and t.verified_at is null)))
$$;
revoke all on function ssg_private.exam_file_access(text,boolean) from public,anon;
grant execute on function ssg_private.exam_file_access(text,boolean) to authenticated;
create policy exam_operation_upload on storage.objects for insert to authenticated with check(bucket_id='course-exam-operations' and ssg_private.exam_file_access(name,true));
create policy exam_operation_read on storage.objects for select to authenticated using(bucket_id='course-exam-operations' and ssg_private.exam_file_access(name,false));

create function ssg_private.exam_student(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.course_enrollments;a ssg_private.exam_attempts;s public.course_exam_schedules;g ssg_private.exam_retake_grants;t ssg_private.exam_uploads;r ssg_private.exam_answers;pos integer;answer_value integer;questions jsonb;answers jsonb;result jsonb;start_time timestamptz;
begin
 if auth.uid() is null or not ssg_private.course_identity() then raise exception 'Continue with Google to access the assessment.';end if;
 select * into e from public.course_enrollments where user_id=auth.uid() and course_id=(select id from public.courses where slug='power-bi-applied-analytics') for update;
 if not found or not ssg_private.course_owner(e.id) then raise exception 'Course enrollment not found.';end if;
 select * into a from ssg_private.exam_attempts where enrollment_id=e.id order by attempt_no desc limit 1 for update;
 if a.status='in_progress' and clock_timestamp()>=a.deadline then perform ssg_private.exam_finalize(a.id,true);select * into a from ssg_private.exam_attempts where id=a.id;end if;
 if p_action='start' and (a.id is null or a.status<>'in_progress') then
  if not ssg_private.exam_ready(e.id) then raise exception 'Complete all five approved coursework submissions and wait for the approved dataset.';end if;
  if a.id is not null then select * into g from ssg_private.exam_retake_grants where enrollment_id=e.id and used_at is null order by created_at limit 1 for update;if not found then raise exception 'Staff must authorize a retake.';end if;end if;
  select * into s from public.course_exam_schedules where course_id=e.course_id and published and opens_at<=clock_timestamp() and last_start_at>=clock_timestamp() order by opens_at desc limit 1;
  if not found then raise exception 'No assessment is currently open for a new start.';end if;
  if coalesce(a.attempt_no,0)>=5 then raise exception 'The five-attempt course limit has been reached. Contact staff.';end if;
  start_time:=clock_timestamp();
  insert into ssg_private.exam_attempts(enrollment_id,schedule_id,attempt_no,started_at,deadline) values(e.id,s.id,coalesce(a.attempt_no,0)+1,start_time,start_time+interval '120 minutes') returning * into a;
  insert into ssg_private.exam_attempt_questions(attempt_id,position,source_id,prompt,choices,correct_answer)
  select a.id,row_number() over(order by random()),id,prompt,choices,correct_answer from(select q.*,row_number() over(partition by topic order by random()) topic_rank from ssg_private.exam_questions q where active) bank where topic_rank<=case topic when 'power_query' then 6 when 'modeling' then 6 when 'dax' then 8 when 'visual_design' then 6 else 4 end;
  if (select count(*) from ssg_private.exam_attempt_questions where attempt_id=a.id)<>30 then raise exception 'Staff must publish a complete question bank.';end if;
  if g.id is not null then update ssg_private.exam_retake_grants set used_at=now() where id=g.id;end if;
  update public.course_exam_results set status='in_progress',attempt_id=a.id,score=null,mcq_marks=null,operation_marks=null,passed_at=null,dashboard_approved=false,updated_at=now() where enrollment_id=e.id;
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),e.id,'course.exam_started',jsonb_build_object('attempt_id',a.id,'deadline',a.deadline));
 end if;
 if p_action in ('answer','observation','submit','prepare_upload','upload_status') then
  if a.id is null or a.id is distinct from (p_data->>'attempt_id')::uuid then raise exception 'Resume the current assessment before saving.';end if;
  if p_action<>'upload_status' and a.status<>'in_progress' then return jsonb_build_object('closed',true,'status',a.status,'server_now',clock_timestamp());end if;
 end if;
 if p_action='answer' then
  pos:=(p_data->>'position')::integer;answer_value:=(p_data->>'answer')::integer;
  if pos is null or pos not between 1 and 30 or answer_value is null or answer_value not between 0 and 3 then raise exception 'Invalid answer.';end if;
  select * into r from ssg_private.exam_answers where attempt_id=a.id and position=pos;
  if coalesce(r.revision,0) is distinct from (p_data->>'revision')::integer then return jsonb_build_object('conflict',true,'answer',r.answer,'revision',coalesce(r.revision,0));end if;
  insert into ssg_private.exam_answers(attempt_id,position,answer) values(a.id,pos,answer_value) on conflict(attempt_id,position) do update set answer=excluded.answer,revision=exam_answers.revision+1,saved_at=clock_timestamp() returning * into r;
  return jsonb_build_object('ok',true,'answer',r.answer,'revision',r.revision,'saved_at',r.saved_at,'server_now',clock_timestamp());
 end if;
 if p_action='observation' then
  if length(coalesce(p_data->>'observation',''))>4000 then raise exception 'Observation is limited to 4,000 characters.';end if;
  if a.observation_revision is distinct from (p_data->>'revision')::integer then return jsonb_build_object('conflict',true,'observation',a.observation,'revision',a.observation_revision);end if;
  update ssg_private.exam_attempts set observation=coalesce(p_data->>'observation',''),observation_revision=observation_revision+1 where id=a.id returning * into a;
  return jsonb_build_object('ok',true,'revision',a.observation_revision,'server_now',clock_timestamp());
 end if;
 if p_action='submit' then perform ssg_private.exam_finalize(a.id);select * into a from ssg_private.exam_attempts where id=a.id;end if;
 if p_action='prepare_upload' then
  if coalesce(p_data->>'file_name','') !~* '^[^/\\[:cntrl:]]{1,175}\.pbix$' or coalesce((p_data->>'byte_size')::bigint,0) not between 5 and 52428800 then raise exception 'Upload a .pbix file up to 50 MB.';end if;
  if (select count(*) from ssg_private.exam_uploads where attempt_id=a.id)>=10 then raise exception 'Upload limit reached. Contact staff.';end if;
  insert into ssg_private.exam_uploads(attempt_id,object_path,file_name,byte_size) values(a.id,a.id::text||'/'||gen_random_uuid()::text||'.pbix',p_data->>'file_name',(p_data->>'byte_size')::bigint) returning * into t;
  return jsonb_build_object('id',t.id,'object_path',t.object_path,'mime_type','application/octet-stream');
 end if;
 if p_action='upload_status' then select * into t from ssg_private.exam_uploads where id=(p_data->>'id')::uuid and attempt_id=a.id;if not found then raise exception 'Upload not found.';end if;return jsonb_build_object('id',t.id,'object_path',t.object_path,'byte_size',t.byte_size,'mime_type','application/octet-stream');end if;
 if p_action not in ('state','start','submit') then raise exception 'Unknown assessment action.';end if;
 if a.id is not null then
  perform ssg_private.exam_attach(a.id);select * into a from ssg_private.exam_attempts where id=a.id;
  select jsonb_agg(jsonb_build_object('position',position,'prompt',prompt,'choices',choices) order by position) into questions from ssg_private.exam_attempt_questions where attempt_id=a.id;
  select coalesce(jsonb_agg(jsonb_build_object('position',position,'answer',answer,'revision',revision)),'[]') into answers from ssg_private.exam_answers where attempt_id=a.id;
 end if;
 result:=jsonb_build_object('server_now',clock_timestamp(),'ready',ssg_private.exam_ready(e.id),'enrollment_id',e.id,'retake_authorized',exists(select from ssg_private.exam_retake_grants where enrollment_id=e.id and used_at is null),'schedules',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'opens_at',opens_at,'last_start_at',last_start_at) order by opens_at) from public.course_exam_schedules where course_id=e.course_id and published and last_start_at>=clock_timestamp()),'[]'));
 if a.id is not null then result:=result||jsonb_build_object('attempt',jsonb_build_object('id',a.id,'attempt_no',a.attempt_no,'started_at',a.started_at,'deadline',a.deadline,'status',a.status,'submitted_at',a.submitted_at,'timed_out',a.timed_out,'observation',a.observation,'observation_revision',a.observation_revision,'operation_uploaded',a.operation_path is not null,'operation_verified',a.operation_verified,'operation_incomplete',a.operation_incomplete,'operation_file_name',a.operation_file_name,'answers',answers,'questions',questions));
  if a.status='finalized' then result:=result||jsonb_build_object('result',jsonb_build_object('mcq_marks',a.mcq_marks,'operation_marks',a.operation_marks,'total_marks',a.total_marks,'rubric',a.rubric,'feedback',a.feedback,'passed',a.total_marks>=70 and not a.operation_incomplete,'graded_at',a.graded_at));end if;
 end if;return result;
end $$;
revoke all on function ssg_private.exam_student(text,jsonb) from public,anon;
grant execute on function ssg_private.exam_student(text,jsonb) to authenticated;
create function public.ssg_exam(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select ssg_private.exam_student(p_action,p_data)$$;
revoke all on function public.ssg_exam(text,jsonb) from public,anon;
grant execute on function public.ssg_exam(text,jsonb) to authenticated;

create function ssg_private.exam_verify_upload(p_ticket uuid,p_secret text) returns jsonb language plpgsql security definer set search_path='' as $$
declare t ssg_private.exam_uploads;a ssg_private.exam_attempts;o storage.objects;
begin
 if auth.uid() is null or not exists(select from ssg_private.gateway_credentials where digest=pg_catalog.sha256(pg_catalog.convert_to(p_secret,'UTF8'))) then raise exception 'Server verification required.';end if;
 select * into t from ssg_private.exam_uploads where id=p_ticket;
 if not found then raise exception 'Upload not found.';end if;
 select * into a from ssg_private.exam_attempts where id=t.attempt_id for update;
 if not (ssg_private.exam_owner(a.id) or ssg_private.course_staff()) then raise exception 'Upload not found.';end if;
 select * into o from storage.objects where bucket_id='course-exam-operations' and name=t.object_path;
 if not found or o.created_at>least(a.deadline,coalesce(a.submitted_at,clock_timestamp())) or (o.metadata->>'size')::bigint is distinct from t.byte_size or o.metadata->>'mimetype' is distinct from 'application/octet-stream' then raise exception 'This upload did not complete within the assessment session.';end if;
 if a.status='finalized' and a.operation_path is distinct from t.object_path then raise exception 'The assessment is already graded.';end if;
 update ssg_private.exam_uploads set verified_at=now() where id=t.id;
 perform ssg_private.exam_attach(a.id);
 return '{"ok":true}';
end $$;
revoke all on function ssg_private.exam_verify_upload(uuid,text) from public,anon;
grant execute on function ssg_private.exam_verify_upload(uuid,text) to authenticated;
create function public.ssg_exam_verify_upload(p_ticket uuid,p_secret text) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.exam_verify_upload(p_ticket,p_secret)$$;
revoke all on function public.ssg_exam_verify_upload(uuid,text) from public,anon;
grant execute on function public.ssg_exam_verify_upload(uuid,text) to authenticated;

create function ssg_private.course_complete(p_enrollment uuid) returns boolean language sql stable security definer set search_path='' as $$
 select ssg_private.exam_ready(p_enrollment) and exists(select from public.course_exam_results r join ssg_private.exam_attempts a on a.id=r.attempt_id where r.enrollment_id=p_enrollment and r.status='passed' and r.score>=70 and r.dashboard_approved and a.status='finalized' and a.total_marks=r.score and a.operation_verified and not a.operation_incomplete and a.graded_at is not null)
$$;
create function ssg_private.issue_course_credential(p_enrollment uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.course_enrollments;c public.course_credentials;
begin
 select * into e from public.course_enrollments where id=p_enrollment for update;
 if not found or not ssg_private.course_complete(e.id) then raise exception 'Every completion requirement must be satisfied before issuance.';end if;
 insert into public.course_credentials(enrollment_id,certificate_name,document_number) values(e.id,e.certificate_name,'SSG-PBI-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,20))) on conflict(enrollment_id) do nothing returning * into c;
 if found then insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),e.id,'course.credential_issued',jsonb_build_object('document_number',c.document_number));else select * into c from public.course_credentials where enrollment_id=e.id;end if;
 return to_jsonb(c)||jsonb_build_object('issuer','Skill Set Go Edutech','programme','Power BI Applied Analytics','estimated_hours',28);
end $$;
create function ssg_private.course_credential(p_issue boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.course_enrollments;c public.course_credentials;
begin
 select * into e from public.course_enrollments where user_id=auth.uid() and course_id=(select id from public.courses where slug='power-bi-applied-analytics');
 if auth.uid() is null or not coalesce(ssg_private.course_owner(e.id),false) then raise exception 'Course access is required.';end if;
 if p_issue then return ssg_private.issue_course_credential(e.id);end if;
 select * into c from public.course_credentials where enrollment_id=e.id;
 if not found then return null;end if;
 return to_jsonb(c)||jsonb_build_object('issuer','Skill Set Go Edutech','programme','Power BI Applied Analytics','estimated_hours',28,'status',case when c.status='valid' and ssg_private.course_complete(e.id) then 'valid' else 'revoked' end);
end $$;
revoke all on function ssg_private.course_complete(uuid),ssg_private.issue_course_credential(uuid),ssg_private.course_credential(boolean) from public,anon,authenticated;
grant execute on function ssg_private.course_credential(boolean) to authenticated;
create function public.ssg_course_credential(p_issue boolean default false) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.course_credential(p_issue)$$;
revoke all on function public.ssg_course_credential(boolean) from public,anon;
grant execute on function public.ssg_course_credential(boolean) to authenticated;

create function ssg_private.exam_staff(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a ssg_private.exam_attempts;s public.course_exam_schedules;v jsonb;m integer;metric integer;visuals integer;interpretation integer;op integer;total integer;incomplete boolean;reason text;eid uuid;c uuid;
begin
 if auth.uid() is null or not coalesce(ssg_private.course_staff(),false) then raise exception 'Verified staff access is required.';end if;
 select id into c from public.courses where slug='power-bi-applied-analytics';
 if p_action='read' then
  perform ssg_private.exam_expire();
  return jsonb_build_object('schedules',coalesce((select jsonb_agg(to_jsonb(x) order by opens_at desc) from public.course_exam_schedules x where course_id=c),'[]'),
   'attempts',coalesce((select jsonb_agg(to_jsonb(x) order by started_at desc) from(select a0.*,e.certificate_name,(select id from ssg_private.exam_uploads t where t.object_path=a0.operation_path) upload_id from ssg_private.exam_attempts a0 join public.course_enrollments e on e.id=a0.enrollment_id where e.course_id=c order by a0.started_at desc limit 100) x),'[]'),
   'bank',case when ssg_private.course_admin() then coalesce((select jsonb_agg(to_jsonb(q) order by code) from ssg_private.exam_questions q),'[]') else '[]'::jsonb end);
 end if;
 if p_action='schedule' then
  if length(btrim(coalesce(p_data->>'title','')))<3 or length(p_data->>'title')>160 or p_data->>'opens_at' is null or p_data->>'last_start_at' is null then raise exception 'Complete the assessment schedule.';end if;
  insert into public.course_exam_schedules(id,course_id,title,opens_at,last_start_at,published,created_by) values(coalesce(nullif(p_data->>'id','')::uuid,gen_random_uuid()),c,p_data->>'title',(p_data->>'opens_at')::timestamptz,(p_data->>'last_start_at')::timestamptz,coalesce((p_data->>'published')::boolean,false),auth.uid()) on conflict(id) do update set title=excluded.title,opens_at=excluded.opens_at,last_start_at=excluded.last_start_at,published=excluded.published,updated_at=now() where course_exam_schedules.course_id=c returning * into s;
  insert into public.course_audit(actor_id,action,detail) values(auth.uid(),'course.exam_schedule_saved',to_jsonb(s));return to_jsonb(s);
 end if;
 if p_action='question' then
  if not ssg_private.course_admin() then raise exception 'Administrator access is required to edit the bank.';end if;
  if length(btrim(coalesce(p_data->>'prompt','')))<10 or length(p_data->>'prompt')>2000 or jsonb_array_length(p_data->'choices') is distinct from 4 or (p_data->>'correct_answer')::int not between 0 and 3 then raise exception 'Check the question and four answers.';end if;
  if exists(select from jsonb_array_elements_text(p_data->'choices') choice where length(btrim(choice)) not between 1 and 1000) then raise exception 'Each choice must contain 1–1000 characters.';end if;
  update ssg_private.exam_questions set prompt=p_data->>'prompt',choices=p_data->'choices',correct_answer=(p_data->>'correct_answer')::int,active=coalesce((p_data->>'active')::boolean,false),updated_at=now() where id=(p_data->>'id')::uuid;
  if not found then raise exception 'Question not found.';end if;
  insert into public.course_audit(actor_id,action,detail) values(auth.uid(),'course.question_updated',jsonb_build_object('question_id',p_data->>'id'));return '{"ok":true}';
 end if;
 if p_action='import_bank' then
  if not ssg_private.course_admin() or jsonb_typeof(p_data->'questions') is distinct from 'array' or jsonb_array_length(p_data->'questions')<>30 then raise exception 'Administrator access and a 30-question bank are required.';end if;
  for v in select value from jsonb_array_elements(p_data->'questions') loop
   if length(coalesce(v->>'code','')) not between 3 and 40 or length(coalesce(v->>'prompt','')) not between 10 and 2000 or jsonb_array_length(v->'choices') is distinct from 4 or coalesce((v->>'correct_answer')::int,-1) not between 0 and 3 then raise exception 'Invalid question.';end if;
   if exists(select from jsonb_array_elements_text(v->'choices') choice where length(btrim(choice)) not between 1 and 1000) then raise exception 'Invalid answer choice.';end if;
   insert into ssg_private.exam_questions(code,topic,prompt,choices,correct_answer) values(v->>'code',v->>'topic',v->>'prompt',v->'choices',(v->>'correct_answer')::int) on conflict(code) do update set topic=excluded.topic,prompt=excluded.prompt,choices=excluded.choices,correct_answer=excluded.correct_answer,active=true,updated_at=now();
  end loop;
  if exists(select from (values('power_query',6),('modeling',6),('dax',8),('visual_design',6),('interpretation',4)) expected(topic,n) where (select count(*) from jsonb_array_elements(p_data->'questions') q where q->>'topic'=expected.topic)<>expected.n) or (select count(distinct q->>'code') from jsonb_array_elements(p_data->'questions') q)<>30 then raise exception 'Use unique codes and the required 6/6/8/6/4 topic distribution.';end if;
  insert into public.course_audit(actor_id,action) values(auth.uid(),'course.exam_bank_imported');return '{"ok":true}';
 end if;
 reason:=btrim(coalesce(p_data->>'reason',''));
 if p_action='restore_credential' then
  eid:=(p_data->>'enrollment_id')::uuid;
  if not ssg_private.course_admin() or length(reason) not between 10 and 2000 then raise exception 'Administrator access and a reason are required.';end if;
  perform 1 from public.course_enrollments where id=eid for update;
  if not ssg_private.course_complete(eid) then raise exception 'All completion requirements must be satisfied.';end if;
  update public.course_credentials set status='valid',revoked_at=null,revocation_reason=null where enrollment_id=eid and status='revoked';
  if not found then raise exception 'No revoked credential exists.';end if;
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),eid,'course.credential_restored',jsonb_build_object('reason',reason));return '{"ok":true}';
 end if;
 if p_action='retake' then
  eid:=(p_data->>'enrollment_id')::uuid;perform 1 from public.course_enrollments where id=eid and course_id=c for update;
  if not found or length(reason) not between 10 and 2000 then raise exception 'Provide an enrollment and a reason of at least 10 characters.';end if;
  if exists(select from ssg_private.exam_attempts where enrollment_id=eid and status='in_progress') or exists(select from public.course_exam_results where enrollment_id=eid and status='passed') then raise exception 'A running or passed assessment cannot be given an automatic retake.';end if;
  if exists(select from ssg_private.exam_retake_grants where enrollment_id=eid and used_at is null) then raise exception 'An unused retake authorization already exists.';end if;
  insert into ssg_private.exam_retake_grants(enrollment_id,reason,granted_by) values(eid,reason,auth.uid());
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),eid,'course.exam_retake_authorized',jsonb_build_object('reason',reason));return '{"ok":true}';
 end if;
 select * into a from ssg_private.exam_attempts where id=(p_data->>'attempt_id')::uuid;
 if not found then raise exception 'Assessment not found.';end if;
 -- All assessment mutations lock enrollment before attempt; this matches learner operations.
 perform 1 from public.course_enrollments where id=a.enrollment_id for update;
 select * into a from ssg_private.exam_attempts where id=a.id for update;
 if a.id is distinct from (select id from ssg_private.exam_attempts where enrollment_id=a.enrollment_id order by attempt_no desc limit 1) then raise exception 'Only the latest authorized attempt can change the result.';end if;
 if p_action='reopen_result' then
  if a.status<>'finalized' or length(reason) not between 10 and 2000 then raise exception 'A finalized result and a recorded reason are required.';end if;
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),a.enrollment_id,'course.exam_result_reopened',jsonb_build_object('reason',reason,'previous_rubric',a.rubric,'previous_total',a.total_marks));
  update ssg_private.exam_attempts set status='under_review',rubric=null,operation_marks=null,total_marks=null,graded_at=null,graded_by=null where id=a.id;
  update public.course_exam_results set status='under_review',score=null,operation_marks=null,mcq_marks=null,dashboard_approved=false,passed_at=null,updated_at=now() where enrollment_id=a.enrollment_id;
  update public.course_credentials set status='revoked',revoked_at=now(),revocation_reason=reason where enrollment_id=a.enrollment_id and status='valid';return '{"ok":true}';
 end if;
 if p_action<>'grade' or a.status<>'under_review' then raise exception 'This attempt is not awaiting grading.';end if;
 perform ssg_private.exam_attach(a.id);select * into a from ssg_private.exam_attempts where id=a.id;
 incomplete:=a.operation_path is null or not a.operation_verified or length(btrim(a.observation))<10;
 if incomplete then
  if p_data->>'finalize_incomplete' is distinct from 'true' or length(btrim(coalesce(p_data->>'feedback','')))<10 then raise exception 'Verify the dashboard and observation, or explicitly finalize incomplete work with feedback.';end if;
  m:=0;metric:=0;visuals:=0;interpretation:=0;
 else
  m:=(p_data->>'model')::int;metric:=(p_data->>'metric')::int;visuals:=(p_data->>'visuals')::int;interpretation:=(p_data->>'interpretation')::int;
  if m is null or metric is null or visuals is null or interpretation is null or m not between 0 and 10 or metric not between 0 and 10 or visuals not between 0 and 15 or interpretation not between 0 and 5 then raise exception 'Rubric scores must be whole marks within 10/10/15/5.';end if;
 end if;
 if length(coalesce(p_data->>'feedback',''))>4000 then raise exception 'Feedback is too long.';end if;
 op:=m+metric+visuals+interpretation;total:=a.mcq_marks+op;
 update ssg_private.exam_attempts set status='finalized',rubric=jsonb_build_object('model',m,'metric',metric,'visuals',visuals,'interpretation',interpretation),operation_marks=op,total_marks=total,operation_incomplete=incomplete,feedback=p_data->>'feedback',graded_by=auth.uid(),graded_at=now() where id=a.id;
 update public.course_exam_results set status=case when total>=70 and not incomplete then 'passed' else 'failed' end,score=total,mcq_marks=a.mcq_marks,operation_marks=op,dashboard_approved=not incomplete,passed_at=case when total>=70 and not incomplete then now() end,attempt_id=a.id,updated_at=now() where enrollment_id=a.enrollment_id;
 insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),a.enrollment_id,'course.exam_graded',jsonb_build_object('attempt_id',a.id,'mcq_marks',a.mcq_marks,'operation_marks',op,'total',total,'rubric',jsonb_build_object('model',m,'metric',metric,'visuals',visuals,'interpretation',interpretation)));
 if total>=70 and not incomplete and ssg_private.course_complete(a.enrollment_id) then perform ssg_private.issue_course_credential(a.enrollment_id);end if;
 return jsonb_build_object('ok',true,'total',total,'passed',total>=70 and not incomplete);
end $$;
revoke all on function ssg_private.exam_staff(text,jsonb) from public,anon;
grant execute on function ssg_private.exam_staff(text,jsonb) to authenticated;
create function public.ssg_exam_staff(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select ssg_private.exam_staff(p_action,p_data)$$;
revoke all on function public.ssg_exam_staff(text,jsonb) from public,anon;
grant execute on function public.ssg_exam_staff(text,jsonb) to authenticated;

create function ssg_private.verify_course_credential(p_secret text,p_bucket text,p_value text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.course_credentials;begin
 if not ssg_private.gateway(p_secret,p_bucket,30) then return '{"status":"limited"}';end if;
 select * into c from public.course_credentials where document_number=upper(p_value) or verification_token::text=lower(p_value);
 if not found then return '{"status":"not_found"}';end if;
 return jsonb_build_object('status',case when c.status='valid' and ssg_private.course_complete(c.enrollment_id) then 'valid' else 'revoked' end,'document_type','Certificate of Completion','name',c.certificate_name,'programme','Power BI Applied Analytics','document_number',c.document_number,'issued_on',(c.issued_at at time zone 'Asia/Kolkata')::date,'issuer','Skill Set Go Edutech','estimated_hours',28);
end $$;
revoke all on function ssg_private.verify_course_credential(text,text,text) from public,anon,authenticated;
grant execute on function ssg_private.verify_course_credential(text,text,text) to anon;
create function public.ssg_verify_course_credential(p_secret text,p_bucket text,p_value text) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.verify_course_credential(p_secret,p_bucket,p_value)$$;
revoke all on function public.ssg_verify_course_credential(text,text,text) from public,anon,authenticated;
grant execute on function public.ssg_verify_course_credential(text,text,text) to anon;

create function ssg_private.revoke_ineligible_course_credential() returns trigger language plpgsql security definer set search_path='' as $$
declare eid uuid;begin if tg_table_name='course_enrollments' then eid:=new.id;else eid:=new.enrollment_id;end if;
 if exists(select from public.course_credentials where enrollment_id=eid and status='valid') and not ssg_private.course_complete(eid) then
 update public.course_credentials set status='revoked',revoked_at=now(),revocation_reason='Completion requirements changed. Staff review is required.' where enrollment_id=eid and status='valid';
 insert into public.course_audit(actor_id,enrollment_id,action) values(auth.uid(),eid,'course.credential_revoked_requirements');end if;return new;end $$;
revoke all on function ssg_private.revoke_ineligible_course_credential() from public,anon,authenticated;
create trigger course_evidence_credential_status after update on public.course_evidence for each row execute function ssg_private.revoke_ineligible_course_credential();
create trigger course_result_credential_status after update on public.course_exam_results for each row execute function ssg_private.revoke_ineligible_course_credential();
create trigger course_enrollment_credential_status after update on public.course_enrollments for each row execute function ssg_private.revoke_ineligible_course_credential();
create function ssg_private.exam_file(p_attempt uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a ssg_private.exam_attempts;t ssg_private.exam_uploads;begin
 if auth.uid() is null or not (ssg_private.exam_owner(p_attempt) or ssg_private.course_staff()) then raise exception 'Assessment file not found.';end if;
 perform ssg_private.exam_attach(p_attempt);select * into a from ssg_private.exam_attempts where id=p_attempt;
 if a.operation_path is null then return null;end if;
 select * into t from ssg_private.exam_uploads where object_path=a.operation_path;
 return jsonb_build_object('upload_id',t.id,'object_path',t.object_path,'file_name',t.file_name,'verified',t.verified_at is not null,'attempt_id',a.id);
end $$;
revoke all on function ssg_private.exam_file(uuid) from public,anon;
grant execute on function ssg_private.exam_file(uuid) to authenticated;
create function public.ssg_exam_file(p_attempt uuid) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.exam_file(p_attempt)$$;
revoke all on function public.ssg_exam_file(uuid) from public,anon;
grant execute on function public.ssg_exam_file(uuid) to authenticated;
commit;
