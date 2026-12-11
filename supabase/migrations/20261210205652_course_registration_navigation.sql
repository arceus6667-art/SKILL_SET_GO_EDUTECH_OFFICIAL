begin;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists linkedin text;
alter table public.profiles add column if not exists country text;
alter table public.profiles add column if not exists institution text;
alter table public.profiles add column if not exists degree text;
alter table public.profiles add column if not exists specialization text;
alter table public.profiles add column if not exists academic_year text;
alter table public.course_enrollments add column registration_completed_at timestamptz;
create table public.course_policy_acceptances (
 enrollment_id uuid not null references public.course_enrollments(id),
 policy_id uuid not null references public.policy_versions(id),
 accepted_at timestamptz not null default now(), primary key(enrollment_id,policy_id)
);
create index course_policy_acceptance_policy_idx on public.course_policy_acceptances(policy_id);
alter table public.course_policy_acceptances enable row level security;
revoke all on public.course_policy_acceptances from public,anon,authenticated;
grant select on public.course_policy_acceptances to authenticated;
create policy course_policy_acceptance_read on public.course_policy_acceptances for select to authenticated using (
 exists(select from public.course_enrollments e where e.id=enrollment_id and e.user_id=auth.uid()) or ssg_private.course_staff()
);

-- Ownership remains course-scoped, with registration required for academic and commerce access.
create or replace function ssg_private.course_owner(p_enrollment uuid) returns boolean language sql stable security definer set search_path='' as $$
 select ssg_private.course_identity() and exists(select from public.course_enrollments e where e.id=p_enrollment and e.user_id=auth.uid() and e.status='active' and e.registration_completed_at is not null)
$$;

create function ssg_private.course_registration(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.course_enrollments; profile public.profiles; name text; phone text; country text; institution text; degree text; specialization text; academic_year text; linkedin text; policies uuid[]; supplied uuid[];
begin
 if not coalesce(ssg_private.course_identity(),false) then raise exception 'Continue with Google to complete course registration.'; end if;
 if exists(select from public.user_roles where user_id=auth.uid() and role<>'student') then raise exception 'Staff accounts use their existing workspace.'; end if;
 select * into e from public.course_enrollments where user_id=auth.uid() and course_id=(select id from public.courses where slug='power-bi-applied-analytics') and status='active' for update;
 if not found then raise exception 'Course enrollment is required.'; end if;
 select * into profile from public.profiles where id=auth.uid();
 if p_action='state' then
  return jsonb_build_object('enrollment_id',e.id,'completed',e.registration_completed_at is not null,'name',e.certificate_name,'email',(select email from auth.users where id=auth.uid()),
   'profile',jsonb_build_object('phone',profile.phone,'country',profile.country,'institution',profile.institution,'degree',profile.degree,'specialization',profile.specialization,'academic_year',profile.academic_year,'linkedin',profile.linkedin),
   'policies',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'version',version,'published_at',published_at) order by kind) from public.policy_versions where published_at<=now()),'[]'));
 end if;
 if p_action<>'complete' or length(p_data::text)>12000 then raise exception 'Invalid course registration.'; end if;
 -- A completed registration is safe to retry and cannot be used to change an issued name.
 if e.registration_completed_at is not null then return '{"ok":true,"completed":true}'; end if;
 name:=normalize(btrim(coalesce(p_data->>'name','')),NFC);
 phone:=regexp_replace(coalesce(p_data->>'phone',''),'[[:space:]()-]','','g');
 country:=btrim(coalesce(p_data->>'country','')); institution:=btrim(coalesce(p_data->>'institution',''));
 degree:=btrim(coalesce(p_data->>'degree','')); specialization:=btrim(coalesce(p_data->>'specialization',''));
 academic_year:=btrim(coalesce(p_data->>'academic_year','')); linkedin:=nullif(btrim(coalesce(p_data->>'linkedin','')),'');
 if length(name) not between 2 and 160 or name ~ '[[:cntrl:]]' or phone !~ '^\+[1-9][0-9]{7,14}$'
  or length(country) not between 2 and 80 or length(institution) not between 2 and 180
  or length(degree) not between 2 and 120 or length(specialization) not between 2 and 120
  or length(academic_year) not between 1 and 40
  or (country||institution||degree||specialization||academic_year) ~ '[[:cntrl:]]'
  or (linkedin is not null and (length(linkedin)>1000 or linkedin !~ '^https://(www[.])?linkedin[.]com/in/[A-Za-z0-9_%.-]+/?$')) then
  raise exception 'Check your official name, international phone number and required registration details.';
 end if;
 if exists(select from public.course_credentials where enrollment_id=e.id and certificate_name is distinct from name) then raise exception 'Contact staff to correct an issued certificate name.'; end if;
 if p_data->>'accepted' is distinct from 'true' then raise exception 'Accept the listed policy versions to continue.'; end if;
 -- Prevent policy publication changing between validation and the acceptance record.
 lock table public.policy_versions in share mode;
 select array_agg(id order by id) into policies from public.policy_versions where published_at<=now();
 select array_agg(value::uuid order by value::uuid) into supplied from jsonb_array_elements_text(p_data->'policy_ids');
 if coalesce(cardinality(policies),0)<>3 or supplied is distinct from policies then raise exception 'Policy versions changed. Review the current policies and accept them again.'; end if;
 insert into public.profiles(id,display_name,status,phone,country,institution,degree,specialization,academic_year,linkedin)
 values(auth.uid(),left(name,140),'pending',phone,country,institution,degree,specialization,academic_year,linkedin)
 on conflict(id) do update set display_name=case when public.profiles.status='pending' then excluded.display_name else public.profiles.display_name end,phone=excluded.phone,country=excluded.country,institution=excluded.institution,degree=excluded.degree,specialization=excluded.specialization,academic_year=excluded.academic_year,linkedin=excluded.linkedin,updated_at=now();
 update public.course_enrollments set certificate_name=name,name_confirmed_at=coalesce(name_confirmed_at,now()),registration_completed_at=now(),updated_at=now() where id=e.id;
 insert into public.course_policy_acceptances(enrollment_id,policy_id) select e.id,unnest(policies) on conflict do nothing;
 insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),e.id,'course.registration_completed',jsonb_build_object('policy_ids',to_jsonb(policies)));
 return '{"ok":true,"completed":true}';
end $$;
revoke all on function ssg_private.course_registration(text,jsonb) from public,anon;
grant execute on function ssg_private.course_registration(text,jsonb) to authenticated;
create function public.ssg_course_registration(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select ssg_private.course_registration(p_action,p_data)$$;
revoke all on function public.ssg_course_registration(text,jsonb) from public,anon;
grant execute on function public.ssg_course_registration(text,jsonb) to authenticated;
commit;
