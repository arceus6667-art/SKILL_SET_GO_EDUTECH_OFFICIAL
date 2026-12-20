-- Explicit, audited staff assessment of a dashboard reviewed outside this portal.
-- This never fabricates an uploaded file, changes MCQs, or reopens the clock.
create table ssg_private.exam_external_reviews (
 attempt_id uuid primary key references ssg_private.exam_attempts(id),
 review_notes text not null check(length(btrim(review_notes)) between 20 and 4000),
 interpretation text not null check(length(btrim(interpretation)) between 10 and 4000),
 reviewed_by uuid not null references auth.users(id), reviewed_at timestamptz not null default clock_timestamp()
);
alter table ssg_private.exam_external_reviews enable row level security;
revoke all on ssg_private.exam_external_reviews from public,anon,authenticated;
create index exam_external_reviewer_idx on ssg_private.exam_external_reviews(reviewed_by);

create or replace function ssg_private.course_complete(p_enrollment uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select ssg_private.exam_ready(p_enrollment) and exists(
 select from public.course_exam_results r join ssg_private.exam_attempts a on a.id=r.attempt_id
 where r.enrollment_id=p_enrollment and r.status='passed' and r.score>=70 and r.dashboard_approved
 and a.status='finalized' and a.total_marks=r.score and not a.operation_incomplete and a.graded_at is not null
 and ((a.operation_verified and a.operation_path is not null) or exists(
  select from ssg_private.exam_external_reviews x where x.attempt_id=a.id and x.reviewed_by=a.graded_by)))
$$;

create function ssg_private.exam_staff_portal(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a ssg_private.exam_attempts; m int; metric int; visuals int; interpretation int; op int; total int; response jsonb;
begin
 if not coalesce(ssg_private.course_staff(),false) then raise exception 'Verified staff access is required.'; end if;
 if p_action<>'grade_external' then
  response:=ssg_private.exam_staff(p_action,p_data)||jsonb_build_object('server_now',clock_timestamp());
  if p_action='read' then
   response:=response||jsonb_build_object('attempts',coalesce((select jsonb_agg(item||jsonb_build_object(
    'external_review',(select jsonb_build_object('review_notes',x.review_notes,'interpretation',x.interpretation,'reviewed_at',x.reviewed_at)
      from ssg_private.exam_external_reviews x where x.attempt_id=(item->>'id')::uuid)))
    from jsonb_array_elements(response->'attempts') item),'[]'));
  end if;
  return response;
 end if;
 select * into a from ssg_private.exam_attempts where id=(p_data->>'attempt_id')::uuid for update;
 if not found or a.status<>'under_review' or a.mcq_marks is null then raise exception 'This submitted attempt is not awaiting grading.'; end if;
 if p_data->>'external_review_confirmed' is distinct from 'true' then raise exception 'Confirm that you reviewed the dashboard outside the portal.'; end if;
 if length(btrim(coalesce(p_data->>'review_notes',''))) not between 20 and 4000
 or length(btrim(coalesce(p_data->>'interpretation',''))) not between 10 and 4000 then
  raise exception 'Record the external review source, dashboard checks and the learner interpretation.';
 end if;
 m:=(p_data->>'model')::int; metric:=(p_data->>'metric')::int;
 visuals:=(p_data->>'visuals')::int; interpretation:=(p_data->>'interpretation_marks')::int;
 if m is null or metric is null or visuals is null or interpretation is null or m not between 0 and 10
 or metric not between 0 and 10 or visuals not between 0 and 15 or interpretation not between 0 and 5
 then raise exception 'Rubric scores must be whole marks within 10/10/15/5.'; end if;
 if length(coalesce(p_data->>'feedback',''))>4000 then raise exception 'Feedback is too long.'; end if;
 insert into ssg_private.exam_external_reviews(attempt_id,review_notes,interpretation,reviewed_by)
 values(a.id,btrim(p_data->>'review_notes'),btrim(p_data->>'interpretation'),auth.uid())
 on conflict(attempt_id) do update set review_notes=excluded.review_notes,interpretation=excluded.interpretation,
 reviewed_by=excluded.reviewed_by,reviewed_at=clock_timestamp();
 op:=m+metric+visuals+interpretation; total:=a.mcq_marks+op;
 update ssg_private.exam_attempts set status='finalized',operation_marks=op,total_marks=total,operation_incomplete=false,
 rubric=jsonb_build_object('model',m,'metric',metric,'visuals',visuals,'interpretation',interpretation),
 feedback=p_data->>'feedback',graded_by=auth.uid(),graded_at=clock_timestamp() where id=a.id;
 update public.course_exam_results set status=case when total>=70 then 'passed' else 'failed' end,
 score=total,mcq_marks=a.mcq_marks,operation_marks=op,dashboard_approved=true,
 passed_at=case when total>=70 then clock_timestamp() end,attempt_id=a.id,updated_at=clock_timestamp()
 where enrollment_id=a.enrollment_id;
 insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),a.enrollment_id,
 'course.exam_external_graded',jsonb_build_object('attempt_id',a.id,'mcq_marks',a.mcq_marks,'operation_marks',op,'total',total,'source','staff_external_review'));
 if total>=70 and ssg_private.course_complete(a.enrollment_id) then
  perform ssg_private.issue_course_credential(a.enrollment_id);
 end if;
 return jsonb_build_object('ok',true,'total',total,'passed',total>=70,'server_now',clock_timestamp());
