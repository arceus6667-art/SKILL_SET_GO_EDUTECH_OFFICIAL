begin;
create function ssg_private.staff_inbox_allowed() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(ssg_private.admin_role() in ('administrator','super_admin','support_staff'),false)
$$;
revoke all on function ssg_private.staff_inbox_allowed() from public,anon,authenticated;

alter table public.support_tickets
 add column assigned_staff_id uuid references public.profiles(id),
 add column priority text not null default 'normal' check(priority in ('low','normal','high','urgent')),
 add column staff_seen_through timestamptz;
alter table public.student_notifications add column campaign_id uuid, add column cta text, add column floating boolean not null default false;
create table ssg_private.notification_campaigns (
 id uuid primary key default gen_random_uuid(), title text not null, body text not null, cta text,
 audience text not null check(audience in ('all','domain','batch','student','group')), targets uuid[] not null default '{}',
 starts_at timestamptz not null, ends_at timestamptz, floating boolean not null default false, archived_at timestamptz,
 actor_id uuid not null references public.profiles(id), created_at timestamptz not null default now(),
 check(ends_at is null or ends_at>starts_at)
);
alter table ssg_private.notification_campaigns enable row level security;
revoke all on ssg_private.notification_campaigns from public,anon,authenticated;
alter table public.student_notifications add foreign key(campaign_id) references ssg_private.notification_campaigns(id);
create unique index student_campaign_notification_idx on public.student_notifications(enrollment_id,campaign_id);
create index notification_campaign_window_idx on ssg_private.notification_campaigns(starts_at,ends_at) where archived_at is null;
create index support_assigned_staff_idx on public.support_tickets(assigned_staff_id);

