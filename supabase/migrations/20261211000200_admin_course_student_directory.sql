begin;
create function ssg_private.course_student_directory(p_query text default '',p_status text default 'all',p_offset integer default 0,p_limit integer default 25,p_summary boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; needle text:=left(btrim(coalesce(p_query,'')),120);
begin
 if not coalesce(ssg_private.course_admin(),false) then raise exception 'Verified administrator access is required.' using errcode='42501'; end if;
 if p_status is null or p_status not in ('all','completed','in_progress','registration_pending') then raise exception 'Invalid student status.'; end if;
 with academic as (
  select e.*, 25 * (
   coalesce(v.external_1,false)::integer + coalesce(v.external_2,false)::integer +
   coalesce(v.practical,false)::integer + coalesce(x.status='passed' and x.passed_at is not null,false)::integer
  ) as progress
  from public.course_enrollments e
  join public.courses c on c.id=e.course_id and c.slug='power-bi-applied-analytics'
  left join lateral (
   select bool_or(slot='external_1' and status='approved') as external_1,
    bool_or(slot='external_2' and status='approved') as external_2,
    count(distinct slot) filter(where slot in ('practical_1','practical_2','practical_3') and status='approved')=3 as practical
   from public.course_evidence where enrollment_id=e.id
  ) v on true
  left join public.course_exam_results x on x.enrollment_id=e.id
 ), details as (
  select e.id,e.user_id,e.created_at,e.status as enrollment_status,e.registration_completed_at,e.name_confirmed_at,
   coalesce(nullif(e.certificate_name,''),nullif(p.display_name,''),'Name pending') as name,
   u.email,p.phone,p.country,p.institution,p.degree,p.specialization,p.academic_year,p.linkedin,e.progress,
   (e.progress=100 and e.registration_completed_at is not null and e.name_confirmed_at is not null) as completed
  from academic e join auth.users u on u.id=e.user_id left join public.profiles p on p.id=e.user_id
 ), filtered as (
  select * from details d where
   (needle='' or strpos(lower(concat_ws(' ',d.name,d.email,d.phone,d.country,d.institution,d.degree,d.specialization,d.academic_year)),lower(needle))>0)
   and (p_status='all' or (p_status='completed' and d.completed) or
    (p_status='registration_pending' and d.registration_completed_at is null) or
    (p_status='in_progress' and d.registration_completed_at is not null and not d.completed))
 )
 select jsonb_build_object(
  'metrics',jsonb_build_object('enrolled',(select count(*) from academic),'completed',(select count(*) from details where completed)),
  'total',case when p_summary then (select count(*) from academic) else (select count(*) from filtered) end,
  'rows',case when p_summary then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(r)) from
   (select * from filtered order by created_at desc,id desc limit greatest(1,least(coalesce(p_limit,25),100)) offset greatest(0,least(coalesce(p_offset,0),1000000))) r),'[]'::jsonb) end
 ) into result;
 return result;
end $$;
revoke all on function ssg_private.course_student_directory(text,text,integer,integer,boolean) from public,anon;
grant execute on function ssg_private.course_student_directory(text,text,integer,integer,boolean) to authenticated;
create function public.ssg_course_student_directory(p_query text default '',p_status text default 'all',p_offset integer default 0,p_limit integer default 25,p_summary boolean default false)
returns jsonb language sql stable security invoker set search_path='' as $$select ssg_private.course_student_directory(p_query,p_status,p_offset,p_limit,p_summary)$$;
revoke all on function public.ssg_course_student_directory(text,text,integer,integer,boolean) from public,anon;
grant execute on function public.ssg_course_student_directory(text,text,integer,integer,boolean) to authenticated;
commit;
