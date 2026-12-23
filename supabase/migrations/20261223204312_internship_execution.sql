begin;

-- Extend the inspected internship entities; leave course records and history intact.

alter table public.batches add column internship_issue_after timestamptz,

 add column internship_admin_clearance boolean not null default false;

alter table public.assignments add column weekly_primary boolean not null default false,

 add column task_requirements jsonb not null default '[]' check(jsonb_typeof(task_requirements)='array');

create unique index internship_one_primary_week on public.assignments(module_id) where weekly_primary;

alter table public.submissions add column task_evidence jsonb not null default '{}',

 add column originality_accepted_at timestamptz;



create table public.internship_credential_options(

 id uuid primary key default gen_random_uuid(), domain_id uuid not null references public.internship_domains(id),

 title text not null check(length(title) between 2 and 180), issuer text not null,

 url text not null check(url ~ '^https://[^[:space:]]+$'), description text not null default '',

 active boolean not null default true, unique(domain_id,title,issuer)

);

create table public.internship_files(

 id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references public.enrollments(id),

 name text not null, mime text not null, byte_size integer not null check(byte_size between 1 and 52428800),

 path text not null unique, uploaded_at timestamptz, sha256 text check(sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),

 created_at timestamptz not null default now()

);

create table public.internship_credentials(

 id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references public.enrollments(id),

 option_id uuid not null references public.internship_credential_options(id), version integer not null check(version>0),

 file_id uuid not null references public.internship_files(id), learner_name text not null, completed_on date not null,

 credential_id text, verification_url text, notes text not null default '',

 status text not null default 'submitted' check(status in('submitted','under_review','verified','revision_required','rejected')),

 feedback text not null default '', reviewer_id uuid references public.profiles(id), reviewed_at timestamptz,

 created_at timestamptz not null default now(), unique(enrollment_id,option_id,version)

);

create table public.internship_meetings(

 id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references public.enrollments(id),

 request_key uuid not null, week integer not null check(week between 1 and 4), task text not null,

 subject text not null, problem text not null, tried text not null, encountered_issue boolean not null,

 issue text not null default '', expected text not null, actual text not null, evidence text not null default '', notes text not null default '',

 preferred_at timestamptz not null, confirmed_at timestamptz, mentor text, meet_url text,

 status text not null default 'requested' check(status in('requested','awaiting_confirmation','confirmed','rescheduling_requested','completed','cancelled')),

 feedback text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),

 unique(enrollment_id,request_key)

);

create table public.internship_opportunities(

 id uuid primary key default gen_random_uuid(), title text not null, description text not null, skills text not null,

 deliverables text not null, apply_by timestamptz not null, work_by timestamptz not null, compensation text not null,

 eligibility text not null, positions integer not null check(positions>0), published boolean not null default false,

 created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(), check(work_by>apply_by)

);

create table public.internship_contributions(

 id uuid primary key default gen_random_uuid(), opportunity_id uuid not null references public.internship_opportunities(id),

 enrollment_id uuid not null references public.enrollments(id), reason text not null, skills text not null,

 portfolio text not null default '', experience text not null default '', availability text not null, notes text not null default '',

 status text not null default 'applied' check(status in('applied','shortlisted','accepted','rejected','assigned','submitted','revision_required','approved','paid')),

 deliverable text not null default '', feedback text not null default '', payment_reference text, paid_at timestamptz,

 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(opportunity_id,enrollment_id)

);

create table public.internship_document_templates(

 id uuid primary key default gen_random_uuid(), kind text not null check(kind in('internship_completion','internship_appreciation','internship_recommendation')),

 version text not null, body text not null check(length(body) between 20 and 2500), signatory text not null,

 approved_by uuid not null references public.profiles(id), approved_at timestamptz not null default now(), active boolean not null default true,

 unique(kind,version)

);

create unique index internship_active_template on public.internship_document_templates(kind) where active;

create table public.internship_completion_applications(

 id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references public.enrollments(id),

 generation integer not null default 1, created_at timestamptz not null default now(), unique(enrollment_id,generation)

);

alter table public.issued_documents add column internship_application_id uuid references public.internship_completion_applications(id),

 add column internship_template_id uuid references public.internship_document_templates(id), add column internship_pdf_sha256 text;

create unique index internship_document_once on public.issued_documents(internship_application_id,document_type) where internship_application_id is not null;

create index internship_credentials_queue on public.internship_credentials(status,created_at);

create index internship_files_enrollment on public.internship_files(enrollment_id);

create index internship_meetings_queue on public.internship_meetings(status,preferred_at);

create index internship_contributions_enrollment on public.internship_contributions(enrollment_id);

create index internship_options_domain on public.internship_credential_options(domain_id);

create index internship_credential_option on public.internship_credentials(option_id);

create index internship_credential_file on public.internship_credentials(file_id);

create index internship_credential_reviewer on public.internship_credentials(reviewer_id);

create index internship_opportunity_author on public.internship_opportunities(created_by);

create index internship_template_approver on public.internship_document_templates(approved_by);

create index internship_issued_template on public.issued_documents(internship_template_id);

create table public.internship_review_events(id uuid primary key default gen_random_uuid(),enrollment_id uuid not null references public.enrollments(id),entity_id uuid not null,action text not null,decision text not null,feedback text not null,reviewer_id uuid not null references public.profiles(id),created_at timestamptz not null default now());

create index internship_review_history on public.internship_review_events(enrollment_id,created_at);

create index internship_review_actor on public.internship_review_events(reviewer_id);



do $$declare t text;begin

 foreach t in array array['internship_review_events','internship_credential_options','internship_files','internship_credentials','internship_meetings','internship_opportunities','internship_contributions','internship_document_templates','internship_completion_applications'] loop

 execute format('alter table public.%I enable row level security',t);

 execute format('revoke all on public.%I from public,anon,authenticated',t);

 end loop;

end $$;



create function ssg_private.internship_staff() returns boolean language sql stable security definer set search_path='' as $$

 select exists(select from public.profiles p join public.user_roles r on r.user_id=p.id join auth.users u on u.id=p.id

 where p.id=(select auth.uid()) and p.status='active' and u.email_confirmed_at is not null

 and r.role in('administrator','super_admin','reviewer') and auth.jwt()->>'aal'='aal2')

$$;

create function ssg_private.internship_owner(e uuid) returns boolean language sql stable security definer set search_path='' as $$

 select exists(select from public.enrollments n join public.profiles p on p.id=n.user_id join auth.users u on u.id=p.id

 where n.id=e and n.user_id=(select auth.uid()) and n.status in('active','completed') and p.status='active'

 and u.email_confirmed_at is not null and exists(select from public.user_roles r where r.user_id=p.id and r.role='student'))

$$;



create function ssg_private.internship_week_ready(sid uuid) returns boolean language plpgsql stable security definer set search_path='' as $$

declare s public.submissions;a public.assignments;t jsonb;field text;file_id text;

