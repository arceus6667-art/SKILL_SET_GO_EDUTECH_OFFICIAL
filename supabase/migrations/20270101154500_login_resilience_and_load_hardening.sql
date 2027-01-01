begin;

-- 1. Remove unnecessary FOR UPDATE row lock from read-only course_registration('state') calls.
-- Locks course_enrollments only during 'complete' writes, preventing lock contention across
-- concurrent tabs, middleware, layout, and /api/navigation checks.
create or replace function ssg_private.course_registration_before_profile_gate(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.course_enrollments; profile public.profiles; name text; phone text; country text; institution text; degree text; specialization text; academic_year text; linkedin text; policies uuid[]; supplied uuid[];
begin
 if not coalesce(ssg_private.course_identity(),false) then raise exception 'Continue with Google to complete course registration.'; end if;
 if exists(select from public.user_roles where user_id=auth.uid() and role<>'student') then raise exception 'Staff accounts use their existing workspace.'; end if;
 if p_action='state' then
  select * into e from public.course_enrollments where user_id=auth.uid() and course_id=(select id from public.courses where slug='power-bi-applied-analytics') and status='active';
  if not found then raise exception 'Course enrollment is required.'; end if;
  select * into profile from public.profiles where id=auth.uid();
  return jsonb_build_object('enrollment_id',e.id,'enrollment_status','approved','issued_name_locked',exists(select from public.course_credentials where enrollment_id=e.id),'completed',e.registration_completed_at is not null,'name',e.certificate_name,'email',(select email from auth.users where id=auth.uid()),
   'profile',jsonb_build_object('phone',profile.phone,'country',profile.country,'institution',profile.institution,'degree',profile.degree,'specialization',profile.specialization,'academic_year',profile.academic_year,'linkedin',profile.linkedin),
   'policies',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'version',version,'published_at',published_at) order by kind) from public.policy_versions where published_at<=now()),'[]'));
 end if;
 select * into e from public.course_enrollments where user_id=auth.uid() and course_id=(select id from public.courses where slug='power-bi-applied-analytics') and status='active' for update;
 if not found then raise exception 'Course enrollment is required.'; end if;
 if p_action<>'complete' or length(p_data::text)>12000 then raise exception 'Invalid course registration.'; end if;
 name:=normalize(btrim(coalesce(p_data->>'name','')),NFC);
 phone:=btrim(coalesce(p_data->>'phone',''));
 country:=btrim(coalesce(p_data->>'country','')); institution:=btrim(coalesce(p_data->>'institution',''));
 degree:=btrim(coalesce(p_data->>'degree','')); specialization:=btrim(coalesce(p_data->>'specialization',''));
 academic_year:=btrim(coalesce(p_data->>'academic_year','')); linkedin:=nullif(btrim(coalesce(p_data->>'linkedin','')),'');
 if length(name) not between 2 and 160 or name ~ '[[:cntrl:]]' or phone !~ '^[0-9]{10}$'
  or length(country) not between 2 and 80 or length(institution) not between 2 and 180
  or length(degree) not between 2 and 120 or length(specialization) not between 2 and 120
  or length(academic_year) not between 1 and 40
  or (country||institution||degree||specialization||academic_year) ~ '[[:cntrl:]]'
  or (linkedin is not null and (length(linkedin)>1000 or linkedin !~ '^https://(www[.])?linkedin[.]com/in/[A-Za-z0-9_%.-]+/?$')) then
  raise exception 'Check your official name, 10-digit phone number and required registration details.';
 end if;
 if exists(select from public.course_credentials where enrollment_id=e.id and certificate_name is distinct from name) then raise exception 'Contact staff to correct an issued certificate name.'; end if;
 if p_data->>'accepted' is distinct from 'true' then raise exception 'Accept the listed policy versions to continue.'; end if;
 lock table public.policy_versions in share mode;
 select array_agg(id order by id) into policies from public.policy_versions where published_at<=now();
 select array_agg(value::uuid order by value::uuid) into supplied from jsonb_array_elements_text(p_data->'policy_ids');
 if coalesce(cardinality(policies),0)<>3 or supplied is distinct from policies then raise exception 'Policy versions changed. Review the current policies and accept them again.'; end if;
 insert into public.profiles(id,display_name,status,phone,country,institution,degree,specialization,academic_year,linkedin)
 values(auth.uid(),left(name,140),'active',phone,country,institution,degree,specialization,academic_year,linkedin)
 on conflict(id) do update set status=case when public.profiles.status='pending' then 'active' else public.profiles.status end,display_name=case when public.profiles.status='pending' then excluded.display_name else public.profiles.display_name end,phone=excluded.phone,country=excluded.country,institution=excluded.institution,degree=excluded.degree,specialization=excluded.specialization,academic_year=excluded.academic_year,linkedin=excluded.linkedin,updated_at=now();
 update public.course_enrollments set certificate_name=name,name_confirmed_at=coalesce(name_confirmed_at,now()),registration_completed_at=coalesce(registration_completed_at,now()),updated_at=now() where id=e.id;
 insert into public.course_policy_acceptances(enrollment_id,policy_id) select e.id,unnest(policies) on conflict do nothing;
 insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),e.id,'course.registration_completed',jsonb_build_object('policy_ids',to_jsonb(policies)));
 return '{"ok":true,"completed":true}';
