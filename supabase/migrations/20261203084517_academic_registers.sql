begin;
create function ssg_private.owns_assignment_history(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.submissions s join ssg_private.student_enrollments() e on e.id=s.enrollment_id
 where s.assignment_id=target)
$$;
revoke all on function ssg_private.owns_assignment_history(uuid) from public,anon,authenticated;
grant execute on function ssg_private.owns_assignment_history(uuid) to authenticated;
alter policy student_published_assignments on public.assignments using (
 published_at<=now() and (archived_at is null or ssg_private.owns_assignment_history(id))
 and (batch_id,domain_id) in (select e.batch_id,e.domain_id from ssg_private.student_enrollments() e)
 and module_id in(select id from public.weekly_modules)
);
create policy enrolled_batch_read on public.batches for select to authenticated using (
 id in (select e.batch_id from ssg_private.student_enrollments() e)
);

create function ssg_private.student_task_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare a public.assignments; b public.batches; state text;
begin
 if auth.uid() is null or ssg_private.academic_staff() then return new; end if;
 if tg_op='UPDATE' and new.status not in ('draft','submitted','resubmitted') then return new; end if;
 select * into a from public.assignments where id=new.assignment_id;
 select * into b from public.batches where id=a.batch_id;
 select status into state from public.enrollments where id=new.enrollment_id;
 if state='completed' or a.archived_at is not null or b.submissions_open_at>now()
   or (b.ends_at<now() and not b.flexible_completion and a.deadline_policy='strict' and coalesce(a.due_at<=b.ends_at,true)) then
   raise exception 'This task is not open for submissions';
 end if;
 return new;
end $$;
revoke all on function ssg_private.student_task_guard() from public,anon,authenticated;
create trigger enforce_student_submission_window before insert or update on public.submissions for each row execute function ssg_private.student_task_guard();

