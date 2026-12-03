begin;
create table ssg_private.completion_document_jobs (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null references public.enrollments(id),
 approval_id uuid not null references public.completion_approvals(id),
 actor_id uuid not null references public.profiles(id), kind text not null check(kind in ('experience_letter','letter_of_recommendation')),
 status text not null default 'queued' check(status in ('queued','processing','published','failed')),
 document_id uuid references public.issued_documents(id), lease uuid, lease_until timestamptz,
 attempts int not null default 0, error text, created_at timestamptz not null default now(),
 unique(approval_id,kind)
);
alter table ssg_private.completion_document_jobs enable row level security;
revoke all on ssg_private.completion_document_jobs from public,anon,authenticated;
create index completion_document_job_queue on ssg_private.completion_document_jobs(status,created_at);
alter table ssg_private.outgoing_mail add column source_key text unique;
create function ssg_private.queue_completion_document() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='approved' and exists(select from public.platform_settings where key='automation' and value->>'completion'='true') then
   insert into ssg_private.completion_document_jobs(enrollment_id,approval_id,actor_id,kind)
   select new.enrollment_id,new.id,new.approver_id,k from unnest(array['experience_letter','letter_of_recommendation']) k
   on conflict(approval_id,kind) do nothing;
 end if;
 return new;
end $$;
revoke all on function ssg_private.queue_completion_document() from public,anon,authenticated;
create trigger completion_document_after_approval after insert on public.completion_approvals for each row execute function ssg_private.queue_completion_document();