end $$;
revoke all on function ssg_private.course_registration_before_profile_gate(text,jsonb) from public,anon,authenticated;

-- 2. Raise per-IP login rate limits for shared campus Wi-Fi / NAT classrooms while preserving
-- abuse protection on password, OTP, contact, and application actions.
create or replace function ssg_private.dispatch(p_secret text,p_bucket text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 b public.batches;
 d public.internship_domains;
 issue public.issued_documents;
 candidate uuid;
 app_ref uuid;
 ids uuid[];
 submitted_ids uuid[];
 address text := lower(trim(coalesce(p_data->>'email','')));
 supplied text := trim(coalesce(p_data->>'value',''));
 max_hits integer := case p_action
  when 'contact' then 4
  when 'apply' then 5
  when 'lookup_id' then 30
  when 'status' then 60
  when 'auth' then 30
  when 'auth_oauth' then 120
  else 24
 end;
begin
 if length(p_bucket) <> 64 or not ssg_private.gateway(p_secret,p_action||':'||p_bucket,max_hits) then return '{"status":"limited"}'; end if;
 case p_action
 when 'auth', 'auth_oauth' then
    return '{"status":"ok"}';
 when 'lookup_id' then
    select u.email into address from public.profiles p join auth.users u on u.id=p.id where p.student_id=upper(supplied) and p.status='active';
    return jsonb_build_object('status','ok','email',address);
 when 'status' then
    select a.id into candidate from public.applications a join auth.users u on lower(u.email)=a.email
     where u.id=(p_data->>'user_id')::uuid and u.email_confirmed_at is not null and a.status in ('submitted','reviewing','approved') limit 1;
    return jsonb_build_object('status',case when candidate is null then 'none' else 'pending' end);
 when 'verify' then
    select * into issue from public.issued_documents i
     where i.status <> 'draft' and (i.document_number=upper(supplied) or i.verification_token=case when supplied ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then supplied::uuid end) limit 1;
    if not found then return '{"status":"not_found"}'; end if;
    return jsonb_build_object('status',case when issue.status='revoked' then 'revoked' when issue.expires_on < (now() at time zone 'Asia/Kolkata')::date then 'expired' else 'valid' end,'name',issue.recipient_display_name,'document_type',issue.document_type,'programme',issue.programme_title,'document_number',issue.document_number,'issued_on',issue.issued_on);
 when 'contact' then
    insert into public.support_tickets(email,subject,category,message) values(address,p_data->>'subject',p_data->>'category',p_data->>'message') returning id into candidate;
    insert into public.audit_logs(action,entity_id) values('support.received',candidate);
    return '{"status":"ok"}';
 when 'apply' then
    select * into b from public.batches where code=p_data->>'batch' and published for update;
    if not found or b.registration_mode <> 'internal' or clock_timestamp() < b.opens_at or clock_timestamp() >= b.closes_at then return '{"status":"closed"}'; end if;
    select * into d from public.internship_domains where slug=p_data->>'domain' and published and enrollment_enabled;
    if not found then return '{"status":"closed"}'; end if;
    select array_agg(id order by id) into ids from public.policy_versions where published_at <= now();
    select array_agg(value::uuid order by value::uuid) into submitted_ids from jsonb_array_elements_text(p_data->'policies');
    if coalesce(cardinality(ids),0) <> 3 or ids is distinct from submitted_ids then return '{"status":"policies"}'; end if;
    if exists(select from public.applications where batch_id=b.id and email=address) then return '{"status":"duplicate"}'; end if;
    if (select count(*) from public.applications where batch_id=b.id and status not in ('declined','withdrawn')) >= b.capacity then return '{"status":"full"}'; end if;
    if exists(select from public.platform_settings where key='linkedin_required' and value='true'::jsonb) and nullif(p_data->>'linkedin','') is null then return '{"status":"linkedin"}'; end if;
    insert into public.applications(batch_id,domain_id,legal_name,email,phone,country,institution,degree,academic_year,linkedin)
    values(b.id,d.id,p_data->>'legal_name',address,p_data->>'phone',p_data->>'country',p_data->>'institution',p_data->>'degree',p_data->>'academic_year',nullif(p_data->>'linkedin',''))
    returning id,reference into candidate,app_ref;
    insert into public.policy_acceptances(application_id,policy_id) select candidate,unnest(ids);
    insert into public.audit_logs(action,entity_id) values('application.received',candidate);
    return jsonb_build_object('status','ok','reference',app_ref);
 when 'requirements' then
    return jsonb_build_object('status','ok','linkedin_required',exists(select from public.platform_settings where key='linkedin_required' and value='true'::jsonb));
 else return '{"status":"unavailable"}';
 end case;
end $$;
revoke all on function ssg_private.dispatch(text,text,text,jsonb) from public, anon, authenticated;
grant execute on function ssg_private.dispatch(text,text,text,jsonb) to anon;

commit;