begin

 select * into s from public.submissions where id=sid;select * into a from public.assignments where id=s.assignment_id;

 if s.id is null or not a.weekly_primary or s.originality_accepted_at is null or jsonb_array_length(a.task_requirements)=0 then return false;end if;

 for t in select * from jsonb_array_elements(a.task_requirements) loop

 if coalesce((t->>'required')::boolean,true) then

 if s.task_evidence->(t->>'id')->>'ready' is distinct from 'true' then return false;end if;

 for field in select jsonb_array_elements_text(t->'required_fields') loop

 if field='files' then

 if jsonb_typeof(s.task_evidence->(t->>'id')->field) is distinct from 'array' or jsonb_array_length(s.task_evidence->(t->>'id')->field)=0 then return false;end if;

 for file_id in select jsonb_array_elements_text(s.task_evidence->(t->>'id')->field) loop

 if not exists(select from public.internship_files f where f.id::text=file_id and f.enrollment_id=s.enrollment_id and f.uploaded_at is not null) then return false;end if;end loop;

 elsif jsonb_typeof(s.task_evidence->(t->>'id')->field) is distinct from 'string' or length(trim(coalesce(s.task_evidence->(t->>'id')->>field,'')))<2 then return false;

 end if;

 end loop;end if;end loop;return true;

end $$;

revoke all on function ssg_private.internship_week_ready(uuid) from public,anon,authenticated;



create function ssg_private.internship_clock() returns timestamptz language sql stable set search_path='' as $$select now()$$;

revoke all on function ssg_private.internship_clock() from public,anon,authenticated;



