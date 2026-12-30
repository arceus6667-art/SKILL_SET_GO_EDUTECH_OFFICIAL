begin;
update public.course_configuration set external_courses=jsonb_set(external_courses,'{1}',
 '{"slot":"external_2","title":"Learn Power BI Data Modeling with DAX","provider":"Simplilearn SkillUp","minutes":360,"url":"https://www.simplilearn.com/learn-power-bi-data-modeling-with-dax-skillup"}'::jsonb),updated_at=now()
 where course_id=(select id from public.courses where slug='power-bi-applied-analytics');
-- Existing enrollments, submissions, approvals, credentials and the 28-hour program allocation remain unchanged.
alter function ssg_private.course_action(text,jsonb) rename to course_action_before_second_provider_change;
revoke all on function ssg_private.course_action_before_second_provider_change(text,jsonb) from public,anon,authenticated;
create function ssg_private.course_action(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare items jsonb; item jsonb; v_course uuid;
begin
 if p_action<>'configure' then return ssg_private.course_action_before_second_provider_change(p_action,p_data); end if;
 if not coalesce(ssg_private.course_admin(),false) then raise exception 'Administrator verification is required.'; end if;
 items:=p_data->'external_courses';
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)<>2 then raise exception 'Two external courses are required.'; end if;
 for item in select value from jsonb_array_elements(items) loop
  if length(btrim(coalesce(item->>'title',''))) not between 1 and 180 or coalesce((item->>'minutes')::int,0) not between 1 and 10080 then raise exception 'Check the course title and duration.'; end if;
  if not coalesce((
   (item->>'provider'='Infosys Springboard' and coalesce(item->>'url','') ~ '^https://infyspringboard\.onwingspan\.com/web/en/login\?ref=%2[Ff]app%2[Ff]toc%2[Ff][A-Za-z0-9_%.-]+%2[Ff]overview$')
   or (item->>'provider'='Simplilearn SkillUp' and item->>'url' in (
    'https://simpli-web.app.link/e/SRn6Yc78qVb',
    'https://www.simplilearn.com/learn-power-bi-basics-free-course-skillup',
    'https://www.simplilearn.com/learn-power-bi-data-modeling-with-dax-skillup'
   ))
  ),false) then raise exception 'Use an approved provider and course destination.'; end if;
 end loop;
 if items->0->>'slot' is distinct from 'external_1' or items->1->>'slot' is distinct from 'external_2' then raise exception 'Invalid milestones.'; end if;
 select id into v_course from public.courses where slug='power-bi-applied-analytics' and status='published' and approved_at<=now();
 if v_course is null then raise exception 'Course is not available.'; end if;
 update public.course_configuration cfg set external_courses=items,updated_at=now() where cfg.course_id=v_course;
 insert into public.course_audit(actor_id,action,detail) values(auth.uid(),'course.configuration_updated',jsonb_build_object('course_id',v_course));
 return '{"ok":true}';
end $$;
revoke all on function ssg_private.course_action(text,jsonb) from public,anon;
grant execute on function ssg_private.course_action(text,jsonb) to authenticated;
create or replace function public.ssg_course_action(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select ssg_private.course_action(p_action,p_data)$$;
revoke all on function public.ssg_course_action(text,jsonb) from public,anon;
grant execute on function public.ssg_course_action(text,jsonb) to authenticated;
commit;
