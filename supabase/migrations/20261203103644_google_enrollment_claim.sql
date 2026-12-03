alter table ssg_private.onboarding_jobs drop constraint onboarding_jobs_status_check;
alter table ssg_private.onboarding_jobs add constraint onboarding_jobs_status_check check(status in ('queued','processing','failed','sent','access_ready'));

create function public.ssg_claim_google_enrollment() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  candidate auth.users;
  application public.applications;
  profile public.profiles;
  program public.batches;
  enrollment public.enrollments;
  settled_payment uuid;
  login_id text;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  select u.* into candidate from auth.users u
  where u.id=auth.uid() and u.deleted_at is null and u.email_confirmed_at is not null
    and exists (select from auth.identities i where i.user_id=u.id and i.provider='google');
  if not found then return '{"status":"identity"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended(candidate.id::text,0));
  if exists (select from public.user_roles r where r.user_id=candidate.id and r.role<>'student') then
    return '{"status":"identity"}';
  end if;
  select p.* into profile from public.profiles p where p.id=candidate.id;
  if profile.status='suspended' then return '{"status":"identity"}'; end if;

  select a.* into application from public.applications a
  where a.email=lower(candidate.email) and (a.user_id is null or a.user_id=candidate.id)
    and ssg_private.paid_approval(a.id)
    and not exists (select from public.enrollments e where e.application_id=a.id and e.user_id=candidate.id and e.status in ('active','completed'))
  order by a.updated_at desc,a.id limit 1 for update of a;
  if not found then
    if profile.status='active' and profile.student_id is not null
      and exists (select from public.enrollments e where e.user_id=candidate.id and e.status in ('active','completed'))
      and exists (select from public.user_roles r where r.user_id=candidate.id and r.role='student') then
      return jsonb_build_object('status','ok','login_id',profile.student_id,'needs_password',coalesce(candidate.encrypted_password,'')='');
    end if;
    return '{"status":"pending"}';
  end if;
  select b.* into strict program from public.batches b where b.id=application.batch_id for update;
  select e.* into enrollment from public.enrollments e where e.user_id=candidate.id and e.batch_id=program.id for update;
  if found and (enrollment.application_id is distinct from application.id or enrollment.domain_id<>application.domain_id or enrollment.status not in ('active','completed')) then
    return '{"status":"conflict"}';
  end if;
  insert into public.profiles(id,display_name,status,phone,linkedin)
    values(candidate.id,application.legal_name,'active',application.phone,application.linkedin) on conflict(id) do nothing;
  select p.* into strict profile from public.profiles p where p.id=candidate.id for update;
  if profile.status='suspended' or exists (select from public.user_roles r where r.user_id=candidate.id and r.role<>'student') then
    return '{"status":"identity"}';
  end if;
  login_id:=profile.student_id;
  if login_id is null then
    for attempt in 1..20 loop
      select string_agg(substr(alphabet,1+floor(random()*length(alphabet))::int,1),'') into login_id from generate_series(1,6);
      begin
        update public.profiles set student_id=login_id,status='active',updated_at=now() where id=candidate.id;
        exit;
      exception when unique_violation then
        if attempt=20 then raise; end if;
      end;
    end loop;
  elsif profile.status='pending' then
    update public.profiles set status='active',updated_at=now() where id=candidate.id;
  end if;
  insert into public.user_roles(user_id,role) values(candidate.id,'student') on conflict(user_id,role) do nothing;
  if enrollment.id is null then
    insert into public.enrollments(user_id,application_id,batch_id,domain_id,status,start_date,completion_pass_percent)
    values(candidate.id,application.id,program.id,application.domain_id,'active',coalesce(application.internship_start,(program.starts_at at time zone 'Asia/Kolkata')::date),program.pass_percent)
    returning * into enrollment;
    insert into public.student_notifications(enrollment_id,kind,title) values(enrollment.id,'enrollment_approved','Your enrollment is approved');
  end if;
  update public.applications set user_id=candidate.id,updated_at=now() where id=application.id;
  select p.id into settled_payment from public.payments p where p.application_id=application.id and p.status='paid' and p.review_status='verified' limit 1;
  insert into public.document_entitlements(enrollment_id,document_type,source,payment_id)
    select enrollment.id,k,'enrollment',settled_payment from unnest(array['offer_letter','experience_letter','letter_of_recommendation']) k
    on conflict(enrollment_id,document_type) do nothing;
  update ssg_private.onboarding_jobs set enrollment_id=enrollment.id,status='access_ready',lease=null,lease_until=null,last_error=null,updated_at=now() where application_id=application.id and status<>'sent';
  return jsonb_build_object('status','ok','login_id',login_id,'needs_password',coalesce(candidate.encrypted_password,'')='');
end $$;
revoke all on function public.ssg_claim_google_enrollment() from public,anon;
grant execute on function public.ssg_claim_google_enrollment() to authenticated;
