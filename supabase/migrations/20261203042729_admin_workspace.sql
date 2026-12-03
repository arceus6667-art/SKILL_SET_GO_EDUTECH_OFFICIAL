begin;
alter table public.user_roles drop constraint user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check
  check(role in ('student','super_admin','administrator','reviewer','support_staff'));

create table ssg_private.onboarding_jobs (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.applications(id),
  requested_by uuid not null references public.profiles(id),
  status text not null default 'queued' check(status in ('queued','processing','failed','sent')),
  attempts integer not null default 0 check(attempts>=0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table ssg_private.onboarding_jobs enable row level security;
revoke all on ssg_private.onboarding_jobs from public,anon,authenticated;
create index admin_enrollment_batch_domain_idx on public.enrollments(batch_id,domain_id);
create index admin_applications_batch_domain_idx on public.applications(batch_id,domain_id);
create index admin_onboarding_requested_by_idx on ssg_private.onboarding_jobs(requested_by);
create index admin_payment_reviewed_by_idx on public.payments(reviewed_by);

create function ssg_private.admin_role() returns text
language sql stable security invoker set search_path='' as $$
  select r.role from public.user_roles r join public.profiles p on p.id=r.user_id join auth.users u on u.id=p.id
  where p.id=auth.uid() and p.status='active' and u.email_confirmed_at is not null
    and auth.jwt()->>'aal'='aal2'
    and r.role in ('super_admin','administrator','reviewer','support_staff')
  order by array_position(array['super_admin','administrator','reviewer','support_staff'],r.role) limit 1
$$;
revoke all on function ssg_private.admin_role() from public,anon,authenticated;

create function ssg_private.admin_read(p_section text,p_filter jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  staff text := ssg_private.admin_role();
  filter_batch uuid := (p_filter->>'batch')::uuid;
  filter_domain uuid := (p_filter->>'domain')::uuid;
  detail uuid := (p_filter->>'id')::uuid;
  q text := lower(left(coalesce(p_filter->>'q',''),120));
  status_filter text := p_filter->>'status';
  start_row integer := greatest(0,least(100000,coalesce((p_filter->>'offset')::integer,0)));
  page_size integer := greatest(1,least(250,coalesce((p_filter->>'limit')::integer,10)));
  result jsonb;
begin
  if staff is null
     or (staff='reviewer' and p_section not in ('weekly-tracking','tasks','resources','submissions'))
     or (staff='support_staff' and p_section not in ('support','notifications'))
     or (staff<>'super_admin' and p_section='settings')
  then return '{"status":"denied"}'; end if;

  with
  filtered_apps as (
    select a.*, b.code as batch, d.title as domain
    from public.applications a join public.batches b on b.id=a.batch_id join public.internship_domains d on d.id=a.domain_id
    where (filter_batch is null or a.batch_id=filter_batch) and (filter_domain is null or a.domain_id=filter_domain)
  ),
  filtered_enroll as (
    select e.*, p.display_name as name,p.student_id,p.status as account_status,coalesce(p.phone,a.phone) as phone,u.email,b.code as batch,d.title as domain
    from public.enrollments e join public.profiles p on p.id=e.user_id join auth.users u on u.id=p.id
    join public.batches b on b.id=e.batch_id join public.internship_domains d on d.id=e.domain_id
    left join public.applications a on a.id=e.application_id
    where (filter_batch is null or e.batch_id=filter_batch) and (filter_domain is null or e.domain_id=filter_domain)
  ),
  work as (
    select m.week_number,s.enrollment_id,s.status,s.submitted_at,s.id,
      row_number() over(partition by s.enrollment_id,s.assignment_id order by s.attempt desc) as latest
    from public.submissions s join filtered_enroll e on e.id=s.enrollment_id
    join public.assignments a on a.id=s.assignment_id join public.weekly_modules m on m.id=a.module_id
    where s.status not in ('draft','withdrawn')
  ),
  weeks as (
    select enrollment_id,week_number,
      case when bool_or(status='revision_required') then 'Revision Required'
           when bool_and(status='approved') then 'Approved'
           when bool_and(status in ('approved','reviewed')) then 'Reviewed'
           else 'Submitted' end as label
    from work where latest=1 group by enrollment_id,week_number
  ),
  progress as (
    select enrollment_id,jsonb_object_agg(week_number::text,label) as weekly,
      count(*) filter(where week_number between 1 and 4) as submitted,
      count(*) filter(where week_number between 1 and 4 and label in ('Reviewed','Approved')) as assessed
    from weeks group by enrollment_id
  ),
  payment_rows as (
    select p.id,p.created_at,p.amount_minor,p.currency,p.provider_reference,p.status as provider_status,p.review_status,p.review_notes,
       o.id as order_reference,a.id as application_id,a.legal_name as name,a.email,a.domain,a.batch,a.reference as application_reference,pr.student_id
    from public.payments p join filtered_apps a on a.id=p.application_id
    left join ssg_private.cashfree_orders o on o.payment_id=p.id
    left join public.profiles pr on pr.id=a.user_id
  ),
  records as (
    select e.id,e.created_at,'students-records' as section,
      jsonb_build_object('id',e.id,'name',e.name,'student_id',e.student_id,'email',e.email,'phone',e.phone,'batch',e.batch,'domain',e.domain,
        'week_1',coalesce(g.weekly->>'1','Not Submitted'),'week_2',coalesce(g.weekly->>'2','Not Submitted'),
        'week_3',coalesce(g.weekly->>'3','Not Submitted'),'week_4',coalesce(g.weekly->>'4','Not Submitted'),
        'submitted',coalesce(g.submitted,0),'assessed',coalesce(g.assessed,0),'payment',pr.provider_status,'status',e.status) as row_data
    from filtered_enroll e left join progress g on g.enrollment_id=e.id
    left join lateral (select provider_status from payment_rows p where p.application_id=e.application_id order by (provider_status='paid') desc,created_at desc limit 1) pr on true
    where p_section in ('students-records','weekly-tracking')
    union all
    select a.id,a.created_at,'applications',
      jsonb_build_object('id',a.id,'reference',a.reference,'name',a.legal_name,'email',a.email,'domain',a.domain,'batch',a.batch,'status',a.status,'source',a.intake_source)
      || case when detail=a.id then jsonb_build_object('linkedin',a.linkedin,'motivation',a.motivation,'phone',a.phone,'batch_id',a.batch_id,'internship_start',a.internship_start,
        'payments',coalesce((select jsonb_agg(to_jsonb(p)) from payment_rows p where p.application_id=a.id),'[]'::jsonb),
        'policies',coalesce((select jsonb_agg(jsonb_build_object('kind',v.kind,'version',v.version,'accepted_at',c.accepted_at))
           from public.policy_acceptances c join public.policy_versions v on v.id=c.policy_id where c.application_id=a.id),'[]'::jsonb))
        else '{}'::jsonb end
    from filtered_apps a where p_section in ('applications','enrollment')
    union all
    select p.id,p.created_at,'payments',to_jsonb(p) from payment_rows p where p_section='payments'
    union all
    select p.id,p.created_at,'candidates',jsonb_build_object('id',p.id,'name',p.display_name,'student_id',p.student_id,
      'email',u.email,'phone',p.phone,'city',p.city,'linkedin',p.linkedin,'github',p.github,'status',p.status,
      'batch',e.batch,'domain',e.domain,'start_date',e.start_date,'enrollment_id',e.id)
    from public.profiles p join auth.users u on u.id=p.id
    left join lateral(select * from filtered_enroll f where f.user_id=p.id order by f.created_at desc,f.id limit 1) e on true
    where p_section='candidates' and exists(select from public.user_roles r where r.user_id=p.id and r.role='student')
      and not exists(select from public.user_roles r where r.user_id=p.id and r.role<>'student')
      and ((filter_batch is null and filter_domain is null) or e.id is not null)
    union all
    select b.id,b.created_at,'batches',jsonb_build_object('id',b.id,'code',b.code,'opens_at',b.opens_at,'closes_at',b.closes_at,'starts_at',b.starts_at,
      'capacity',b.capacity,'published',b.published,'registration_mode',b.registration_mode)
    from public.batches b where p_section='batches' and (filter_batch is null or b.id=filter_batch)
    union all
    select a.id,a.created_at,'tasks',jsonb_build_object('id',a.id,'title',a.title,'week',m.week_number,'published_at',a.published_at,'batch',b.code,'domain',d.title)
    from public.assignments a join public.weekly_modules m on m.id=a.module_id join public.batches b on b.id=a.batch_id
      join public.internship_domains d on d.id=a.domain_id
    where p_section='tasks' and (filter_batch is null or a.batch_id=filter_batch) and (filter_domain is null or a.domain_id=filter_domain)
    union all
    select r.id,r.created_at,'resources',jsonb_build_object('id',r.id,'title',r.title,'category',r.category,'file_type',r.file_type,'published_at',r.published_at)
    from public.learning_resources r where p_section='resources' and (filter_batch is null or r.batch_id=filter_batch) and (filter_domain is null or r.domain_id=filter_domain)
    union all
    select s.id,s.created_at,'submissions',jsonb_build_object('id',s.id,'title',a.title,'week',m.week_number,'status',s.status,'student_id',e.student_id,
      'submitted_at',s.submitted_at,'attempt',s.attempt,'batch',e.batch,'domain',e.domain)
    from public.submissions s join filtered_enroll e on e.id=s.enrollment_id join public.assignments a on a.id=s.assignment_id
      join public.weekly_modules m on m.id=a.module_id where p_section='submissions' and s.status<>'draft'
    union all
    select i.id,i.created_at,'documents',jsonb_build_object('id',i.id,'document_number',i.document_number,'document_type',i.document_type,
      'name',i.recipient_display_name,'programme',i.programme_title,'status',i.status,'issued_on',i.issued_on)
    from public.issued_documents i where p_section='documents'
      and ((filter_batch is null and filter_domain is null) or exists(select from filtered_enroll e where e.id=i.enrollment_id))
    union all
    select a.id,a.created_at,'community-management',jsonb_build_object('id',a.id,'title',a.title,'published',a.published,'starts_at',a.starts_at,'ends_at',a.ends_at)
    from public.announcements a where p_section='community-management' and (filter_batch is null or a.batch_id=filter_batch)
    union all
    select n.id,n.created_at,'notifications',jsonb_build_object('id',n.id,'title',n.title,'kind',n.kind,'read_at',n.read_at,'created_at',n.created_at)
    from public.student_notifications n join filtered_enroll e on e.id=n.enrollment_id where p_section='notifications'
    union all
    select t.id,t.created_at,'support',jsonb_build_object('id',t.id,'reference',t.reference,'subject',t.subject,'category',t.category,'status',t.status,'created_at',t.created_at)
    from public.support_tickets t where p_section='support' and ((filter_batch is null and filter_domain is null) or exists(select from filtered_enroll e where e.id=t.enrollment_id))
    union all
    select j.id,j.created_at,'email-automation',jsonb_build_object('id',j.id,'application_reference',a.reference,'status',j.status,'attempts',j.attempts,'created_at',j.created_at)
    from ssg_private.onboarding_jobs j join filtered_apps a on a.id=j.application_id where p_section='email-automation'
    union all
    select d.id,d.created_at,'website-management',jsonb_build_object('id',d.id,'title',d.title,'category',d.category,'published',d.published,'enrollment_enabled',d.enrollment_enabled)
    from public.internship_domains d where p_section='website-management' and (filter_domain is null or d.id=filter_domain)
    union all
    select v.id,v.created_at,'policy-versions',jsonb_build_object('id',v.id,'kind',v.kind,'version',v.version,'published_at',v.published_at)
    from public.policy_versions v where p_section='website-management'
    union all
    select s.id,s.created_at,'settings',jsonb_build_object('id',s.id,'key',s.key,'updated_at',s.updated_at)
    from public.platform_settings s where p_section='settings'
  ),
  filtered as (
    select r.* from records r where (detail is null or r.id=detail)
      and (q='' or strpos(lower(concat_ws(' ',r.row_data->>'name',r.row_data->>'email',r.row_data->>'phone',r.row_data->>'student_id',
        r.row_data->>'title',r.row_data->>'reference',r.row_data->>'order_reference',r.row_data->>'provider_reference',r.row_data->>'subject')),q)>0)
      and (status_filter is null or status_filter in (r.row_data->>'status',r.row_data->>'provider_status',r.row_data->>'week_1',r.row_data->>'week_2',r.row_data->>'week_3',r.row_data->>'week_4'))
  )
  select jsonb_build_object('status','ok',
    'rows',coalesce((select jsonb_agg(f.row_data order by f.created_at desc,f.id) from
      (select * from filtered order by created_at desc,id offset start_row limit page_size) f),'[]'::jsonb),
    'total',(select count(*) from filtered),
    'batches',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'label',b.code) order by b.starts_at desc) from public.batches b),'[]'::jsonb),
    'domains',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'label',d.title) order by d.title) from public.internship_domains d),'[]'::jsonb),
    'metrics',case when p_section in ('overview','enrollment','payments') then jsonb_build_object(
      'registeredStudents',(select count(distinct user_id) from filtered_enroll),
      'existingCandidates',(select count(*) from filtered_apps where intake_source<>'cashfree'),
      'paidCandidates',(select count(distinct application_id) from payment_rows where provider_status='paid'),
      'activeCandidates',(select count(distinct user_id) from filtered_enroll where account_status='active' and status='active'),
      'approvedCompletions',(select count(*) from filtered_enroll e where 'approved'=
        (select c.status from public.completion_approvals c where c.enrollment_id=e.id order by created_at desc,id desc limit 1)),
      'assessedSubmissions',(select count(*) from work where latest=1 and status in ('approved','reviewed','revision_required','rejected')),
      'offerLetters',(select count(*) from public.issued_documents d join filtered_enroll e on e.id=d.enrollment_id where d.status='valid' and d.document_type='offer_letter'),
      'enrolledStudents',(select count(distinct user_id) from filtered_enroll where status in ('active','completed')),
      'withSubmissions',(select count(*) from progress where submitted>0),
      'fourWeeks',(select count(*) from progress where submitted=4),
      'awaitingReview',(select count(*) from work where latest=1 and status in ('submitted','resubmitted','under_review')),
      'paymentsAwaiting',(select count(*) from payment_rows where provider_status='paid' and review_status='pending'),
      'verifiedTotal',(select coalesce(sum(amount_minor),0) from payment_rows where provider_status='paid' and currency='INR'),
      'completionDocuments',(select count(*) from public.issued_documents d join filtered_enroll e on e.id=d.enrollment_id where d.status='valid' and d.document_type in ('certificate','completion_certificate','certificate_of_experience','recommendation_letter','letter_of_recommendation')),
      'registrations',(select count(*) from filtered_apps),
      'paymentPending',(select count(*) from filtered_apps a where a.status='submitted' and not exists(select from payment_rows p where p.application_id=a.id and p.provider_status='paid')),
      'awaitingApproval',(select count(*) from filtered_apps where status='reviewing'),
      'approvedEnrollments',(select count(*) from filtered_apps where status='approved'),
      'provisioning',(select count(*) from ssg_private.onboarding_jobs j join filtered_apps a on a.id=j.application_id where j.status in ('queued','processing')),
      'offerSent',(select count(*) from ssg_private.onboarding_jobs j join filtered_apps a on a.id=j.application_id where j.status='sent'),
      'failedJobs',(select count(*) from ssg_private.onboarding_jobs j join filtered_apps a on a.id=j.application_id where j.status='failed')
    ) else '{}'::jsonb end,
    'weekly',case when p_section='overview' then (select jsonb_agg(jsonb_build_object('week',g.week,
      'submitted',(select count(*) from weeks w where w.week_number=g.week),
      'assessed',(select count(*) from weeks w where w.week_number=g.week and w.label in ('Reviewed','Approved'))) order by g.week) from generate_series(1,4) g(week)) else '[]'::jsonb end,
    'register',case when p_section='overview' then coalesce((select jsonb_agg(to_jsonb(g)) from
      (select e.batch,e.domain,count(*) as enrolled from filtered_enroll e where e.status in ('active','completed') group by e.batch,e.domain order by e.batch,e.domain) g),'[]'::jsonb) else '[]'::jsonb end,
    'payments',case when p_section='overview' then coalesce((select jsonb_agg(to_jsonb(g)) from
      (select name,batch,domain,amount_minor,currency,provider_status,review_status from payment_rows order by created_at desc limit 10) g),'[]'::jsonb) else '[]'::jsonb end
  ) into result;
  return result;
end $$;
revoke all on function ssg_private.admin_read(text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.admin_read(text,jsonb) to authenticated;
create function public.ssg_admin_read(p_section text,p_filter jsonb) returns jsonb
language sql stable security invoker set search_path='' as $$ select ssg_private.admin_read(p_section,p_filter) $$;
revoke all on function public.ssg_admin_read(text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_admin_read(text,jsonb) to authenticated;
commit;