create function ssg_private.academic_completion(enrollment uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 with info as (select e.*,b.pass_percent,b.completion_credentials,a.intake_source from public.enrollments e join public.batches b on b.id=e.batch_id
 left join public.applications a on e.application_id=a.id where e.id=enrollment),
 tasks as (
 select a.id,m.week_number,s.status,s.submitted_at,r.marks,r.max_marks
 from info e join public.assignments a on (a.batch_id,a.domain_id)=(e.batch_id,e.domain_id)
 join public.weekly_modules m on m.id=a.module_id
 left join lateral(select * from public.submissions s where s.enrollment_id=e.id and s.assignment_id=a.id and s.status<>'draft' order by s.attempt desc limit 1) s on true
 left join lateral(select * from public.submission_reviews r where r.submission_id=s.id order by r.reviewed_at desc,r.id desc limit 1) r on true
 where a.required and m.required and m.published_at<=now() and a.published_at<=now() and a.archived_at is null),
 weeks as (select week_number,count(*) required,count(*) filter(where submitted_at is not null and status<>'withdrawn') submitted,
 count(*) filter(where status in ('reviewed','approved','revision_required','rejected') and marks is not null) assessed,
 count(*) filter(where status='approved') approved,sum(marks) marks,sum(max_marks) max_marks,
 count(*) filter(where status='revision_required') revisions from tasks group by week_number),
 totals as (select count(*) required,count(*) filter(where tasks.submitted_at is not null and tasks.status<>'withdrawn') submitted,
 count(*) filter(where tasks.status in ('reviewed','approved','revision_required','rejected') and tasks.marks is not null) reviewed,
 count(*) filter(where tasks.status='approved') approved,count(*) filter(where tasks.status='revision_required') revisions,
 sum(tasks.marks) marks,sum(tasks.max_marks) max_marks,count(distinct tasks.week_number) required_weeks,
 bool_and(coalesce(tasks.status='approved' and tasks.marks*100>=coalesce(e.completion_pass_percent,e.pass_percent)*tasks.max_marks,false)) academic
 from tasks cross join info e),
 flags as (select coalesce(e.completion_pass_percent,e.pass_percent) threshold,e.completion_credentials,
 case when e.intake_source='cashfree' then exists(select from public.payments p join ssg_private.cashfree_orders o on p.id=o.payment_id
 join ssg_private.cashfree_events x on x.order_id=o.id and x.provider_payment_id=p.provider_reference
 where p.application_id=e.application_id and p.status='paid' and p.review_status='verified' and o.status='paid' and x.status='paid')
 else true end payment_ok,coalesce(e.intake_source,'legacy') source from info e)
 select jsonb_build_object('required',t.required,'submitted',t.submitted,'reviewed',t.reviewed,'approved',t.approved,'revisions',t.revisions,
 'marks',t.marks,'max_marks',t.max_marks,'threshold',f.threshold,'payment_ok',f.payment_ok,'source',f.source,
 'eligible',coalesce(t.required_weeks>=4 and t.academic and f.threshold is not null and f.payment_ok,false),
 'approval',(select a.status from public.completion_approvals a where a.enrollment_id=enrollment order by a.created_at desc,a.id desc limit 1),
 'weeks',coalesce((select jsonb_object_agg(w.week_number::text,to_jsonb(w)) from weeks w),'{}'),
 'entitlements',coalesce((select jsonb_agg(jsonb_build_object('type',d.document_type,'status',d.status))
   from public.document_entitlements d where d.enrollment_id=enrollment),'[]'),'configured_credentials',f.completion_credentials)
 from totals t cross join flags f
$$;
revoke all on function ssg_private.academic_completion(uuid) from public,anon,authenticated;

create function ssg_private.academic_assess(op text,v jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target uuid:=(v->>'id')::uuid; staff text:=ssg_private.admin_role();
 s public.submissions; a public.assignments; e public.enrollments; marks numeric:=(v->>'marks')::numeric;
 outcome text:=v->>'outcome'; feedback text:=left(trim(coalesce(v->>'feedback','')),4000);
 progress jsonb; k text; paid_id uuid;
begin
 if not ssg_private.academic_staff() then return '{"status":"denied"}'; end if;
 if op='review' then
   select e0.* into e from public.enrollments e0 join public.submissions su on su.enrollment_id=e0.id where su.id=target for update of e0;
   select * into s from public.submissions where id=target for update;
   select * into a from public.assignments where id=s.assignment_id for share;
   if s.id is null or e.id is null or a.id is null or s.status not in ('submitted','resubmitted','under_review','reviewed')
     or (s.status='reviewed' and outcome<>'approved')
     or exists(select from public.submissions newer where newer.assignment_id=s.assignment_id and newer.enrollment_id=s.enrollment_id and newer.attempt>s.attempt)
     then return '{"status":"locked"}'; end if;
   if outcome is null or outcome not in ('reviewed','approved','revision_required') or marks is null or marks<0 or marks>a.max_marks
      or (outcome='revision_required' and length(feedback)<2) then return '{"status":"invalid"}'; end if;
   if exists(select from public.completion_approvals ca where ca.enrollment_id=e.id
      and ca.id=(select x.id from public.completion_approvals x where x.enrollment_id=e.id order by x.created_at desc,x.id desc limit 1)
      and ca.status='approved') then return '{"status":"locked"}'; end if;
   insert into public.submission_reviews(submission_id,reviewer_id,status,marks,max_marks,feedback,requirements)
     values(s.id,auth.uid(),outcome,marks,a.max_marks,feedback,case when outcome='revision_required' then feedback end);
   update public.submissions set status=outcome,updated_at=now() where id=s.id;
   insert into public.submission_summaries(enrollment_id,assignment_id,status,submitted_at)
    values(e.id,a.id,case when outcome='revision_required' then 'returned' else 'assessed' end,s.submitted_at)
    on conflict(enrollment_id,assignment_id) do update set status=excluded.status,updated_at=now();
   insert into public.student_notifications(enrollment_id,assignment_id,kind,title,body) values(e.id,a.id,'assessment_feedback',
      case when outcome='revision_required' then 'Revision requested' else 'Assessment published' end,a.title);
 elsif op='complete' then
   if staff not in ('administrator','super_admin') then return '{"status":"denied"}'; end if;
   select * into e from public.enrollments where id=target and status in ('active','completed') for update;
   if e.id is null then return '{"status":"missing"}'; end if;
   progress:=ssg_private.academic_completion(e.id);
   if progress->>'approval'='approved' then return '{"status":"ok"}'; end if;
   if progress->>'eligible' is distinct from 'true' then return '{"status":"requirements"}'; end if;
   update public.enrollments set completion_pass_percent=(progress->>'threshold')::numeric,status='completed',updated_at=now() where id=e.id;
   insert into public.completion_approvals(enrollment_id,approver_id,status,threshold) values(e.id,auth.uid(),'approved',(progress->>'threshold')::numeric);
   select p.id into paid_id from public.payments p where p.application_id=e.application_id and p.status='paid' and p.review_status='verified' order by p.created_at desc limit 1;
   for k in select jsonb_array_elements_text(progress->'configured_credentials') loop
     insert into public.document_entitlements(enrollment_id,document_type,source,payment_id)
       values(e.id,k,'enrollment',paid_id) on conflict(enrollment_id,document_type) do nothing;
   end loop;
   insert into public.student_notifications(enrollment_id,kind,title) values(e.id,'announcement','Internship completion approved');
 else return '{"status":"invalid"}'; end if;
 insert into public.audit_logs(actor_id,action,entity_id) values(auth.uid(),'academic.'||op,target);
 return '{"status":"ok"}';
end $$;
revoke all on function ssg_private.academic_assess(text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.academic_assess(text,jsonb) to authenticated;
create function public.ssg_academic_assess(op text,v jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select ssg_private.academic_assess(op,v) $$;
revoke all on function public.ssg_academic_assess(text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_academic_assess(text,jsonb) to authenticated;

create function ssg_private.academic_inbox(op text,v jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare staff text:=ssg_private.admin_role(); target uuid:=(v->>'id')::uuid; ticket public.support_tickets;
 body text:=trim(coalesce(v->>'message','')); heading text:=trim(coalesce(v->>'title','')); cta_url text:=nullif(v->>'cta','');
 audience_type text:=v->>'audience'; target_ids uuid[]; assigned uuid:=(v->>'assigned')::uuid;
begin
 if not ssg_private.staff_inbox_allowed() then return '{"status":"denied"}'; end if;
 if op in ('reply','note','ticket','seen') then
   select * into ticket from public.support_tickets where id=target for update;
   if not found then return '{"status":"missing"}'; end if;
   if op='seen' then
     update public.support_tickets set staff_seen_through=now() where id=target;
   elsif op='ticket' then
     if v->>'state' not in ('open','in_progress','awaiting_student','resolved','closed') or v->>'priority' not in ('low','normal','high','urgent') then return '{"status":"invalid"}'; end if;
     if assigned is not null and not exists(select from public.profiles p join public.user_roles r on r.user_id=p.id
       where p.id=assigned and p.status='active' and r.role in ('administrator','super_admin','support_staff')) then return '{"status":"invalid"}'; end if;
     update public.support_tickets set status=v->>'state',priority=v->>'priority',assigned_staff_id=assigned,updated_at=now() where id=target;
   else
     if length(body) not between 2 and 2500 then return '{"status":"invalid"}'; end if;
     if op='reply' and (ticket.status in ('resolved','closed') or ticket.enrollment_id is null or ticket.user_id is null)
       then return '{"status":"locked"}'; end if;
     insert into public.support_messages(ticket_id,author_id,author_role,body,internal_only)
       values(target,auth.uid(),'staff',body,op='note');
     if op='reply' then
       update public.support_tickets set status='awaiting_student',updated_at=now(),staff_seen_through=now() where id=target;
       insert into public.student_notifications(enrollment_id,kind,title,body) values(ticket.enrollment_id,'support_reply','Academy support replied',ticket.subject);
     end if;
   end if;
 elsif op='campaign' then
   if staff='support_staff' then return '{"status":"denied"}'; end if;
   if length(heading) not between 2 and 160 or length(body) not between 2 and 800 or audience_type not in ('all','domain','batch','student','group')
     or (cta_url is not null and (length(cta_url)>600 or cta_url !~ '^https://[^/[:space:]@]+(/[^[:space:]]*)?$')) then return '{"status":"invalid"}'; end if;
   select coalesce(array_agg(distinct x::uuid),'{}') into target_ids from jsonb_array_elements_text(coalesce(v->'targets','[]')) t(x);
   if (audience_type='all' and cardinality(target_ids)<>0)
     or (audience_type in ('domain','batch','student') and cardinality(target_ids)<>1)
     or (audience_type='group' and cardinality(target_ids) not between 1 and 250)
     or (audience_type in ('student','group') and cardinality(target_ids)<>(select count(distinct e.user_id) from public.enrollments e where e.user_id=any(target_ids) and e.status in ('active','completed')))
     or (audience_type='domain' and not exists(select from public.internship_domains where id=any(target_ids)))
     or (audience_type='batch' and not exists(select from public.batches where id=any(target_ids))) then return '{"status":"invalid"}'; end if;
   insert into ssg_private.notification_campaigns(title,body,cta,audience,targets,starts_at,ends_at,floating,actor_id)
   values(heading,body,cta_url,audience_type,target_ids,coalesce((v->>'starts')::timestamptz,now()),(v->>'ends')::timestamptz,v->>'floating'='yes',auth.uid()) returning id into target;
 elsif op='archive_campaign' then
   if staff='support_staff' then return '{"status":"denied"}'; end if;
   update ssg_private.notification_campaigns set archived_at=coalesce(archived_at,now()) where id=target;
   if not found then return '{"status":"missing"}'; end if;
 else return '{"status":"invalid"}'; end if;
 insert into public.audit_logs(actor_id,action,entity_id) values(auth.uid(),'academic.'||op,target);
 return '{"status":"ok"}';
end $$;
revoke all on function ssg_private.academic_inbox(text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.academic_inbox(text,jsonb) to authenticated;
create function public.ssg_academic_inbox(op text,v jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select ssg_private.academic_inbox(op,v) $$;
revoke all on function public.ssg_academic_inbox(text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_academic_inbox(text,jsonb) to authenticated;

create function ssg_private.active_campaign(id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select id is null or exists(select from ssg_private.notification_campaigns c where c.id=$1 and c.archived_at is null
 and c.starts_at<=now() and (c.ends_at is null or c.ends_at>now()))
$$;
revoke all on function ssg_private.active_campaign(uuid) from public,anon,authenticated;
grant execute on function ssg_private.active_campaign(uuid) to authenticated;
create policy academic_campaign_window on public.student_notifications as restrictive for select to authenticated using(ssg_private.active_campaign(campaign_id));

create function ssg_private.deliver_campaigns(enrollment uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into public.student_notifications(enrollment_id,campaign_id,kind,title,body,cta,floating,created_at)
 select e.id,c.id,'announcement',c.title,c.body,c.cta,c.floating,c.starts_at
 from public.enrollments e join ssg_private.student_enrollments() own on own.id=e.id
 cross join ssg_private.notification_campaigns c where e.id=enrollment and c.archived_at is null and c.starts_at<=now()
 and (c.ends_at is null or c.ends_at>now()) and (c.audience='all' or (c.audience='domain' and e.domain_id=any(c.targets))
 or (c.audience='batch' and e.batch_id=any(c.targets)) or (c.audience in ('student','group') and e.user_id=any(c.targets)))
 on conflict(enrollment_id,campaign_id) do nothing;
end $$;
revoke all on function ssg_private.deliver_campaigns(uuid) from public,anon,authenticated;
grant execute on function ssg_private.deliver_campaigns(uuid) to authenticated;
create function public.ssg_deliver_campaigns(enrollment uuid) returns void language sql security invoker set search_path='' as $$
 select ssg_private.deliver_campaigns(enrollment)
$$;
revoke all on function public.ssg_deliver_campaigns(uuid) from public,anon,authenticated;
grant execute on function public.ssg_deliver_campaigns(uuid) to authenticated;
commit;
