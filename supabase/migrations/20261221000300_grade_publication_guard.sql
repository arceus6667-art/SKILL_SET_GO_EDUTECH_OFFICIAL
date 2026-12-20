-- Reject conflicting incomplete/positive-mark requests, including stale clients.
-- Corrections reopen and republish atomically; failed validation rolls back both.
create function ssg_private.exam_staff_write(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target text:=p_action; a ssg_private.exam_attempts; eid uuid; result jsonb;
begin
 if not coalesce(ssg_private.course_staff(),false) then raise exception 'Verified staff access is required.'; end if;
 if p_action in ('grade','correct_grade') and p_data->>'finalize_incomplete'='true'
 and (coalesce((p_data->>'model')::int,0)<>0 or coalesce((p_data->>'metric')::int,0)<>0
 or coalesce((p_data->>'visuals')::int,0)<>0 or coalesce((p_data->>'interpretation')::int,0)<>0)
 then raise exception 'Marks were not published: incomplete work gives 0/40. Keep your entered marks and select the reviewed-dashboard option instead.'; end if;
 if p_action in ('grade_external','correct_grade_external') and p_data->>'finalize_incomplete'='true'
 then raise exception 'Choose reviewed work or incomplete work, not both.'; end if;
 if p_action in ('correct_grade','correct_grade_external') then
  select enrollment_id into eid from ssg_private.exam_attempts where id=(p_data->>'attempt_id')::uuid;
  perform 1 from public.course_enrollments where id=eid for update;
  select * into a from ssg_private.exam_attempts where id=(p_data->>'attempt_id')::uuid for update;
  if not found or a.status<>'finalized' or p_data->>'expected_graded_at' is null
   or a.graded_at is distinct from (p_data->>'expected_graded_at')::timestamptz then
   raise exception 'The published result changed. Refresh before correcting its marks.';
  end if;
  perform ssg_private.exam_staff('reopen_result',p_data);
  target:=case when p_action='correct_grade_external' then 'grade_external' else 'grade' end;
 end if;
 result:=ssg_private.exam_staff_portal(target,p_data);
 if target in ('grade','grade_external') then
  select * into a from ssg_private.exam_attempts where id=(p_data->>'attempt_id')::uuid;
  result:=result||jsonb_build_object('operation_marks',a.operation_marks,'mcq_marks',a.mcq_marks,
   'credential_status',(select status from public.course_credentials where enrollment_id=a.enrollment_id));
 end if;
 return result;
end $$;
revoke all on function ssg_private.exam_staff_write(text,jsonb) from public,anon;
grant execute on function ssg_private.exam_staff_write(text,jsonb) to authenticated;
create or replace function public.ssg_exam_staff(p_action text,p_data jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$select ssg_private.exam_staff_write(p_action,p_data)$$;