end $$;
revoke all on function ssg_private.exam_staff_portal(text,jsonb) from public,anon;
grant execute on function ssg_private.exam_staff_portal(text,jsonb) to authenticated;
create or replace function public.ssg_exam_staff(p_action text,p_data jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$select ssg_private.exam_staff_portal(p_action,p_data)$$;

-- Only a registered learner can read the course leaderboard. Other learners'
-- records contain exactly the issued name and final total /100, only once a
-- currently valid completion certificate has actually been issued.
create function ssg_private.course_academic_status() returns jsonb
language plpgsql security definer set search_path='' as $$
declare e public.course_enrollments; a ssg_private.exam_attempts; board jsonb; credential jsonb;
begin
 select * into e from public.course_enrollments where user_id=auth.uid()
 and course_id=(select id from public.courses where slug='power-bi-applied-analytics');
 if auth.uid() is null or not coalesce(ssg_private.course_owner(e.id),false) then raise exception 'Course access is required.'; end if;
 select * into a from ssg_private.exam_attempts where enrollment_id=e.id order by attempt_no desc limit 1;
 select coalesce(jsonb_agg(jsonb_build_object('name',name,'marks',marks) order by marks desc,name,sort_id),'[]') into board from (
  select credential.certificate_name name,r.score marks,ce.id sort_id
  from public.course_exam_results r join public.course_enrollments ce on ce.id=r.enrollment_id
  join ssg_private.exam_attempts at on at.id=r.attempt_id
  join public.course_credentials credential on credential.enrollment_id=ce.id and credential.status='valid'
  where ce.course_id=e.course_id and ce.status='active' and ce.name_confirmed_at is not null
  and ce.registration_completed_at is not null and r.status='passed' and ssg_private.course_complete(ce.id)
  and at.status='finalized' and at.graded_at is not null and at.total_marks=r.score
 ) scores;
 credential:=ssg_private.course_credential(false);
 return jsonb_build_object('exam',case when a.id is not null then jsonb_build_object(
 'status',a.status,'mcq_marks',case when a.status<>'in_progress' then a.mcq_marks end,
 'operation_marks',case when a.status='finalized' then a.operation_marks end,
 'total_marks',case when a.status='finalized' then a.total_marks end,
 'feedback',case when a.status='finalized' then a.feedback end,
 'dashboard_missing',a.operation_path is null and not exists(select from ssg_private.exam_external_reviews x where x.attempt_id=a.id)) end,
 'credential',case when credential is not null then jsonb_build_object('status',credential->>'status',
 'certificate_name',credential->>'certificate_name','document_number',credential->>'document_number',
 'issued_at',credential->>'issued_at','verification_token',credential->>'verification_token') end,'leaderboard',board);
end $$;
revoke all on function ssg_private.course_academic_status() from public,anon;
grant execute on function ssg_private.course_academic_status() to authenticated;
create function public.ssg_course_academic_status() returns jsonb language sql security invoker set search_path=''
as $$select ssg_private.course_academic_status()$$;
revoke all on function public.ssg_course_academic_status() from public,anon;
grant execute on function public.ssg_course_academic_status() to authenticated;