create function ssg_private.academic_read(section text,v jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare staff text:=ssg_private.admin_role(); target uuid:=(v->>'id')::uuid;
 batch_id_filter uuid:=(v->>'batch')::uuid; domain_id_filter uuid:=(v->>'domain')::uuid;
 tab text:=coalesce(v->>'tab',''); needle text:=lower(left(coalesce(v->>'q',''),120)); state text:=v->>'state';
 skip_count int:=greatest(0,least(100000,coalesce((v->>'offset')::int,0)));
 page_size int:=greatest(1,least(250,coalesce((v->>'limit')::int,15)));
 output jsonb; rows_json jsonb; total int; pending int; assessed int;
begin
 if staff is null or (staff='reviewer' and section not in ('tasks','resources','submissions','weekly-tracking'))
  or (staff='support_staff' and section not in ('support','notifications')) then return '{"status":"denied"}'; end if;
 if section='support' then
   select count(*) into pending from public.support_tickets t where t.status not in ('resolved','closed')
    and (t.staff_seen_through is null or exists(select from public.support_messages m where m.ticket_id=t.id
      and m.author_role='student' and m.created_at>t.staff_seen_through));
   with tickets as (
     select t.id,to_jsonb(t)||jsonb_build_object('name',p.display_name,'student_id',p.student_id,'email',coalesce(u.email,t.email),
       'thread',case when target=t.id then coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'body',m.body,'at',m.created_at,
          'role',m.author_role,'internal',m.internal_only) order by m.created_at,m.id) from public.support_messages m where m.ticket_id=t.id),'[]') else '[]'::jsonb end) as item,
       t.updated_at from public.support_tickets t left join public.profiles p on p.id=t.user_id left join auth.users u on u.id=t.user_id
     where (target=t.id or (target is null and (tab='resolved')=(t.status in ('closed','resolved'))))
       and strpos(lower(concat_ws(' ',t.subject,t.email,p.display_name,p.student_id)),needle)>0
   )
   select coalesce((select jsonb_agg(x.item order by x.updated_at desc,x.id) from
     (select * from tickets order by updated_at desc,id offset skip_count limit page_size) x),'[]'),(select count(*) from tickets) into rows_json,total;
 elsif section='submissions' then
   with items as (
     select s.id,s.submitted_at,s.status,s.attempt,jsonb_build_object('id',s.id,'attempt',s.attempt,'status',s.status,
       'name',p.display_name,'email',u.email,'student_id',p.student_id,'domain',d.title,'week',m.week_number,
       'submitted_at',s.submitted_at,'assignment',a.title,'max_marks',a.max_marks,'links',s.links,
       'files',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'name',f.original_name))
          from public.submission_files f where f.submission_id=s.id and f.abandoned_at is null),'[]'),
       'reviews',coalesce((select jsonb_agg(to_jsonb(r) order by r.reviewed_at desc,r.id) from public.submission_reviews r where r.submission_id=s.id),'[]'),
       'latest',not exists(select from public.submissions newer where newer.enrollment_id=s.enrollment_id and newer.assignment_id=s.assignment_id and newer.attempt>s.attempt)
       ) item
     from public.submissions s join public.enrollments e on e.id=s.enrollment_id join public.profiles p on p.id=e.user_id
       join auth.users u on u.id=p.id join public.assignments a on a.id=s.assignment_id join public.weekly_modules m on m.id=a.module_id
       join public.internship_domains d on d.id=e.domain_id
     where s.submitted_at is not null and s.status not in ('draft','withdrawn')
       and (batch_id_filter is null or e.batch_id=batch_id_filter) and (domain_id_filter is null or e.domain_id=domain_id_filter)
       and strpos(lower(concat_ws(' ',p.display_name,p.student_id,u.email,a.title)),needle)>0
   ), matching as (select * from items where (tab='completed')=(status in ('approved','reviewed','revision_required','rejected')) and (target is null or id=target))
   select coalesce((select jsonb_agg(x.item order by x.submitted_at desc,x.id) from (select * from matching order by submitted_at desc,id offset skip_count limit page_size) x),'[]'),
      (select count(*) from matching),(select count(*) from items where status in ('submitted','resubmitted','under_review')),
      (select count(*) from items where status in ('approved','reviewed','revision_required','rejected')) into rows_json,total,pending,assessed;
 elsif section='weekly-tracking' then
   with matches as (
      select e.id,e.created_at,jsonb_build_object('id',e.id,'name',p.display_name,'student_id',p.student_id,'batch',b.code,'domain',d.title,
      'tasks',case when target=e.id then coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'due_at',a.due_at,
          'extensions_allowed',a.extensions_allowed)) from public.assignments a where (a.batch_id,a.domain_id)=(e.batch_id,e.domain_id)
          and a.archived_at is null and a.published_at<=now()),'[]') else '[]'::jsonb end) as item
      from public.enrollments e join public.profiles p on p.id=e.user_id join public.batches b on b.id=e.batch_id join public.internship_domains d on d.id=e.domain_id
      where (target is null or e.id=target) and e.status in ('active','completed')
        and (batch_id_filter is null or e.batch_id=batch_id_filter) and (domain_id_filter is null or e.domain_id=domain_id_filter)
        and strpos(lower(concat_ws(' ',p.display_name,p.student_id)),needle)>0
   ), tracking as (select m.*,ssg_private.academic_completion(m.id) as progress from matches m),
   matching as (select * from tracking where state is null or
    (state='not_submitted' and (progress->>'submitted')::int=0) or (state='submitted' and (progress->>'submitted')::int>0)
    or (state='revisions' and (progress->>'revisions')::int>0) or (state='eligible' and progress->>'eligible'='true')
    or (state='approved' and progress->>'approval'='approved'))
   select coalesce((select jsonb_agg(x.item||jsonb_build_object('progress',x.progress) order by x.created_at desc,x.id) from
      (select * from matching order by created_at desc,id offset skip_count limit page_size) x),'[]'),(select count(*) from matching) into rows_json,total;
 elsif section in ('tasks','resources','batches','website-management','notifications') then
   with items as (
     select a.id,a.created_at,a.title,to_jsonb(a)||jsonb_build_object('week',m.week_number,'domain',d.title,'batch',b.code,
       'guide',(select r.id from public.assignment_resources ar join public.learning_resources r on r.id=ar.resource_id
          where ar.assignment_id=a.id and ar.is_guide and r.archived_at is null order by ar.created_at desc limit 1)) item
     from public.assignments a join public.weekly_modules m on m.id=a.module_id join public.internship_domains d on d.id=a.domain_id join public.batches b on b.id=a.batch_id
     where section='tasks' and (batch_id_filter is null or a.batch_id=batch_id_filter) and (domain_id_filter is null or a.domain_id=domain_id_filter)
     union all
     select r.id,r.created_at,r.title,to_jsonb(r)||jsonb_build_object('week',m.week_number,'domain',d.title,'batch',b.code)
     from public.learning_resources r left join public.weekly_modules m on m.id=r.module_id
       left join public.internship_domains d on d.id=r.domain_id left join public.batches b on b.id=r.batch_id
     where section='resources' and (batch_id_filter is null or r.batch_id=batch_id_filter) and (domain_id_filter is null or r.domain_id=domain_id_filter)
     union all
     select b.id,b.created_at,b.code,to_jsonb(b)-'external_url' from public.batches b where section='batches' and (batch_id_filter is null or b.id=batch_id_filter)
     union all
     select d.id,d.created_at,d.title,to_jsonb(d) from public.internship_domains d where section='website-management'
     union all
     select c.id,c.created_at,c.title,to_jsonb(c)-'targets' from ssg_private.notification_campaigns c where section='notifications'
   ), matching as (select * from items where (target is null or id=target) and strpos(lower(title),needle)>0)
   select coalesce((select jsonb_agg(x.item order by x.created_at desc,x.id) from
      (select * from matching order by created_at desc,id offset skip_count limit page_size) x),'[]'),(select count(*) from matching) into rows_json,total;
 else return '{"status":"invalid"}'; end if;
 output:=jsonb_build_object('status','ok','rows',rows_json,'total',total,'pending',pending,'assessed',assessed,
 'batches',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',code) order by starts_at desc),'[]') from public.batches),
 'domains',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',title) order by title),'[]') from public.internship_domains));
 if section in ('notifications','support') and target is not null or section='notifications' then
   output:=output||jsonb_build_object('people',
     case when section='support' then (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'label',p.display_name) order by p.display_name),'[]')
       from public.profiles p where p.status='active' and exists(select from public.user_roles r where r.user_id=p.id and r.role in ('administrator','super_admin','support_staff')))
     else (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'label',p.display_name||coalesce(' � '||p.student_id,'')) order by p.display_name),'[]')
       from public.profiles p where p.status='active' and exists(select from public.enrollments e where e.user_id=p.id and e.status in ('active','completed'))) end);
 end if;
 return output;