create function ssg_private.internship_eligibility(eid uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$

declare e public.enrollments; b public.batches; weeks integer; credentials integer; revisions integer; gate timestamptz; why jsonb:='[]';

begin

 select * into e from public.enrollments where id=eid;

 select * into b from public.batches where id=e.batch_id;

 select count(*) filter(where latest.status='approved' and ssg_private.internship_week_ready(latest.id)),count(*) filter(where latest.status in('revision_required','rejected')) into weeks,revisions

 from public.assignments a join public.weekly_modules m on m.id=a.module_id

 join lateral(select s.* from public.submissions s where s.assignment_id=a.id and s.enrollment_id=eid order by attempt desc limit 1) latest on true

 where a.weekly_primary and (a.batch_id,a.domain_id)=(e.batch_id,e.domain_id) and m.week_number between 1 and 4 and a.archived_at is null;

 select count(*) filter(where c.status='verified'),revisions+count(*) filter(where c.status='revision_required') into credentials,revisions

 from (select distinct on(option_id) * from public.internship_credentials where enrollment_id=eid order by option_id,version desc) c;

 gate:=greatest('2027-02-01 00:00:00+05:30'::timestamptz,b.ends_at,b.internship_issue_after,b.starts_at+interval '28 days',e.start_date::timestamp at time zone 'Asia/Kolkata'+interval '28 days');

 if e.status not in('active','completed') or not exists(select from public.profiles where id=e.user_id and status='active') then why:=why||'"Enrollment must be active"'::jsonb;end if;

 if b.ends_at is null then why:=why||'"Staff must confirm the cohort completion date"'::jsonb;end if;

 if weeks<>4 then why:=why||'"All four weekly submissions need approval"'::jsonb;end if;

 if credentials<3 then why:=why||'"Three distinct external credentials need verification"'::jsonb;end if;

 if revisions>0 then why:=why||'"Resolve outstanding revision requests"'::jsonb;end if;

 if ssg_private.internship_clock()<gate then why:=why||jsonb_build_array('Final documents unlock on '||to_char(gate at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI')||' IST');end if;

 if b.internship_admin_clearance and not exists(select from public.completion_approvals where enrollment_id=eid and status='approved') then why:=why||'"Staff completion clearance is required"'::jsonb;end if;

 if (select count(distinct kind) from public.internship_document_templates where active)<>3 then why:=why||'"Staff must approve all three document templates and signatories"'::jsonb;end if;

 return jsonb_build_object('eligible',jsonb_array_length(why)=0,'reasons',why,'weeks_approved',weeks,'credentials_verified',credentials,'available_at',gate,'progress',least(100,weeks*20+least(3,credentials)*20/3));

end $$;



create function ssg_private.internship(p_action text,v jsonb) returns jsonb language plpgsql security definer set search_path='' as $$

#variable_conflict use_column

declare staff boolean:=ssg_private.internship_staff(); admin boolean;

 e public.enrollments; a public.assignments; s public.submissions; f public.internship_files; c public.internship_credentials;

 o public.internship_opportunities; co public.internship_contributions; me public.internship_meetings;

 eid uuid:=nullif(v->>'enrollment','')::uuid; target uuid:=nullif(v->>'id','')::uuid; item jsonb; evidence jsonb; req text;

 result jsonb; version_no integer; primary_id uuid; module_id uuid; app_id uuid; doc_kind text; decision text:=v->>'decision';

 offset_no integer:=greatest(0,least(100000,coalesce((v->>'offset')::integer,0))); file_ids uuid[];

begin

 if auth.uid() is null then return '{"status":"denied"}';end if;

 admin:=staff and exists(select from public.user_roles where user_id=auth.uid() and role in('administrator','super_admin'));

 if eid is not null then

 select * into e from public.enrollments where id=eid for update;

 if not staff and not ssg_private.internship_owner(eid) then return '{"status":"denied"}';end if;

 end if;

 if p_action='state' then

 if staff then return '{"status":"denied"}';end if;

 if eid is null then select * into e from public.enrollments where user_id=auth.uid() and status in('active','completed') order by created_at desc limit 1;eid:=e.id;end if;

 if eid is null or not ssg_private.internship_owner(eid) then return '{"status":"denied"}';end if;

 return jsonb_build_object('status','ok','enrollment',to_jsonb(e),'profile',(select jsonb_build_object('name',display_name,'student_id',student_id,'phone',phone,'city',city,'linkedin',linkedin,'github',github,'version',student_profile_version) from public.profiles where id=e.user_id),

 'server_time',now(),'email',(select email from auth.users where id=e.user_id),'domain',(select to_jsonb(d) from public.internship_domains d where id=e.domain_id),'batch',(select to_jsonb(b)-'external_url' from public.batches b where id=e.batch_id),

 'enrollments',(select jsonb_agg(jsonb_build_object('id',n.id,'title',d.title,'batch',b.code)) from public.enrollments n join public.internship_domains d on d.id=n.domain_id join public.batches b on b.id=n.batch_id where n.user_id=e.user_id and n.status in('active','completed')),

 'weeks',coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object('week',m.week_number,'submissions',coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('reviews',coalesce((select jsonb_agg(to_jsonb(r) order by reviewed_at desc) from public.submission_reviews r where r.submission_id=s.id),'[]')) order by s.attempt desc) from public.submissions s where s.enrollment_id=eid and s.assignment_id=a.id),'[]'))) from public.assignments a join public.weekly_modules m on m.id=a.module_id where a.weekly_primary and a.published_at<=now() and m.published_at<=now() and (a.batch_id,a.domain_id)=(e.batch_id,e.domain_id) and a.archived_at is null),'[]'),

 'files',coalesce((select jsonb_agg(to_jsonb(f)-'path') from public.internship_files f where enrollment_id=eid and uploaded_at is not null),'[]'),

 'options',coalesce((select jsonb_agg(to_jsonb(x)) from public.internship_credential_options x where domain_id=e.domain_id and active),'[]'),

 'credentials',coalesce((select jsonb_agg(to_jsonb(x) order by created_at desc) from public.internship_credentials x where enrollment_id=eid),'[]'),

 'meetings',coalesce((select jsonb_agg(to_jsonb(x) order by preferred_at) from public.internship_meetings x where enrollment_id=eid),'[]'),

 'opportunities',coalesce((select jsonb_agg(to_jsonb(x)-'created_by') from public.internship_opportunities x where published),'[]'),

 'contributions',coalesce((select jsonb_agg(to_jsonb(x)) from public.internship_contributions x where enrollment_id=eid),'[]'),

 'documents',coalesce((select jsonb_agg(to_jsonb(d)-'student_storage_path') from public.issued_documents d where d.enrollment_id=eid and d.status in('valid','revoked')),'[]'),

 'resources',coalesce((select jsonb_agg(to_jsonb(r)-'storage_path') from public.learning_resources r where (r.domain_id is null or r.domain_id=e.domain_id) and (r.batch_id is null or r.batch_id=e.batch_id) and r.published_at<=now() and r.archived_at is null),'[]'),

 'notifications',coalesce((select jsonb_agg(to_jsonb(n) order by created_at desc) from (select * from public.student_notifications where enrollment_id=eid order by created_at desc limit 50)n),'[]'),

 'eligibility',ssg_private.internship_eligibility(eid));

 elsif p_action='staff_state' then

 if not staff then return '{"status":"denied"}';end if;

 return jsonb_build_object('status','ok','admin',admin,

 'domains',(select coalesce(jsonb_agg(to_jsonb(d) order by title),'[]') from public.internship_domains d),

 'batches',(select coalesce(jsonb_agg(to_jsonb(b) order by starts_at desc),'[]') from public.batches b),

 'weeks',(select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('week',m.week_number)),'[]') from public.assignments a join public.weekly_modules m on m.id=a.module_id where a.weekly_primary),

 'options',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.internship_credential_options x),

 'templates',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.internship_document_templates t),

 'opportunities',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.internship_opportunities t),

 'audit',case when admin then coalesce((select jsonb_agg(to_jsonb(x)) from (select * from public.audit_logs where action like 'internship.%' order by created_at desc limit 50)x),'[]') else '[]'::jsonb end,

 'metrics',jsonb_build_object('students',(select count(distinct user_id) from public.enrollments where status in('active','completed')),'completed',(select count(distinct enrollment_id) from public.issued_documents where document_type='internship_completion' and status='valid')),



 'intake',case when admin then coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object('payments',coalesce((select jsonb_agg(to_jsonb(pay) order by created_at desc) from public.payments pay where pay.application_id=a.id),'[]'),'student_id',(select p.student_id from public.profiles p where p.id=a.user_id))) from (select * from public.applications a where (nullif(v->>'domain','') is null or a.domain_id::text=v->>'domain') and (nullif(v->>'batch','') is null or a.batch_id::text=v->>'batch') and strpos(lower(a.legal_name||' '||a.email),lower(coalesce(v->>'q','')))>0 order by a.created_at desc offset offset_no limit 25)a),'[]') else '[]'::jsonb end,

 'total',(select count(*) from public.enrollments),

 'students',coalesce((select jsonb_agg(to_jsonb(n)||jsonb_build_object('name',p.display_name,'email',u.email,'student_id',p.student_id,'eligibility',ssg_private.internship_eligibility(n.id))) from (select * from public.enrollments n where (nullif(v->>'domain','') is null or n.domain_id::text=v->>'domain') and (nullif(v->>'batch','') is null or n.batch_id::text=v->>'batch') and exists(select from public.profiles p join auth.users u on u.id=p.id where p.id=n.user_id and strpos(lower(p.display_name||' '||coalesce(u.email,'')),lower(coalesce(v->>'q','')))>0) order by created_at desc offset offset_no limit 25)n join public.profiles p on p.id=n.user_id join auth.users u on u.id=p.id),'[]'),

 'queue',coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('week',m.week_number,'requirements',a.task_requirements,'late',s.submitted_at>a.due_at,'name',p.display_name,'student_id',p.student_id,'domain_id',e.domain_id,'batch_id',e.batch_id,'latest',not exists(select from public.submissions newer where newer.enrollment_id=s.enrollment_id and newer.assignment_id=s.assignment_id and newer.attempt>s.attempt),'reviews',coalesce((select jsonb_agg(to_jsonb(r) order by reviewed_at desc) from public.submission_reviews r where r.submission_id=s.id),'[]'))) from (select s.* from public.submissions s join public.enrollments n on n.id=s.enrollment_id join public.assignments a on a.id=s.assignment_id where a.weekly_primary and s.status<>'draft' and (nullif(v->>'domain','') is null or n.domain_id::text=v->>'domain') and (nullif(v->>'batch','') is null or n.batch_id::text=v->>'batch') and exists(select from public.profiles pp join auth.users uu on uu.id=pp.id where pp.id=n.user_id and strpos(lower(pp.display_name||' '||coalesce(uu.email,'')),lower(coalesce(v->>'q','')))>0) and (nullif(v->>'week','') is null or exists(select from public.weekly_modules m where m.id=a.module_id and m.week_number::text=v->>'week')) and (nullif(v->>'state','') is null or s.status=v->>'state') order by s.submitted_at desc offset offset_no limit 25)s join public.enrollments e on e.id=s.enrollment_id join public.profiles p on p.id=e.user_id join public.assignments a on a.id=s.assignment_id join public.weekly_modules m on m.id=a.module_id),'[]'),

 'credentials',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('name',p.display_name,'expected_title',o.title,'issuer',o.issuer,'history',coalesce((select jsonb_agg(to_jsonb(h) order by created_at desc) from public.internship_review_events h where h.entity_id=c.id),'[]'),'latest',not exists(select from public.internship_credentials n where n.enrollment_id=c.enrollment_id and n.option_id=c.option_id and n.version>c.version))) from (select c.* from public.internship_credentials c join public.enrollments n on n.id=c.enrollment_id where (nullif(v->>'state','') is null or c.status=v->>'state') and (nullif(v->>'domain','') is null or n.domain_id::text=v->>'domain') and (nullif(v->>'batch','') is null or n.batch_id::text=v->>'batch') and exists(select from public.profiles pp join auth.users uu on uu.id=pp.id where pp.id=n.user_id and strpos(lower(pp.display_name||' '||coalesce(uu.email,'')),lower(coalesce(v->>'q','')))>0) order by c.created_at desc offset offset_no limit 25)c join public.enrollments e on e.id=c.enrollment_id join public.profiles p on p.id=e.user_id join public.internship_credential_options o on o.id=c.option_id),'[]'),

 'files',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name)) from public.internship_files where id in(select file_id from public.internship_credentials order by created_at desc limit 100)),'[]'),

 'meetings',coalesce((select jsonb_agg(to_jsonb(x)) from (select * from public.internship_meetings order by preferred_at desc offset offset_no limit 25)x),'[]'),

 'contributions',coalesce((select jsonb_agg(to_jsonb(x)) from (select * from public.internship_contributions order by created_at desc offset offset_no limit 25)x),'[]'));

 elsif p_action in('draft','submit') then

 if staff or e.id is null or e.status<>'active' then return '{"status":"denied"}';end if;

 select * into a from public.assignments where id=target and weekly_primary and (batch_id,domain_id)=(e.batch_id,e.domain_id) and published_at<=now() and archived_at is null for share;

 if a.id is null then return '{"status":"unavailable"}';end if;

 select * into s from public.submissions where enrollment_id=eid and assignment_id=a.id order by attempt desc limit 1 for update;

 if s.id is not null and s.status not in('draft','revision_required','rejected','withdrawn') then return '{"status":"locked"}';end if;

 evidence:=coalesce(v->'evidence','{}');

 if jsonb_typeof(evidence)<>'object' or octet_length(evidence::text)>60000 then return '{"status":"invalid"}';end if;

 if p_action='submit' then

 if a.deadline_policy='strict' and a.due_at<now() then return '{"status":"late"}';end if;

 if v->>'originality' is distinct from 'true' then return '{"status":"declaration_required"}';end if;

 if jsonb_array_length(a.task_requirements)=0 then return '{"status":"configuration_required"}';end if;

 for item in select * from jsonb_array_elements(a.task_requirements) loop

 if coalesce((item->>'required')::boolean,true) then

 if evidence->(item->>'id')->>'ready' is distinct from 'true' then return jsonb_build_object('status','evidence_required','task',item->>'title');end if;

 if item->'required_fields' ? 'files' and (jsonb_typeof(evidence->(item->>'id')->'files') is distinct from 'array' or jsonb_array_length(evidence->(item->>'id')->'files')=0) then return '{"status":"evidence_required"}';end if;

 for req in select jsonb_array_elements_text(coalesce(item->'required_fields','["explanation","methodology","results"]')) loop

 if length(trim(coalesce(evidence->(item->>'id')->>req,'')))<2 then return jsonb_build_object('status','evidence_required','task',item->>'title','field',req);end if;

 end loop;

 end if;

 end loop;

 end if;

 for item in select value from jsonb_each(evidence) loop

 for req in select unnest(array['github','demo','linkedin','drive','video']) loop

 if coalesce(item->>req,'')<>'' and (length(item->>req)>1000 or item->>req !~ '^https://[^/[:space:]@]+(/[^[:space:]]*)?$') then return '{"status":"invalid_url"}';end if;

 end loop;

 for req in select jsonb_array_elements_text(coalesce(item->'files','[]')) loop

 if not exists(select from public.internship_files where id::text=req and enrollment_id=eid and uploaded_at is not null) then return '{"status":"incomplete_upload"}';end if;

 end loop;

 end loop;

 if s.status is distinct from 'draft' then insert into public.submissions(enrollment_id,assignment_id,attempt,status) values(eid,a.id,coalesce(s.attempt,0)+1,'draft') returning * into s;end if;

 update public.submissions set task_evidence=evidence,status=case when p_action='submit' then 'submitted' else 'draft' end,submitted_at=case when p_action='submit' then now() end,originality_accepted_at=case when p_action='submit' then now() end,updated_at=now() where id=s.id;

 target:=s.id;

 elsif p_action='credential' then

 if staff or e.id is null or e.status<>'active' then return '{"status":"denied"}';end if;

 if not exists(select from public.internship_credential_options where id=target and domain_id=e.domain_id and active) then return '{"status":"invalid_option"}';end if;

 select * into c from public.internship_credentials where enrollment_id=eid and option_id=target order by version desc limit 1 for update;

 if c.id is not null and c.status not in('revision_required','rejected') then return '{"status":"locked"}';end if;

 if length(trim(coalesce(v->>'learner_name','')))<2 or coalesce(v->>'completed_on','') !~ '^\d{4}-\d{2}-\d{2}$' or (v->>'completed_on')::date>(now() at time zone 'Asia/Kolkata')::date or length(coalesce(v->>'notes',''))>3000 or (coalesce(v->>'verification_url','')<>'' and v->>'verification_url' !~ '^https://[^/[:space:]@]+(/[^[:space:]]*)?$') then return '{"status":"invalid"}';end if;

 if not exists(select from public.internship_files where id::text=v->>'file_id' and enrollment_id=eid and uploaded_at is not null and mime in('application/pdf','image/png','image/jpeg','image/webp')) then return '{"status":"incomplete_upload"}';end if;

 insert into public.internship_credentials(enrollment_id,option_id,version,file_id,learner_name,completed_on,credential_id,verification_url,notes) values(eid,target,coalesce(c.version,0)+1,(v->>'file_id')::uuid,trim(v->>'learner_name'),(v->>'completed_on')::date,left(v->>'credential_id',200),v->>'verification_url',coalesce(v->>'notes','')) returning id into target;

 elsif p_action='reserve_file' then

 if staff or e.id is null or e.status<>'active' or length(coalesce(v->>'name','')) not between 1 and 150 or v->>'name' ~ '[[:cntrl:]/\\]' or not coalesce(v->>'size' ~ '^[1-9][0-9]{0,7}$',false) or (v->>'size')::bigint>52428800 then return '{"status":"invalid_file"}';end if;

 if not ((v->>'mime'='application/pdf' and v->>'name' ~* '[.]pdf$') or (v->>'mime' in('image/png','image/jpeg','image/webp') and v->>'name' ~* '[.](png|jpe?g|webp)$') or (v->>'mime'='application/zip' and v->>'name' ~* '[.]zip$') or (v->>'mime'='text/plain' and v->>'name' ~* '[.](txt|md|py|js|ts|tsx|jsx|html|css|java|c|cpp|h|sql|json|ipynb|csv|r|yaml|yml|xml|ino|scad)$') or (v->>'mime'='application/octet-stream' and v->>'name' ~* '[.](pbix|step|stp|stl|dwg|dxf|f3d|blend|slx|mat|kicad_pcb|sch)$')) then return '{"status":"invalid_file"}';end if;

 if (select count(*) from public.internship_files where enrollment_id=eid and created_at>now()-interval '1 day')>=80 then return '{"status":"limited"}';end if;

 target:=gen_random_uuid();insert into public.internship_files(id,enrollment_id,name,mime,byte_size,path,sha256) values(target,eid,v->>'name',v->>'mime',(v->>'size')::integer,eid||'/'||target,case when v->>'sha256' ~ '^[0-9a-f]{64}$' then v->>'sha256' end) returning * into f;

 return jsonb_build_object('status','ok','id',target,'path',f.path);

 elsif p_action in('file','finish_file') then

 select * into f from public.internship_files where id=target;

 if f.id is null or (not staff and not ssg_private.internship_owner(f.enrollment_id)) then return '{"status":"denied"}';end if;

 if p_action='finish_file' then

 if not exists(select from ssg_private.gateway_credentials where digest=sha256(convert_to(v->>'server_secret','UTF8'))) then return '{"status":"denied"}';end if;

 if not exists(select from storage.objects where bucket_id='internship-evidence' and name=f.path and metadata->>'size'=f.byte_size::text and metadata->>'mimetype'=f.mime) then return '{"status":"incomplete_upload"}';end if;

 update public.internship_files set uploaded_at=coalesce(uploaded_at,now()) where id=target;

 end if;

 return jsonb_build_object('status','ok','path',f.path,'mime',f.mime,'name',f.name,'uploaded',f.uploaded_at is not null);

 elsif p_action='resource' then

 if staff or e.id is null then return '{"status":"denied"}';end if;

 return (select jsonb_build_object('status','ok','path',r.storage_path,'url',r.external_url) from public.learning_resources r where r.id=target and (r.domain_id is null or r.domain_id=e.domain_id) and (r.batch_id is null or r.batch_id=e.batch_id) and r.published_at<=now() and r.archived_at is null);

 elsif p_action='meeting' then

 if staff or e.id is null then return '{"status":"denied"}';end if;

 if coalesce(v->>'preferred_at','')='' or (v->>'preferred_at')::timestamptz<now()+interval '24 hours' then return '{"status":"advance_notice"}';end if;

 foreach req in array array['subject','problem','tried','expected','actual','task'] loop

 if length(trim(coalesce(v->>req,'')))<3 or length(v->>req)>3000 then return jsonb_build_object('status','required','field',req);end if;end loop;

 if v->>'encountered_issue' not in('true','false') or (v->>'encountered_issue'='true' and length(trim(coalesce(v->>'issue','')))<3) then return '{"status":"issue_required"}';end if;

 if coalesce(v->>'evidence','')<>'' and v->>'evidence' !~ '^https://[^/[:space:]@]+(/[^[:space:]]*)?$' then return '{"status":"invalid_url"}';end if;

 if (select count(*) from public.internship_meetings where enrollment_id=eid and created_at>now()-interval '1 day')>=6 then return '{"status":"limited"}';end if;

 insert into public.internship_meetings(enrollment_id,request_key,week,task,subject,problem,tried,encountered_issue,issue,expected,actual,evidence,notes,preferred_at) values(eid,(v->>'key')::uuid,(v->>'week')::integer,v->>'task',v->>'subject',v->>'problem',v->>'tried',(v->>'encountered_issue')::boolean,coalesce(v->>'issue',''),v->>'expected',v->>'actual',coalesce(v->>'evidence',''),left(coalesce(v->>'notes',''),3000),(v->>'preferred_at')::timestamptz) on conflict(enrollment_id,request_key) do nothing;

 elsif p_action='apply' then

 if staff or e.id is null then return '{"status":"denied"}';end if;

 select * into o from public.internship_opportunities where id=target and published and apply_by>=now();

 if o.id is null then return '{"status":"closed"}';end if;

 foreach req in array array['reason','skills','availability'] loop if length(trim(coalesce(v->>req,'')))<3 then return jsonb_build_object('status','required','field',req);end if;end loop;

 if length(v::text)>12000 or (coalesce(v->>'portfolio','')<>'' and v->>'portfolio' !~ '^https://[^/[:space:]@]+(/[^[:space:]]*)?$') then return '{"status":"invalid"}';end if;

 insert into public.internship_contributions(opportunity_id,enrollment_id,reason,skills,portfolio,experience,availability,notes) values(target,eid,v->>'reason',v->>'skills',coalesce(v->>'portfolio',''),coalesce(v->>'experience',''),v->>'availability',coalesce(v->>'notes','')) on conflict(opportunity_id,enrollment_id) do nothing;

 elsif p_action='contribution_submit' then

 if staff or e.id is null or length(trim(coalesce(v->>'deliverable','')))<10 or length(v->>'deliverable')>6000 then return '{"status":"invalid"}';end if;

 update public.internship_contributions set status='submitted',deliverable=v->>'deliverable',updated_at=now() where id=target and enrollment_id=eid and status in('assigned','revision_required');

 if not found then return '{"status":"locked"}';end if;

 elsif p_action in('review','review_credential','meeting_review','contribution_review') then

 if not staff then return '{"status":"denied"}';end if;

 if length(trim(coalesce(v->>'feedback','')))<3 then return '{"status":"reason_required"}';end if;

 if p_action='review' then

 perform 1 from public.enrollments where id=(select enrollment_id from public.submissions where id=target) for update;

 select * into s from public.submissions where id=target for update;

 if s.id is null or not exists(select from public.assignments where id=s.assignment_id and weekly_primary) or exists(select from public.submissions where enrollment_id=s.enrollment_id and assignment_id=s.assignment_id and attempt>s.attempt) or (s.status='draft') then return '{"status":"locked"}';end if;

 if decision not in('under_review','approved','revision_required','rejected') then return '{"status":"invalid"}';end if;

 if s.status='approved' and decision<>'revision_required' then return '{"status":"locked"}';end if;

 if decision='approved' and not ssg_private.internship_week_ready(s.id) then return '{"status":"evidence_required"}';end if;

 insert into public.submission_reviews(submission_id,reviewer_id,status,feedback,requirements,max_marks) values(s.id,auth.uid(),decision,v->>'feedback',case when decision='revision_required' then v->>'feedback' end,100);

 update public.submissions set status=decision,updated_at=now() where id=target;eid:=s.enrollment_id;

 elsif p_action='review_credential' then

 perform 1 from public.enrollments where id=(select enrollment_id from public.internship_credentials where id=target) for update;

 select * into c from public.internship_credentials where id=target for update;

 if c.id is null or exists(select from public.internship_credentials where enrollment_id=c.enrollment_id and option_id=c.option_id and version>c.version) then return '{"status":"locked"}';end if;

 if decision not in('under_review','verified','revision_required','rejected') then return '{"status":"invalid"}';end if;

 if c.status='verified' and decision<>'revision_required' then return '{"status":"locked"}';end if;

 if decision='verified' and exists(select from public.internship_credentials x where x.enrollment_id=c.enrollment_id and x.id<>c.id and x.status='verified' and (x.file_id=c.file_id or (nullif(trim(c.credential_id),'') is not null and x.credential_id=c.credential_id))) then return '{"status":"duplicate_credential"}';end if;

 update public.internship_credentials set status=decision,feedback=v->>'feedback',reviewer_id=auth.uid(),reviewed_at=now() where id=target;eid:=c.enrollment_id;

 elsif p_action='meeting_review' then

 if decision not in('awaiting_confirmation','confirmed','rescheduling_requested','completed','cancelled') then return '{"status":"invalid"}';end if;

 select * into me from public.internship_meetings where id=target for update;

 if me.id is null then return '{"status":"missing"}';end if;

 if decision='confirmed' and (coalesce(v->>'meet_url','') !~ '^https://meet[.]google[.]com/[a-z]{3}-[a-z]{4}-[a-z]{3}$' or length(trim(coalesce(v->>'mentor','')))<2 or coalesce(v->>'confirmed_at','')='') then return '{"status":"meeting_details"}';end if;

 update public.internship_meetings set status=decision,feedback=v->>'feedback',meet_url=nullif(v->>'meet_url',''),mentor=v->>'mentor',confirmed_at=nullif(v->>'confirmed_at','')::timestamptz,updated_at=now() where id=target;eid:=me.enrollment_id;

 else

 if not admin then return '{"status":"denied"}';end if;

 perform 1 from public.internship_opportunities where id=(select opportunity_id from public.internship_contributions where id=target) for update;

 select * into co from public.internship_contributions where id=target for update;

 if co.id is null then return '{"status":"missing"}';end if;

 if not ((co.status='applied' and decision in('shortlisted','accepted','rejected')) or (co.status='shortlisted' and decision in('accepted','rejected')) or (co.status='accepted' and decision='assigned') or (co.status='submitted' and decision in('approved','revision_required')) or (co.status='approved' and decision='paid')) then return '{"status":"locked"}';end if;

 if decision='accepted' and (select count(*) from public.internship_contributions where opportunity_id=co.opportunity_id and status in('accepted','assigned','submitted','revision_required','approved','paid')) >= (select positions from public.internship_opportunities where id=co.opportunity_id) then return '{"status":"full"}';end if;

 if decision='paid' and length(trim(coalesce(v->>'payment_reference','')))<4 then return '{"status":"payment_proof_required"}';end if;

 update public.internship_contributions set status=decision,feedback=v->>'feedback',payment_reference=case when decision='paid' then v->>'payment_reference' end,paid_at=case when decision='paid' then now() end,updated_at=now() where id=target;eid:=co.enrollment_id;

 end if;

 insert into public.student_notifications(enrollment_id,kind,title,body) values(eid,'assessment_feedback','Internship update: '||replace(decision,'_',' '),left(v->>'feedback',800));

 insert into public.internship_review_events(enrollment_id,entity_id,action,decision,feedback,reviewer_id) values(eid,target,p_action,decision,v->>'feedback',auth.uid());

 -- An academic reversal revokes issued final documents; history remains visible.

 if p_action in('review','review_credential') and decision in('revision_required','rejected') then

 update public.issued_documents set status='revoked',revoked_at=now(),revocation_reason=v->>'feedback' where enrollment_id=eid and internship_application_id is not null and status='valid';
 update public.enrollments set status='active' where id=eid and status='completed';end if;

 elsif p_action='complete' then

 if staff or e.id is null then return '{"status":"denied"}';end if;

 result:=ssg_private.internship_eligibility(eid);if result->>'eligible' is distinct from 'true' then return result||'{"status":"requirements"}';end if;

 select id into app_id from public.internship_completion_applications where enrollment_id=eid order by generation desc limit 1;

 if app_id is null then insert into public.internship_completion_applications(enrollment_id) values(eid) returning id into app_id;end if;

 for doc_kind in select unnest(array['internship_completion','internship_appreciation','internship_recommendation']) loop

 insert into public.issued_documents(enrollment_id,user_id,document_number,document_type,recipient_display_name,programme_title,issued_on,title,template_version,internship_application_id,internship_template_id)

 select eid,e.user_id,'SSG-INT-'||upper(replace(gen_random_uuid()::text,'-','')),doc_kind,p.display_name,d.title,(ssg_private.internship_clock() at time zone 'Asia/Kolkata')::date,

 case doc_kind when 'internship_completion' then 'Internship Completion Certificate' when 'internship_appreciation' then 'Letter of Appreciation' else 'Letter of Recommendation' end,t.version,app_id,t.id

 from public.profiles p join public.internship_domains d on d.id=e.domain_id join public.internship_document_templates t on t.kind=doc_kind and t.active where p.id=e.user_id on conflict(internship_application_id,document_type) where internship_application_id is not null do nothing;

 end loop;

 return jsonb_build_object('status','ok','application',app_id);

 elsif p_action in('document','publish_document') then

 if staff or e.id is null then return '{"status":"denied"}';end if;

 if p_action='publish_document' and (ssg_private.internship_eligibility(eid)->>'eligible' is distinct from 'true' or not exists(select from ssg_private.gateway_credentials where digest=sha256(convert_to(v->>'server_secret','UTF8'))) or coalesce(v->>'sha256','') !~ '^[0-9a-f]{64}$') then return '{"status":"requirements"}';end if;

 if p_action='publish_document' then

 update public.issued_documents d set status='valid',internship_pdf_sha256=v->>'sha256',student_storage_path=eid||'/'||d.id||'.pdf',updated_at=now() where d.id=target and d.enrollment_id=eid and d.internship_application_id is not null and d.status='draft' and exists(select from storage.objects where bucket_id='internship-documents' and name=eid||'/'||d.id||'.pdf');

 if found then insert into public.student_notifications(enrollment_id,kind,title) values(eid,'document_issued','Your final internship document is ready');end if;
 if (select count(*) from public.issued_documents where enrollment_id=eid and internship_application_id=(select internship_application_id from public.issued_documents where id=target) and status='valid')=3 then update public.enrollments set status='completed' where id=eid;end if;

 end if;

 return (select jsonb_build_object('status','ok','document',to_jsonb(d),'template',to_jsonb(t)) from public.issued_documents d left join public.internship_document_templates t on t.id=d.internship_template_id where d.enrollment_id=eid and (target is null or d.id=target) and d.status<>'revoked' order by d.created_at limit 1);

 elsif p_action='completion_files' then

 if staff or e.id is null then return '{"status":"denied"}';end if;

 return jsonb_build_object('status','ok','documents',coalesce((select jsonb_agg(to_jsonb(d)||jsonb_build_object('template',to_jsonb(t))) from public.issued_documents d join public.internship_document_templates t on t.id=d.internship_template_id where d.enrollment_id=eid and d.status<>'revoked'),'[]'));

 elsif p_action='read_notifications' then

 if staff or e.id is null then return '{"status":"denied"}';end if;

 update public.student_notifications set read_at=coalesce(read_at,now()) where enrollment_id=eid;

 else return '{"status":"invalid"}';end if;

 insert into public.audit_logs(actor_id,action,entity_id) values(auth.uid(),'internship.'||p_action,coalesce(target,eid));

 return jsonb_build_object('status','ok','id',target);

