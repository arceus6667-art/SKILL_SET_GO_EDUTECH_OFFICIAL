begin;
create table ssg_private.course_completion_emails (
 document_number text primary key references public.course_credentials(document_number),
 status text not null default 'queued' check(status in ('queued','processing','sent','needs_attention','cancelled')),
 template_version text not null default 'completion-v1',
 attempts integer not null default 0,
 claim_token uuid, claimed_at timestamptz, sent_at timestamptz,
 provider_message_id text, last_error text,
 created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp(),
 check(status <> 'sent' or (sent_at is not null and provider_message_id is not null))
);
alter table ssg_private.course_completion_emails enable row level security;
revoke all on ssg_private.course_completion_emails from public,anon,authenticated;
create index course_completion_emails_pending_idx on ssg_private.course_completion_emails(created_at) where status='queued';

create function ssg_private.queue_course_completion_email() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='valid' and ssg_private.course_complete(new.enrollment_id) and exists(
  select from public.course_enrollments e join public.courses c on c.id=e.course_id
  where e.id=new.enrollment_id and c.slug='power-bi-applied-analytics') then
  insert into ssg_private.course_completion_emails(document_number) values(new.document_number) on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function ssg_private.queue_course_completion_email() from public,anon,authenticated;
create trigger course_completion_email_issued after insert or update of status on public.course_credentials
for each row execute function ssg_private.queue_course_completion_email();

-- The worker is a tightly scoped server capability; it has no general service-role access.
create function ssg_private.course_completion_mail(p_secret text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare job ssg_private.course_completion_emails; credential public.course_credentials; recipient text; payload jsonb;
begin
 if p_secret is null or not exists(select from ssg_private.gateway_credentials where digest=pg_catalog.sha256(pg_catalog.convert_to(p_secret,'UTF8'))) then
  raise exception 'Verified server required.';
 end if;
 if p_action='claim' then
  -- A crashed sender may already have sent the message. Do not blindly retry it.
  update ssg_private.course_completion_emails set status='needs_attention',last_error='Delivery outcome unknown after interrupted sender; reconcile Gmail before retry.',updated_at=clock_timestamp()
  where status='processing' and claimed_at<clock_timestamp()-interval '10 minutes';
  select * into job from ssg_private.course_completion_emails
  where status='queued' and (p_data->>'document_number' is null or document_number=p_data->>'document_number')
  order by created_at for update skip locked limit 1;
  if not found then return jsonb_build_object('status','empty');end if;
  select * into credential from public.course_credentials where document_number=job.document_number;
  select u.email into recipient from public.course_enrollments e join auth.users u on u.id=e.user_id
   where e.id=credential.enrollment_id and e.status='active' and u.email_confirmed_at is not null;
  if credential.status<>'valid' or not coalesce(ssg_private.course_complete(credential.enrollment_id),false)
    or recipient is null then
   update ssg_private.course_completion_emails set status='cancelled',last_error='Credential or confirmed recipient is no longer eligible.',updated_at=clock_timestamp() where document_number=job.document_number;
   return jsonb_build_object('status','cancelled');
  end if;
  update ssg_private.course_completion_emails set status='processing',claim_token=gen_random_uuid(),claimed_at=clock_timestamp(),attempts=attempts+1,updated_at=clock_timestamp()
   where document_number=job.document_number returning * into job;
  payload:=to_jsonb(credential)||jsonb_build_object('issuer','Skill Set Go Edutech','programme','Power BI Applied Analytics','estimated_hours',28);
  return jsonb_build_object('status','claimed','claim_token',job.claim_token,'recipient',recipient,'credential',payload);
 end if;
 if p_action='finish' then
  select * into job from ssg_private.course_completion_emails where document_number=p_data->>'document_number' for update;
  if not found or job.claim_token::text is distinct from p_data->>'claim_token' then raise exception 'Invalid delivery claim.';end if;
  if job.status='sent' then return jsonb_build_object('status','sent');end if;
  if job.status<>'processing' then raise exception 'Delivery claim is not active.';end if;
  if p_data->>'outcome'='sent' then
   if length(coalesce(p_data->>'message_id','')) not between 1 and 250 then raise exception 'Provider message ID required.';end if;
   update ssg_private.course_completion_emails set status='sent',provider_message_id=p_data->>'message_id',sent_at=clock_timestamp(),last_error=null,updated_at=clock_timestamp() where document_number=job.document_number;
   insert into public.course_audit(enrollment_id,action,detail)
    select enrollment_id,'course.completion_email_sent',jsonb_build_object('document_number',job.document_number,'provider','gmail','template_version',job.template_version,'message_id',p_data->>'message_id')
    from public.course_credentials where document_number=job.document_number;
  elsif p_data->>'outcome'='not_sent' then
   update ssg_private.course_completion_emails set status='queued',last_error=left(coalesce(p_data->>'error','Sender did not send.'),500),claim_token=null,claimed_at=null,updated_at=clock_timestamp() where document_number=job.document_number;
  else
   update ssg_private.course_completion_emails set status='needs_attention',last_error=left(coalesce(p_data->>'error','Delivery outcome unknown; reconcile before retry.'),500),updated_at=clock_timestamp() where document_number=job.document_number;
  end if;
  return jsonb_build_object('status',(select status from ssg_private.course_completion_emails where document_number=job.document_number));
 end if;
 raise exception 'Unsupported delivery action.';
end $$;
revoke all on function ssg_private.course_completion_mail(text,text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.course_completion_mail(text,text,jsonb) to anon;
create function public.ssg_course_completion_mail(p_secret text,p_action text,p_data jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$select ssg_private.course_completion_mail(p_secret,p_action,p_data)$$;
revoke all on function public.ssg_course_completion_mail(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_course_completion_mail(text,text,jsonb) to anon;

insert into ssg_private.course_completion_emails(document_number)
select c.document_number from public.course_credentials c join public.course_enrollments e on e.id=c.enrollment_id
join public.courses course on course.id=e.course_id
where course.slug='power-bi-applied-analytics' and c.status='valid' and ssg_private.course_complete(c.enrollment_id)
on conflict do nothing;
commit;