end $$;
revoke all on function ssg_private.academic_read(text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.academic_read(text,jsonb) to authenticated;
create function public.ssg_academic_read(section text,v jsonb) returns jsonb language sql stable security invoker set search_path='' as $$
 select ssg_private.academic_read(section,v)
$$;
revoke all on function public.ssg_academic_read(text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_academic_read(text,jsonb) to authenticated;

create function ssg_private.academic_file(kind text,target uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare path text; url text; label text;
begin
 if not ssg_private.academic_staff() then return '{"status":"denied"}'; end if;
 if kind='resource' then
   select storage_path,external_url,title into path,url,label from public.learning_resources where id=target;
 elsif kind='submission' then
   select f.object_path,f.original_name into path,label from public.submission_files f join public.submissions s on s.id=f.submission_id
   where f.id=target and f.abandoned_at is null and s.submitted_at is not null;
 end if;
 if path is null and url is null then return '{"status":"missing"}'; end if;
 return jsonb_build_object('status','ok','path',path,'url',url,'label',label);
end $$;
revoke all on function ssg_private.academic_file(text,uuid) from public,anon,authenticated;
grant execute on function ssg_private.academic_file(text,uuid) to authenticated;
create function public.ssg_academic_file(kind text,target uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select ssg_private.academic_file(kind,target)
$$;
revoke all on function public.ssg_academic_file(text,uuid) from public,anon,authenticated;
grant execute on function public.ssg_academic_file(text,uuid) to authenticated;
commit;