end $$;



create function ssg_private.internship_config(op text,v jsonb) returns jsonb language plpgsql security definer set search_path='' as $$

declare target uuid:=nullif(v->>'id','')::uuid; d uuid:=nullif(v->>'domain','')::uuid; b uuid:=nullif(v->>'batch','')::uuid; m uuid; task jsonb; field text; week_no integer:=(v->>'week')::integer;

begin

 if not ssg_private.internship_staff() or not exists(select from public.user_roles where user_id=auth.uid() and role in('administrator','super_admin')) then return '{"status":"denied"}';end if;

 if op='config_week' then

 if week_no not between 1 and 4 or b is null or d is null or length(trim(coalesce(v->>'title','')))<2 or jsonb_typeof(v->'tasks') is distinct from 'array' or jsonb_array_length(v->'tasks') not between 1 and 30 then return '{"status":"invalid"}';end if;

 if (v->>'due')::timestamptz<(select starts_at from public.batches where id=b) then return '{"status":"invalid_date"}';end if;

 for task in select * from jsonb_array_elements(v->'tasks') loop

 if coalesce(task->>'id','') !~ '^[a-zA-Z0-9_-]{1,60}$' or length(coalesce(task->>'title','')) not between 2 and 160 or length(coalesce(task->>'instructions',''))<10 or jsonb_typeof(task->'required_fields') is distinct from 'array' then return '{"status":"invalid_task"}';end if;

 for field in select jsonb_array_elements_text(task->'required_fields') loop

 if field not in('explanation','methodology','results','testing','github','demo','linkedin','drive','video','files') then return '{"status":"invalid_field"}';end if;end loop;

 end loop;

 if (select count(distinct x->>'id') from jsonb_array_elements(v->'tasks')x)<>jsonb_array_length(v->'tasks') then return '{"status":"duplicate_task"}';end if;

 select wm.id into m from public.weekly_modules wm where (wm.batch_id,wm.domain_id,wm.week_number)=(b,d,week_no);

 select aa.id into target from public.assignments aa where aa.module_id=m and aa.weekly_primary;

 if target is not null and exists(select from public.submissions where assignment_id=target and status not in('draft','withdrawn')) and (v->>'published' is distinct from 'true' or (select task_requirements from public.assignments where id=target) is distinct from v->'tasks') then return '{"status":"existing_submissions"}';end if;

 insert into public.weekly_modules(batch_id,domain_id,week_number,title,published_at) values(b,d,week_no,'Week '||week_no,case when v->>'published'='true' then now() end) on conflict(batch_id,domain_id,week_number) do update set published_at=excluded.published_at returning id into m;

 select id into target from public.assignments where module_id=m and weekly_primary for update;

 if target is not null and exists(select from public.submissions where assignment_id=target and status not in('draft','withdrawn')) and (v->>'published' is distinct from 'true' or (select task_requirements from public.assignments where id=target) is distinct from v->'tasks') then return '{"status":"existing_submissions"}';end if;

 if target is null then insert into public.assignments(module_id,batch_id,domain_id,title,weekly_primary) values(m,b,d,v->>'title',true) returning id into target;end if;

 update public.assignments set title=v->>'title',task_requirements=v->'tasks',due_at=(v->>'due')::timestamptz,deadline_policy=case when v->>'late_allowed'='true' then 'flexible' else 'strict' end,published_at=case when v->>'published'='true' then coalesce(published_at,now()) end,required=true where id=target;

 elsif op='config_cohort' then

 if length(trim(coalesce(v->>'code','')))<2 or (v->>'ends')::timestamptz<(v->>'starts')::timestamptz+interval '28 days' then return '{"status":"duration_required"}';end if;

 if target is null then insert into public.batches(code,starts_at,opens_at,closes_at) values(v->>'code',(v->>'starts')::timestamptz,(v->>'opens')::timestamptz,(v->>'closes')::timestamptz) returning id into target;end if;

 if exists(select from public.enrollments where batch_id=target) and (select starts_at from public.batches where id=target) is distinct from (v->>'starts')::timestamptz then return '{"status":"existing_enrollments"}';end if;

 update public.batches set code=v->>'code',starts_at=(v->>'starts')::timestamptz,ends_at=(v->>'ends')::timestamptz,opens_at=(v->>'opens')::timestamptz,closes_at=(v->>'closes')::timestamptz,internship_issue_after=(v->>'issue_after')::timestamptz,internship_admin_clearance=v->>'clearance'='true',capacity=coalesce((v->>'capacity')::integer,120),registration_mode=case when v->>'published'='true' then 'internal' else 'closed' end,published=v->>'published'='true',academic_status=case when v->>'published'='true' then 'active' else 'draft' end where id=target;

 elsif op='config_domain' then

 if coalesce(v->>'slug','') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(trim(coalesce(v->>'title','')))<2 or length(trim(coalesce(v->>'summary','')))<10 then return '{"status":"invalid"}';end if;

 insert into public.internship_domains(slug,title,category,summary,duration,delivery,published,enrollment_enabled,fee_minor,currency) values(v->>'slug',v->>'title',coalesce(v->>'category','Professional learning'),v->>'summary','Four weeks','Virtual',v->>'published'='true',v->>'published'='true',100000,'INR') on conflict(slug) do update set title=excluded.title,summary=excluded.summary,published=excluded.published,enrollment_enabled=excluded.enrollment_enabled,fee_minor=100000 returning id into target;

 elsif op='config_option' then

 if d is null or length(trim(coalesce(v->>'title','')))<2 or length(trim(coalesce(v->>'issuer','')))<2 or coalesce(v->>'url','') !~ '^https://[^/[:space:]@]+(/[^[:space:]]*)?$' then return '{"status":"invalid"}';end if;

 if target is null then insert into public.internship_credential_options(domain_id,title,issuer,url,description,active) values(d,v->>'title',v->>'issuer',v->>'url',coalesce(v->>'description',''),v->>'active'='true') returning id into target;

 else update public.internship_credential_options set title=v->>'title',issuer=v->>'issuer',url=v->>'url',description=coalesce(v->>'description',''),active=v->>'active'='true' where id=target and domain_id=d;end if;

 elsif op='config_template' then

 if v->>'kind' not in('internship_completion','internship_appreciation','internship_recommendation') or length(trim(coalesce(v->>'signatory','')))<2 or length(trim(coalesce(v->>'version','')))<1 or length(trim(coalesce(v->>'body',''))) not between 20 and 2500 then return '{"status":"invalid"}';end if;

 if exists(select from public.internship_document_templates where kind=v->>'kind' and version=v->>'version') then return '{"status":"new_version_required"}';end if;

 update public.internship_document_templates set active=false where kind=v->>'kind';

 insert into public.internship_document_templates(kind,version,body,signatory,approved_by) values(v->>'kind',v->>'version',v->>'body',v->>'signatory',auth.uid()) returning id into target;

 elsif op='config_opportunity' then

 foreach field in array array['title','description','skills','deliverables','compensation','eligibility'] loop if length(trim(coalesce(v->>field,'')))<3 then return '{"status":"required"}';end if;end loop;

 if target is null then insert into public.internship_opportunities(title,description,skills,deliverables,apply_by,work_by,compensation,eligibility,positions,published,created_by) values(v->>'title',v->>'description',v->>'skills',v->>'deliverables',(v->>'apply_by')::timestamptz,(v->>'work_by')::timestamptz,v->>'compensation',v->>'eligibility',(v->>'positions')::integer,v->>'published'='true',auth.uid()) returning id into target;

 else update public.internship_opportunities set title=v->>'title',description=v->>'description',skills=v->>'skills',deliverables=v->>'deliverables',apply_by=(v->>'apply_by')::timestamptz,work_by=(v->>'work_by')::timestamptz,compensation=v->>'compensation',eligibility=v->>'eligibility',positions=(v->>'positions')::integer,published=v->>'published'='true' where id=target;end if;

 elsif op='config_reissue' then

 if length(trim(coalesce(v->>'reason','')))<5 or length(trim(coalesce(v->>'name',''))) not between 2 and 140 then return '{"status":"reason_required"}';end if;

 perform 1 from public.enrollments where id=(v->>'enrollment')::uuid for update;

 update public.issued_documents set status='revoked',revoked_at=now(),revocation_reason=v->>'reason' where enrollment_id=(v->>'enrollment')::uuid and internship_application_id is not null and status='valid';

 update public.profiles set display_name=trim(v->>'name') where id=(select user_id from public.enrollments where id=(v->>'enrollment')::uuid);

 insert into public.internship_completion_applications(enrollment_id,generation) select (v->>'enrollment')::uuid,coalesce(max(generation),0)+1 from public.internship_completion_applications where enrollment_id=(v->>'enrollment')::uuid;

 target:=(v->>'enrollment')::uuid;

 elsif op='config_clearance' then

 if length(trim(coalesce(v->>'reason','')))<5 then return '{"status":"reason_required"}';end if;

 insert into public.completion_approvals(enrollment_id,approver_id,status,threshold) values((v->>'enrollment')::uuid,auth.uid(),'approved',100);target:=(v->>'enrollment')::uuid;

 elsif op='config_revoke' then

 if length(trim(coalesce(v->>'reason','')))<5 then return '{"status":"reason_required"}';end if;

 update public.issued_documents set status='revoked',revoked_at=now(),revocation_reason=v->>'reason' where id=target and internship_application_id is not null;

 else return '{"status":"invalid"}';end if;

 insert into public.audit_logs(actor_id,action,entity_id) values(auth.uid(),'internship.'||op,target);

 return jsonb_build_object('status','ok','id',target);

