begin;
create schema ssg_private;
revoke all on schema ssg_private from public, anon, authenticated;

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 student_id text unique check (student_id is null or student_id ~ '^[A-Z0-9-]{4,32}$'),
 display_name text not null check (length(display_name) between 2 and 140),
 status text not null default 'pending' check (status in ('pending','active','suspended')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.user_roles (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 role text not null check (role in ('student','administrator','reviewer')),
 created_at timestamptz not null default now(), unique(user_id,role)
);
create table public.internship_domains (
 id uuid primary key default gen_random_uuid(), slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 title text not null, category text not null, summary text not null, duration text not null, delivery text not null,
 enrollment_enabled boolean not null default false, published boolean not null default false,
 overview text, objectives text[], eligibility text, prerequisites text, roadmap jsonb, project text,
 resources jsonb, benefits text[], fee_minor integer check (fee_minor >= 0), currency text default 'INR',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (roadmap is null or (jsonb_typeof(roadmap) = 'array' and jsonb_array_length(roadmap) = 4))
);
create table public.courses (
 id uuid primary key default gen_random_uuid(), slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 title text not null, summary text not null, description text, difficulty text not null,
 availability text, status text not null default 'draft' check (status in ('draft','coming_soon','published','archived')),
 approved_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.batches (
 id uuid primary key default gen_random_uuid(), code text not null unique,
 starts_at timestamptz not null, opens_at timestamptz not null, closes_at timestamptz not null,
 capacity integer check(capacity > 0), published boolean not null default false,
 registration_mode text not null default 'closed' check (registration_mode in ('internal','external','closed')),
 external_url text, announcement_enabled boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (opens_at < closes_at and closes_at <= starts_at),
 check (registration_mode <> 'internal' or capacity is not null),
 check (registration_mode <> 'external' or coalesce(external_url,'') ~ '^https://(docs[.]google[.]com/forms/|forms[.]gle/)')
);
create table public.applications (
 id uuid primary key default gen_random_uuid(), reference uuid not null default gen_random_uuid() unique,
 user_id uuid references auth.users(id) on delete set null, batch_id uuid not null references public.batches(id),
 domain_id uuid not null references public.internship_domains(id),
 legal_name text not null, email text not null check (email = lower(email)), phone text not null,
 country text not null, institution text not null, degree text not null, academic_year text not null, linkedin text,
 status text not null default 'submitted' check (status in ('submitted','reviewing','approved','declined','withdrawn')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(batch_id,email)
);
create index applications_email_idx on public.applications(email);
create table public.enrollments (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id),
 application_id uuid unique references public.applications(id), batch_id uuid not null references public.batches(id),
 domain_id uuid not null references public.internship_domains(id),
 status text not null default 'pending' check (status in ('pending','active','completed','revoked')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(user_id,batch_id)
);
create table public.payments (
 id uuid primary key default gen_random_uuid(), application_id uuid not null references public.applications(id),
 amount_minor integer not null check (amount_minor >= 0), currency text not null check (currency ~ '^[A-Z]{3}$'),
 provider_reference text unique, status text not null default 'pending' check(status in ('pending','paid','failed','refunded')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.issued_documents (
 id uuid primary key default gen_random_uuid(), enrollment_id uuid references public.enrollments(id),
 course_id uuid references public.courses(id), user_id uuid not null references public.profiles(id),
 document_number text not null unique check (document_number ~ '^[A-Z0-9-]{12,96}$'),
 verification_token uuid not null default gen_random_uuid() unique,
 document_type text not null, recipient_display_name text not null, programme_title text not null,
 issued_on date not null, expires_on date, status text not null default 'draft' check(status in ('draft','valid','revoked')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (expires_on is null or expires_on >= issued_on)
);
create table public.announcements (
 id uuid primary key default gen_random_uuid(), batch_id uuid references public.batches(id),
 title text not null, body text not null, published boolean not null default false,
 starts_at timestamptz not null default now(), ends_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (ends_at is null or ends_at > starts_at)
);
create table public.platform_settings (
 id uuid primary key default gen_random_uuid(), key text not null unique, value jsonb not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.policy_versions (
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('terms','privacy','refund')),
 version text not null, body text not null, published_at timestamptz,
 created_at timestamptz not null default now(), unique(kind,version)
);
create unique index policy_published_kind_idx on public.policy_versions(kind) where published_at is not null;
create table public.policy_acceptances (
 id uuid primary key default gen_random_uuid(), application_id uuid not null references public.applications(id),
 policy_id uuid not null references public.policy_versions(id), accepted_at timestamptz not null default now(),
 unique(application_id,policy_id)
);
create table public.support_tickets (
 id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete set null,
 email text not null, subject text not null, category text not null check (category in ('enrollment','login','assignments','credentials','other')),
 message text not null, status text not null default 'open' check(status in ('open','in_progress','closed')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.audit_logs (
 id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users(id) on delete set null,
 action text not null, entity_id uuid, created_at timestamptz not null default now()
);
do $$
declare t text;
begin
 foreach t in array array['profiles','user_roles','internship_domains','courses','batches','applications','enrollments','payments','issued_documents','announcements','platform_settings','policy_versions','policy_acceptances','support_tickets','audit_logs'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
 end loop;
end $$;
grant select on public.internship_domains, public.courses, public.batches, public.announcements, public.policy_versions to anon, authenticated;
create policy domains_published on public.internship_domains for select to anon, authenticated using (published);
create policy courses_published on public.courses for select to anon, authenticated using (status='published' and approved_at <= now());
create policy batches_published on public.batches for select to anon, authenticated using (published);
create policy announcements_published on public.announcements for select to anon, authenticated using (published and starts_at <= now() and (ends_at is null or ends_at > now()));
create policy policies_published on public.policy_versions for select to anon, authenticated using (published_at <= now());
grant select on public.profiles, public.user_roles, public.enrollments, public.applications to authenticated;
create policy profile_self on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy roles_self on public.user_roles for select to authenticated using (user_id = (select auth.uid()));
create policy enrollments_self on public.enrollments for select to authenticated using (user_id = (select auth.uid()));
create policy applications_self on public.applications for select to authenticated using (user_id = (select auth.uid()));
create index applications_user_idx on public.applications(user_id);
create index payments_application_idx on public.payments(application_id);
create index acceptances_policy_idx on public.policy_acceptances(policy_id);

create table ssg_private.gateway_credentials (digest bytea primary key);
create table ssg_private.rate_buckets (bucket text, window_start timestamptz, hits integer not null, primary key(bucket, window_start));
alter table ssg_private.gateway_credentials enable row level security;
alter table ssg_private.rate_buckets enable row level security;

create function ssg_private.gateway(p_secret text, p_bucket text, p_limit integer) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare hits_now integer;
begin
 if not exists (select from ssg_private.gateway_credentials where digest = pg_catalog.sha256(pg_catalog.convert_to(p_secret,'UTF8'))) then return false; end if;
 insert into ssg_private.rate_buckets(bucket,window_start,hits)
 values(p_bucket,date_trunc('minute',clock_timestamp()),1)
 on conflict(bucket,window_start) do update set hits=ssg_private.rate_buckets.hits+1
 where ssg_private.rate_buckets.hits < p_limit returning hits into hits_now;
 if random() < .01 then delete from ssg_private.rate_buckets where window_start < now()-interval '1 day'; end if;
 return hits_now is not null;
end $$;

create function ssg_private.dispatch(p_secret text,p_bucket text,p_action text,p_data jsonb) returns jsonb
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
 max_hits integer := case p_action when 'contact' then 4 when 'apply' then 5 when 'lookup_id' then 10 when 'status' then 20 when 'auth' then 10 else 24 end;
begin
 if length(p_bucket) <> 64 or not ssg_private.gateway(p_secret,p_action||':'||p_bucket,max_hits) then return '{"status":"limited"}'; end if;
 case p_action
 when 'auth' then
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
revoke all on function ssg_private.gateway(text,text,integer), ssg_private.dispatch(text,text,text,jsonb) from public, anon, authenticated;
grant usage on schema ssg_private to anon;
grant execute on function ssg_private.dispatch(text,text,text,jsonb) to anon;
create function public.ssg_gateway(p_secret text,p_bucket text,p_action text,p_data jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
 select ssg_private.dispatch(p_secret,p_bucket,p_action,p_data)
$$;
revoke all on function public.ssg_gateway(text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.ssg_gateway(text,text,text,jsonb) to anon;
commit;
