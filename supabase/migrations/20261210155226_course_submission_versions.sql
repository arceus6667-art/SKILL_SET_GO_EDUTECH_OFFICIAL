begin;
create function ssg_private.course_admin() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and auth.jwt()->>'aal'='aal2' and exists(select from public.user_roles r join public.profiles p on p.id=r.user_id join auth.users u on u.id=p.id where p.id=auth.uid() and p.status='active' and u.email_confirmed_at is not null and r.role in ('super_admin','administrator'))
$$;
revoke all on function ssg_private.course_admin() from public,anon;
grant execute on function ssg_private.course_admin() to authenticated;
create or replace function ssg_private.course_staff() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and auth.jwt()->>'aal'='aal2' and exists(select from public.user_roles r join public.profiles p on p.id=r.user_id join auth.users u on u.id=p.id where p.id=auth.uid() and p.status='active' and u.email_confirmed_at is not null and r.role in ('super_admin','administrator','reviewer'))
$$;
create table public.course_submission_versions (
 id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references public.course_enrollments(id),
 slot text not null check(slot in ('external_1','external_2','practical_1','practical_2','practical_3')), version integer not null check(version>0),
 object_path text not null unique, file_name text not null, mime_type text not null, byte_size bigint not null check(byte_size between 1 and 52428800),
 issuer_url text check(issuer_url is null or (length(issuer_url)<=1500 and issuer_url ~ '^https://[^[:space:]]+$')),
 certificate_id text check(length(certificate_id)<=200), dax_query text check(length(dax_query)<=20000), validation_note text check(length(validation_note)<=4000), findings text check(length(findings)<=8000),
 submitted_at timestamptz not null default now(), unique(enrollment_id,slot,version)
);
alter table public.course_evidence add column current_version_id uuid references public.course_submission_versions(id);
create index course_evidence_version_idx on public.course_evidence(current_version_id);
create table public.course_reviews (
 id uuid primary key default gen_random_uuid(), submission_id uuid not null references public.course_submission_versions(id),
 decision text not null check(decision in ('approved','changes_requested')), feedback text not null default '', admin_note text not null default '',
 checklist jsonb not null default '{}', reviewer_id uuid not null references auth.users(id), decided_at timestamptz not null default now()
);
create index course_reviews_submission_idx on public.course_reviews(submission_id);
create index course_reviews_reviewer_idx on public.course_reviews(reviewer_id);
create table ssg_private.course_upload_tickets (
 id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references public.course_enrollments(id), slot text not null,
 object_path text not null unique, file_name text not null, mime_type text not null, byte_size bigint not null,
 expected_version integer not null, details jsonb not null, expires_at timestamptz not null default now()+interval '30 minutes', completed_at timestamptz
);
create index course_upload_enrollment_idx on ssg_private.course_upload_tickets(enrollment_id);
alter table ssg_private.course_upload_tickets enable row level security;
revoke all on ssg_private.course_upload_tickets from public,anon,authenticated;
create table public.course_datasets (
 course_id uuid primary key references public.courses(id), classroom_path text not null, original_path text not null,
 classroom_sha256 text not null, original_sha256 text not null, description text not null,
 approved_at timestamptz, approved_by uuid references auth.users(id)
);
create index course_datasets_approver_idx on public.course_datasets(approved_by);
alter table public.course_submission_versions enable row level security;
alter table public.course_reviews enable row level security;
alter table public.course_datasets enable row level security;
revoke all on public.course_submission_versions,public.course_reviews,public.course_datasets from public,anon,authenticated;
grant select on public.course_submission_versions,public.course_reviews,public.course_datasets to authenticated;
create policy course_versions_read on public.course_submission_versions for select to authenticated using(ssg_private.course_owner(enrollment_id) or ssg_private.course_staff());
create policy course_reviews_staff on public.course_reviews for select to authenticated using(ssg_private.course_staff());
create policy course_datasets_read on public.course_datasets for select to authenticated using(ssg_private.course_staff() or (approved_at is not null and exists(select from public.course_enrollments e where e.course_id=course_datasets.course_id and ssg_private.course_owner(e.id) and e.name_confirmed_at is not null)));
-- Preserve any evidence already submitted in the foundation phase.
insert into public.course_submission_versions(enrollment_id,slot,version,object_path,file_name,mime_type,byte_size,submitted_at)
select enrollment_id,slot,1,object_path,'course-submission.pdf','application/pdf',coalesce((o.metadata->>'size')::bigint,1),e.submitted_at from public.course_evidence e left join storage.objects o on o.bucket_id='course-evidence' and o.name=e.object_path;
update public.course_evidence e set current_version_id=v.id from public.course_submission_versions v where e.object_path=v.object_path;
insert into public.course_reviews(submission_id,decision,feedback,reviewer_id,decided_at)
select current_version_id,status,coalesce(feedback,''),reviewed_by,reviewed_at from public.course_evidence where reviewed_by is not null and status in ('approved','changes_requested');
update storage.buckets set file_size_limit=52428800,allowed_mime_types=array['application/pdf','image/png','image/jpeg','application/octet-stream','application/zip'] where id='course-evidence';
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('course-datasets','course-datasets',false,52428800,array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
-- Future uploads must have a bounded reservation. Existing versions remain immutable.
create or replace function ssg_private.course_upload_path(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select ssg_private.course_identity() and (
 exists(select from ssg_private.course_upload_tickets t where t.object_path=p_path and t.completed_at is null and t.expires_at>now() and ssg_private.course_owner(t.enrollment_id))
 or exists(select from public.course_submission_versions v where v.object_path=p_path and ssg_private.course_owner(v.enrollment_id)))
$$;
drop policy course_file_insert on storage.objects;
create policy course_file_insert on storage.objects for insert to authenticated with check(bucket_id='course-evidence' and exists(select from ssg_private.course_upload_tickets t where t.object_path=name and t.expires_at>now() and t.completed_at is null and ssg_private.course_owner(t.enrollment_id)));
-- The policy above needs a narrow helper rather than exposing reservation rows.
create function ssg_private.course_reserved_path(p_path text) returns boolean language sql stable security definer set search_path='' as $$select exists(select from ssg_private.course_upload_tickets t where t.object_path=p_path and t.expires_at>now() and t.completed_at is null and ssg_private.course_owner(t.enrollment_id))$$;
revoke all on function ssg_private.course_reserved_path(text) from public,anon;
grant execute on function ssg_private.course_reserved_path(text) to authenticated;
alter policy course_file_insert on storage.objects with check(bucket_id='course-evidence' and ssg_private.course_reserved_path(name));
drop policy course_file_orphan_remove on storage.objects;
create policy course_file_orphan_remove on storage.objects for delete to authenticated using(bucket_id='course-evidence' and ssg_private.course_reserved_path(name) and not exists(select from public.course_submission_versions v where v.object_path=name));
create policy course_dataset_read on storage.objects for select to authenticated using(bucket_id='course-datasets' and (ssg_private.course_staff() or exists(select from public.course_datasets d where d.classroom_path=name and d.approved_at is not null and exists(select from public.course_enrollments e where e.course_id=d.course_id and ssg_private.course_owner(e.id) and e.name_confirmed_at is not null))));

alter function ssg_private.course_action(text,jsonb) rename to course_foundation_action;
revoke all on function ssg_private.course_foundation_action(text,jsonb) from authenticated;
create function ssg_private.course_action(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.course_enrollments; ev public.course_evidence; v public.course_submission_versions; t ssg_private.course_upload_tickets; next_id uuid; extension text; keys text[]; k text; decision text; meta jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in to continue.'; end if;
 if p_action='configure' then
  if not coalesce(ssg_private.course_admin(),false) then raise exception 'Administrator verification is required.'; end if;
  return ssg_private.course_foundation_action(p_action,p_data);
 end if;
 if p_action='approve_dataset' then
  if not coalesce(ssg_private.course_admin(),false) then raise exception 'Administrator verification is required.'; end if;
  update public.course_datasets d set approved_at=now(),approved_by=auth.uid() where course_id=(select id from public.courses where slug='power-bi-applied-analytics') and exists(select from storage.objects o where o.bucket_id='course-datasets' and o.name=d.classroom_path);
  if not found then raise exception 'The classroom dataset is not uploaded.'; end if;
  insert into public.course_audit(actor_id,action) values(auth.uid(),'course.dataset_approved');
  return '{"ok":true}';
 end if;
 if p_action='review' then
  if not coalesce(ssg_private.course_staff(),false) then raise exception 'Reviewer verification is required.'; end if;
  select * into ev from public.course_evidence where id=(p_data->>'id')::uuid for update;
  if not found or ev.current_version_id is distinct from (p_data->>'submission_id')::uuid then raise exception 'This submission changed. Refresh before reviewing.'; end if;
  select * into v from public.course_submission_versions where id=ev.current_version_id;
  decision:=p_data->>'status';
  if decision is null or decision not in ('approved','changes_requested') or length(coalesce(p_data->>'feedback',''))>4000 or length(coalesce(p_data->>'admin_note',''))>4000 then raise exception 'Invalid review.'; end if;
  if decision='changes_requested' and length(btrim(coalesce(p_data->>'feedback','')))<3 then raise exception 'Give the learner a reason for the requested changes.'; end if;
  if decision='approved' and ev.status<>'pending_review' then raise exception 'Only a pending current submission can be approved.'; end if;
  keys:=case v.slot when 'practical_1' then array['employee_key','status_logic','measures','evaluate','validation','pbix'] when 'practical_2' then array['cards','labels','formatting','conditional','slicer'] when 'practical_3' then array['page','kpis','department','breakdown','hire_trend','slicer','findings'] else array['name','title','issuer'] end;
  if v.slot like 'external_%' and (v.issuer_url is not null or v.certificate_id is not null) then keys:=keys||array['verification']; end if;
  if decision='approved' then foreach k in array keys loop if p_data->'checklist'->>k is distinct from 'true' then raise exception 'Complete every review checklist item before approving.'; end if; end loop; end if;
  insert into public.course_reviews(submission_id,decision,feedback,admin_note,checklist,reviewer_id) values(v.id,decision,coalesce(p_data->>'feedback',''),coalesce(p_data->>'admin_note',''),coalesce(p_data->'checklist','{}'),auth.uid());
  update public.course_evidence set status=decision,feedback=nullif(p_data->>'feedback',''),reviewed_at=now(),reviewed_by=auth.uid() where id=ev.id;
  insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),ev.enrollment_id,'course.version_reviewed',jsonb_build_object('submission_id',v.id,'version',v.version,'slot',v.slot,'status',decision));
  return '{"ok":true}';
 end if;
 if p_action='submit' then raise exception 'Use the authorized upload and finalization flow.'; end if;
 if p_action='upload_status' then
  select * into t from ssg_private.course_upload_tickets where id=(p_data->>'id')::uuid;
  if not found or not coalesce(ssg_private.course_owner(t.enrollment_id),false) then raise exception 'Upload not found.'; end if;
  return jsonb_build_object('id',t.id,'object_path',t.object_path,'mime_type',t.mime_type,'byte_size',t.byte_size,'file_name',t.file_name);
 end if;
 if p_action<>'prepare_upload' then return ssg_private.course_foundation_action(p_action,p_data); end if;
 select * into e from public.course_enrollments where user_id=auth.uid() and course_id=(select id from public.courses where slug='power-bi-applied-analytics') for update;
 if not coalesce(ssg_private.course_owner(e.id),false) or e.name_confirmed_at is null then raise exception 'Confirm your certificate name before uploading.'; end if;
 if coalesce(p_data->>'slot','') not in ('external_1','external_2','practical_1','practical_2','practical_3') then raise exception 'Unknown assignment slot.'; end if;
 select * into ev from public.course_evidence where enrollment_id=e.id and slot=p_data->>'slot';
 if found and ev.status<>'changes_requested' then raise exception 'This item is already pending or approved. Staff must return it before resubmission.'; end if;
 if (select count(*) from ssg_private.course_upload_tickets where enrollment_id=e.id and completed_at is null and expires_at>now())>=5 then raise exception 'Too many unfinished uploads. Retry later.'; end if;
 if length(coalesce(p_data->>'file_name','')) not between 1 and 180 or coalesce((p_data->>'byte_size')::bigint,0) not between 5 and 52428800 then raise exception 'File must be between 5 bytes and 50 MB.'; end if;
 if p_data->>'slot' like 'external_%' then
  extension:=case p_data->>'mime_type' when 'application/pdf' then 'pdf' when 'image/png' then 'png' when 'image/jpeg' then 'jpg' else null end;
  if extension is null or (p_data->>'byte_size')::bigint>10485760 then raise exception 'Upload a PDF, PNG or JPEG up to 10 MB.'; end if;
  if coalesce(p_data->>'issuer_url','')<>'' and (length(p_data->>'issuer_url')>1500 or p_data->>'issuer_url'!~'^https://[^[:space:]]+$') then raise exception 'Use a valid HTTPS verification URL.'; end if;
  if length(coalesce(p_data->>'certificate_id',''))>200 then raise exception 'Certificate ID is too long.'; end if;
 else
  extension:='pbix';
  if p_data->>'mime_type' is distinct from 'application/octet-stream' or p_data->>'file_name' !~* '\.pbix$' then raise exception 'Upload a separate .pbix file for this assignment.'; end if;
  if p_data->>'slot'='practical_1' and (length(btrim(coalesce(p_data->>'dax_query','')))<8 or length(coalesce(p_data->>'dax_query',''))>20000 or p_data->>'dax_query' !~* '\mEVALUATE\M' or length(btrim(coalesce(p_data->>'validation_note','')))<10 or length(coalesce(p_data->>'validation_note',''))>4000) then raise exception 'Include your EVALUATE query and number-checking note.'; end if;
  if p_data->>'slot'='practical_3' and (length(btrim(coalesce(p_data->>'findings','')))<20 or length(coalesce(p_data->>'findings',''))>8000) then raise exception 'Include two findings from your report.'; end if;
 end if;
 next_id:=gen_random_uuid();
 insert into ssg_private.course_upload_tickets(id,enrollment_id,slot,object_path,file_name,mime_type,byte_size,expected_version,details)
 values(next_id,e.id,p_data->>'slot',e.id::text||'/'||next_id::text||'.'||extension,p_data->>'file_name',p_data->>'mime_type',(p_data->>'byte_size')::bigint,coalesce((select version from public.course_submission_versions where id=ev.current_version_id),0),p_data-'server_secret');
 return jsonb_build_object('id',next_id,'object_path',e.id::text||'/'||next_id::text||'.'||extension,'mime_type',p_data->>'mime_type');
end $$;
revoke all on function ssg_private.course_action(text,jsonb) from public,anon;
grant execute on function ssg_private.course_action(text,jsonb) to authenticated;

create function ssg_private.course_finish(p_ticket uuid,p_secret text) returns jsonb language plpgsql security definer set search_path='' as $$
declare t ssg_private.course_upload_tickets; e public.course_evidence; v public.course_submission_versions; meta jsonb;
begin
 if auth.uid() is null or not exists(select from ssg_private.gateway_credentials where digest=pg_catalog.sha256(pg_catalog.convert_to(p_secret,'UTF8'))) then raise exception 'Server file verification is required.'; end if;
 select * into t from ssg_private.course_upload_tickets where id=p_ticket for update;
 if not found or not coalesce(ssg_private.course_owner(t.enrollment_id),false) then raise exception 'Upload not found.'; end if;
 if t.completed_at is not null then return '{"ok":true}'; end if;
 if t.expires_at<now() then raise exception 'This upload expired. Start again.'; end if;
 perform 1 from public.course_enrollments where id=t.enrollment_id for update;
 select * into e from public.course_evidence where enrollment_id=t.enrollment_id and slot=t.slot for update;
 if found and (e.status<>'changes_requested' or coalesce((select version from public.course_submission_versions where id=e.current_version_id),0)<>t.expected_version) then raise exception 'This task changed while uploading. Refresh.'; end if;
 select metadata into meta from storage.objects where bucket_id='course-evidence' and name=t.object_path;
 if not found or (meta->>'size')::bigint is distinct from t.byte_size or meta->>'mimetype' is distinct from t.mime_type then raise exception 'Uploaded file does not match its reservation.'; end if;
 insert into public.course_submission_versions(enrollment_id,slot,version,object_path,file_name,mime_type,byte_size,issuer_url,certificate_id,dax_query,validation_note,findings)
 values(t.enrollment_id,t.slot,t.expected_version+1,t.object_path,t.file_name,t.mime_type,t.byte_size,nullif(t.details->>'issuer_url',''),nullif(t.details->>'certificate_id',''),nullif(t.details->>'dax_query',''),nullif(t.details->>'validation_note',''),nullif(t.details->>'findings','')) returning * into v;
 insert into public.course_evidence(enrollment_id,slot,object_path,current_version_id) values(t.enrollment_id,t.slot,t.object_path,v.id)
 on conflict(enrollment_id,slot) do update set object_path=excluded.object_path,current_version_id=v.id,status='pending_review',feedback=null,submitted_at=now(),reviewed_at=null,reviewed_by=null;
 update ssg_private.course_upload_tickets set completed_at=now() where id=t.id;
 insert into public.course_audit(actor_id,enrollment_id,action,detail) values(auth.uid(),t.enrollment_id,'course.version_submitted',jsonb_build_object('submission_id',v.id,'slot',v.slot,'version',v.version));
 return jsonb_build_object('ok',true,'submission_id',v.id,'version',v.version);
end $$;
revoke all on function ssg_private.course_finish(uuid,text) from public,anon;
grant execute on function ssg_private.course_finish(uuid,text) to authenticated;
create function public.ssg_course_finish(p_ticket uuid,p_secret text) returns jsonb language sql security invoker set search_path='' as $$select ssg_private.course_finish(p_ticket,p_secret)$$;
revoke all on function public.ssg_course_finish(uuid,text) from public,anon;
grant execute on function public.ssg_course_finish(uuid,text) to authenticated;
commit;