end $$;

create function public.ssg_internship(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select case when p_action like 'config_%' then ssg_private.internship_config(p_action,p_data) else ssg_private.internship(p_action,p_data) end$$;

revoke all on function ssg_private.internship_config(text,jsonb) from public,anon,authenticated;

grant execute on function ssg_private.internship_config(text,jsonb) to authenticated;

revoke all on function ssg_private.internship_staff(),ssg_private.internship_owner(uuid),ssg_private.internship_eligibility(uuid),ssg_private.internship(text,jsonb),public.ssg_internship(text,jsonb) from public,anon,authenticated;

grant usage on schema ssg_private to authenticated;

grant execute on function ssg_private.internship_staff(),ssg_private.internship_owner(uuid),ssg_private.internship(text,jsonb),public.ssg_internship(text,jsonb) to authenticated;



insert into storage.buckets(id,name,public,file_size_limit) values('internship-evidence','internship-evidence',false,52428800),('internship-documents','internship-documents',false,10485760) on conflict(id) do nothing;

create function ssg_private.internship_file_access(object_name text,writing boolean default false) returns boolean language sql stable security definer set search_path='' as $$

 select exists(select from public.internship_files f where f.path=object_name and ((not writing and ssg_private.internship_staff()) or (ssg_private.internship_owner(f.enrollment_id) and (not writing or (f.uploaded_at is null and f.created_at>now()-interval '1 hour')))))

$$;

create function ssg_private.internship_document_access(object_name text,writing boolean default false) returns boolean language sql stable security definer set search_path='' as $$

 select exists(select from public.issued_documents d where d.internship_application_id is not null and d.enrollment_id::text||'/'||d.id::text||'.pdf'=object_name and ssg_private.internship_owner(d.enrollment_id) and ((not writing and d.status in('draft','valid')) or (writing and d.status='draft' and ssg_private.internship_eligibility(d.enrollment_id)->>'eligible'='true')))

$$;

revoke all on function ssg_private.internship_file_access(text,boolean),ssg_private.internship_document_access(text,boolean) from public,anon,authenticated;

grant execute on function ssg_private.internship_file_access(text,boolean),ssg_private.internship_document_access(text,boolean) to authenticated;

create policy internship_evidence_insert on storage.objects for insert to authenticated with check(bucket_id='internship-evidence' and ssg_private.internship_file_access(name,true));

create policy internship_evidence_read on storage.objects for select to authenticated using(bucket_id='internship-evidence' and ssg_private.internship_file_access(name,false));

create policy internship_document_insert on storage.objects for insert to authenticated with check(bucket_id='internship-documents' and ssg_private.internship_document_access(name,true));

create policy internship_document_read on storage.objects for select to authenticated using(bucket_id='internship-documents' and ssg_private.internship_document_access(name,false));



-- Keep IDs and public URLs stable while using the requested labels.

update public.internship_domains set title=case slug when 'python-programming' then 'Python Development' when 'mobile-app-development' then 'App Development' when 'cloud-devops' then 'Cloud & DevOps' else title end,fee_minor=100000,currency='INR';

-- An unpublished roadmap, never an overwrite of the existing December cohort.

insert into public.batches(code,starts_at,opens_at,closes_at,ends_at,published,registration_mode,academic_status,announcement_enabled,internship_issue_after)

 values('SSG-JAN-2027','2027-01-15 00:00:00+05:30','2026-12-20 00:00:00+05:30','2027-01-14 23:59:59+05:30','2027-02-12 23:59:59+05:30',false,'closed','draft',false,'2027-02-12 23:59:59+05:30') on conflict(code) do nothing;



insert into public.weekly_modules(batch_id,domain_id,week_number,title)

 select b.id,d.id,w,'Week '||w from public.batches b cross join public.internship_domains d cross join generate_series(1,4) w

 where b.code='SSG-JAN-2027' on conflict(batch_id,domain_id,week_number) do nothing;

insert into public.assignments(module_id,batch_id,domain_id,title,weekly_primary,due_at,task_requirements)

 select m.id,m.batch_id,m.domain_id,case m.week_number when 1 then 'Scope and foundations' when 2 then 'Implementation' when 3 then 'Testing and refinement' else 'Final project and documentation' end,true,

 b.starts_at+make_interval(days=>m.week_number*7)+interval '23 hours 59 minutes 59 seconds',

 jsonb_build_array(jsonb_build_object('id','week-'||m.week_number,'title',d.title||' — Week '||m.week_number,'instructions','Draft for staff review. Project direction: '||coalesce(d.project,'Define the approved domain project and deliverables before publication.')||' Document your implementation, validation and observations. Staff must confirm this week’s specific scope and required evidence before publishing.','required',true,'required_fields',jsonb_build_array('explanation','methodology','results','files')))

 from public.weekly_modules m join public.batches b on b.id=m.batch_id join public.internship_domains d on d.id=m.domain_id

 where b.code='SSG-JAN-2027' and not exists(select from public.assignments a where a.module_id=m.id and a.weekly_primary);



do $protect$declare fn text;begin

 if to_regprocedure('ssg_private.student_services(uuid,text,jsonb)') is not null then

 select pg_get_functiondef('ssg_private.student_services(uuid,text,jsonb)'::regprocedure) into fn;

 fn:=replace(fn,'  update public.profiles set display_name=new_name', $guard$  if exists(select from public.issued_documents d where d.user_id=u.id and d.status='valid' and d.internship_application_id is not null) and new_name is distinct from (select display_name from public.profiles where id=u.id) then return '{"status":"name_locked"}';end if;

  update public.profiles set display_name=new_name$guard$);

 execute fn;end if;

end $protect$;

commit;

