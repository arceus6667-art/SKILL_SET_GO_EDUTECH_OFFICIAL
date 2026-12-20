-- Release-created assessment windows are attributed to the system in course_audit.
-- Staff-created windows still set created_by from auth.uid() in the guarded RPC.
alter table public.course_exam_schedules alter column created_by drop not null;

-- Readiness must come from the same live, authorized state as the attempt, rather
-- than the coursework props captured when the portal was first opened.
create function ssg_private.exam_portal(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare response jsonb; eid uuid; slots jsonb; bank_ready boolean;
begin
 response:=ssg_private.exam_student(p_action,p_data);
 if p_action not in ('state','start','submit') then return response; end if;
 eid:=(response->>'enrollment_id')::uuid;
 if eid is null or not ssg_private.course_owner(eid) then raise exception 'Course enrollment not found.'; end if;
 select coalesce(jsonb_agg(slot order by slot),'[]') into slots
 from public.course_evidence where enrollment_id=eid and status='approved'
 and slot in ('external_1','external_2','practical_1','practical_2','practical_3');
 select count(*)=5 and bool_and(n>=required) into bank_ready from (
  select topic,case topic when 'power_query' then 6 when 'modeling' then 6
   when 'dax' then 8 when 'visual_design' then 6 else 4 end required,count(*) n
  from ssg_private.exam_questions where active group by topic
 ) bank;
 return response||jsonb_build_object('readiness',jsonb_build_object(
  'approved_slots',slots,
  'name_confirmed',exists(select from public.course_enrollments where id=eid and name_confirmed_at is not null and length(btrim(certificate_name))>=2),
  'dataset_available',exists(select from public.course_datasets d join public.course_enrollments e on e.course_id=d.course_id where e.id=eid and d.approved_at is not null),
  'question_bank_ready',coalesce(bank_ready,false)));
end $$;
revoke all on function ssg_private.exam_portal(text,jsonb) from public,anon;
grant execute on function ssg_private.exam_portal(text,jsonb) to authenticated;
create or replace function public.ssg_exam(p_action text,p_data jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$select ssg_private.exam_portal(p_action,p_data)$$;
revoke all on function public.ssg_exam(text,jsonb) from public,anon;
grant execute on function public.ssg_exam(text,jsonb) to authenticated;

create or replace function public.ssg_exam_staff(p_action text,p_data jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$
 select ssg_private.exam_staff(p_action,p_data)||jsonb_build_object('server_now',clock_timestamp())
$$;