create function public.ssg_completion_worker(op text,v jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j ssg_private.completion_document_jobs; settings jsonb; ctx jsonb; output jsonb; row_doc public.issued_documents;
begin
 if (auth.jwt()->>'role') is distinct from 'service_role' then return '{"status":"denied"}'; end if;
 select value into settings from public.platform_settings where key='automation';
 if op='reminders' then
   if settings->>'paused'='true' or settings->>'assignment_email' is distinct from 'true' then return '{"status":"empty"}'; end if;
   insert into ssg_private.outgoing_mail(enroll_id,recipient,subject,body,trigger_source,created_by,source_key)
   select e.id,lower(u.email),'Upcoming assignment deadline | Skill Set Go Edutech',
     a.title||' is due '||to_char(a.due_at at time zone 'Asia/Kolkata','DD Mon YYYY, HH24:MI')||' IST. Open Tasks to review the details.',
     'automatic',staff.actor_id,'deadline:'||a.id||':'||e.id||':'||extract(epoch from a.due_at)::bigint
   from public.assignments a join public.weekly_modules m on m.id=a.module_id
    join public.enrollments e on (e.batch_id,e.domain_id)=(a.batch_id,a.domain_id)
    join public.profiles p on p.id=e.user_id join auth.users u on u.id=e.user_id
    join lateral(select l.actor_id from public.audit_logs l join public.user_roles r on r.user_id=l.actor_id
      where l.entity_id=a.id and l.action='academic.task' and r.role in ('administrator','super_admin','reviewer')
      order by l.created_at desc limit 1) staff on true
   where e.status='active' and p.status='active' and u.email_confirmed_at is not null and a.required and a.archived_at is null
   and a.published_at<=now() and m.published_at<=now() and a.due_at between now() and now()+interval '48 hours'
   and not exists(select from public.submission_summaries s where s.enrollment_id=e.id and s.assignment_id=a.id and s.submitted_at is not null and s.status<>'returned')
   and not exists(select from ssg_private.outgoing_mail om where om.source_key='deadline:'||a.id||':'||e.id||':'||extract(epoch from a.due_at)::bigint)
   order by a.due_at,e.id limit 100 on conflict(source_key) do nothing;
   return '{"status":"ok"}';
 elsif op='claim' then
   if settings->>'paused'='true' then return '{"status":"empty"}'; end if;
   select * into j from ssg_private.completion_document_jobs q
   where attempts<5 and (status='queued' or (status='processing' and lease_until<now()))
   order by q.created_at,q.id limit 1 for update skip locked;
   if not found then return '{"status":"empty"}'; end if;
   if ((select id from public.completion_approvals a where a.enrollment_id=j.enrollment_id order by a.created_at desc,a.id desc limit 1) is distinct from j.approval_id)
    or ssg_private.academic_completion(j.enrollment_id)->>'eligible' is distinct from 'true' then
    update ssg_private.completion_document_jobs set status='failed',error='completion' where id=j.id;
    return '{"status":"blocked"}';
   end if;
   output:=ssg_private.reserve_document(j.enrollment_id,j.kind,case j.kind when 'experience_letter' then 'Certificate of Experience' else 'Letter of Recommendation' end,j.actor_id,j.id);
   if output->>'status'<>'ok' then
     update ssg_private.completion_document_jobs set status='failed',error=output->>'status' where id=j.id;
     return '{"status":"blocked"}';
   end if;
   update ssg_private.completion_document_jobs set status='processing',lease=gen_random_uuid(),lease_until=now()+interval '3 minutes',
     attempts=attempts+1,document_id=(output->'document'->>'id')::uuid where id=j.id returning * into j;
   return output||jsonb_build_object('id',j.id,'lease',j.lease);
 elsif op in ('publish','error') then
   select * into j from ssg_private.completion_document_jobs where id=(v->>'id')::uuid and lease=(v->>'lease')::uuid and lease_until>now() for update;
   if not found then return '{"status":"lease"}'; end if;
   if op='error' then
     update ssg_private.completion_document_jobs set status='failed',error=left(v->>'error',100),lease=null,lease_until=null where id=j.id;
     return '{"status":"ok"}';
   end if;
   output:=ssg_private.publish_document(j.document_id,v->>'version',j.actor_id);
   if output->>'status'<>'ok' then return output; end if;
   update ssg_private.completion_document_jobs set status='published',lease=null,lease_until=null where id=j.id;
   if settings->>'certificate_email'='true' then
     select * into row_doc from public.issued_documents where id=j.document_id;
     ctx:=ssg_private.document_context(j.enrollment_id);
     if ctx->>'email' is not null then
       insert into ssg_private.outgoing_mail(enroll_id,recipient,subject,body,attachment_ids,trigger_source,created_by,source_key)
       values(j.enrollment_id,lower(ctx->>'email'),'Your internship credential | Skill Set Go Edutech',
         'Dear '||(ctx->>'student_name')||E',\n\nYour approved internship credential is attached and is available in your Certification tab.\n\nSkill Set Go Edutech',
         array[row_doc.id],'automatic',j.actor_id,'credential:'||row_doc.id) on conflict(source_key) do nothing;
     end if;
   end if;
   return '{"status":"ok"}';
 end if;
 return '{"status":"invalid"}';
end $$;
revoke all on function public.ssg_completion_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_completion_worker(text,jsonb) to service_role;

create function ssg_private.queue_support_email() returns trigger
language plpgsql security definer set search_path='' as $$
declare t public.support_tickets;
begin
 if new.author_role='staff' and not new.internal_only and
  exists(select from public.platform_settings where key='automation' and value->>'support_email'='true') then
   select * into t from public.support_tickets where id=new.ticket_id and enrollment_id is not null;
   if t.enrollment_id is not null then
      insert into ssg_private.outgoing_mail(enroll_id,recipient,subject,body,trigger_source,created_by,source_key)
      select t.enrollment_id,lower(u.email),'New support reply | Skill Set Go Edutech',
       'You have a new reply from Academy support. Sign in and open Support to read it. The reply is private.',
       'automatic',new.author_id,'support:'||new.id from auth.users u where u.id=t.user_id and u.email_confirmed_at is not null
       on conflict(source_key) do nothing;
   end if;
 end if;
 return new;
end $$;
revoke all on function ssg_private.queue_support_email() from public,anon,authenticated;
create trigger support_reply_email after insert on public.support_messages for each row execute function ssg_private.queue_support_email();
commit;
