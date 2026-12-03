begin;
alter table public.batches add column ends_at timestamptz,
 add column submissions_open_at timestamptz,
 add column flexible_completion boolean not null default false,
 add column allowed_domain_ids uuid[],
 add column completion_credentials text[] not null default '{}' check(completion_credentials <@ array['experience_letter','letter_of_recommendation','certificate_of_completion']),
 add column academic_status text not null default 'active' check(academic_status in ('draft','active','completed','archived')),
 add column pass_percent numeric(5,2) check(pass_percent between 0 and 100),
 add check(ends_at is null or ends_at>starts_at),
 add check(submissions_open_at is null or ends_at is null or submissions_open_at<ends_at);
alter table public.internship_domains add column archived_at timestamptz;
alter table public.assignments add column archived_at timestamptz;
alter table public.learning_resources add column archived_at timestamptz;
create table ssg_private.curriculum_versions (
 id bigint generated always as identity primary key,
 record_id uuid not null, actor_id uuid references public.profiles(id),
 entity text not null check(entity in ('assignments','learning_resources','batches','internship_domains')),
 snapshot jsonb not null, changed_at timestamptz not null default clock_timestamp()
);
alter table ssg_private.curriculum_versions enable row level security;
revoke all on ssg_private.curriculum_versions from public,anon,authenticated;
create index curriculum_version_history_idx on ssg_private.curriculum_versions(record_id,changed_at desc);
create function ssg_private.curriculum_history() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new is distinct from old then
   insert into ssg_private.curriculum_versions(record_id,actor_id,entity,snapshot)
   values(old.id,auth.uid(),tg_table_name,to_jsonb(old));
 end if;
 return new;
end $$;
revoke all on function ssg_private.curriculum_history() from public,anon,authenticated;
create trigger assignment_history before update on public.assignments for each row execute function ssg_private.curriculum_history();
create trigger resource_history before update on public.learning_resources for each row execute function ssg_private.curriculum_history();
create trigger domain_history before update on public.internship_domains for each row execute function ssg_private.curriculum_history();
create trigger batch_history before update on public.batches for each row execute function ssg_private.curriculum_history();

create function ssg_private.academic_staff() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(ssg_private.admin_role() in ('super_admin','administrator','reviewer'),false)
$$;
revoke all on function ssg_private.academic_staff() from public,anon,authenticated;
grant execute on function ssg_private.academic_staff() to authenticated;
update storage.buckets set file_size_limit=10485760,
 allowed_mime_types=array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 'application/zip','image/png','image/jpeg','image/webp','text/csv','application/json']
 where id='learning-resources' and not public;
create policy academic_material_upload on storage.objects for insert to authenticated with check (
 bucket_id='learning-resources' and ssg_private.academic_staff() and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'
 and split_part(name,'/',1)=auth.uid()::text
);
create policy academic_material_read on storage.objects for select to authenticated using (
 bucket_id='learning-resources' and ssg_private.academic_staff()
);
create policy academic_submitted_file_read on storage.objects for select to authenticated using (
 bucket_id='assignment-submissions' and ssg_private.academic_staff()
);
-- Existing learner references remain resolvable when a domain is withdrawn from the catalogue.
create policy enrolled_domain_read on public.internship_domains for select to authenticated using (
 id in (select e.domain_id from ssg_private.student_enrollments() e)
);
alter policy ssg_resource_scope on public.learning_resources using (
 archived_at is null and published_at<=now() and exists(select from ssg_private.student_enrollments() e
 where (learning_resources.domain_id is null or learning_resources.domain_id=e.domain_id)
 and (learning_resources.batch_id is null or learning_resources.batch_id=e.batch_id)
 and (learning_resources.module_id is null or exists(select from public.weekly_modules m
 where m.id=learning_resources.module_id and (m.batch_id,m.domain_id)=(e.batch_id,e.domain_id) and m.published_at<=now())))
);

-- Wrap the paid intake's existing function so a rejected domain still returns its normal closed state.
alter function ssg_private.paid_intake(text,text,text,jsonb) rename to paid_intake_v1;
revoke all on function ssg_private.paid_intake_v1(text,text,text,jsonb) from public,anon,authenticated;
create function ssg_private.paid_intake(p_secret text,p_bucket text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if p_action='begin' and exists(select from ssg_private.gateway_credentials where digest=sha256(convert_to(p_secret,'UTF8'))) then
   perform b.id from public.batches b where b.code=p_data->>'batch' for update;
 if exists(select from public.batches b join public.internship_domains d on d.slug=p_data->>'domain'
 where b.code=p_data->>'batch' and (b.academic_status<>'active' or (b.allowed_domain_ids is not null and not(d.id=any(b.allowed_domain_ids))))) then
 return '{"status":"closed"}';
 end if;
 end if;
 return ssg_private.paid_intake_v1(p_secret,p_bucket,p_action,p_data);
end $$;
revoke all on function ssg_private.paid_intake(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.paid_intake(text,text,text,jsonb) to anon;
create or replace function public.ssg_paid_intake(p_secret text,p_bucket text,p_action text,p_data jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select ssg_private.paid_intake(p_secret,p_bucket,p_action,p_data) $$;

create function ssg_private.curriculum_write(op text,v jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare staff text:=ssg_private.admin_role(); target uuid:=(v->>'id')::uuid;
 b uuid:=(v->>'batch')::uuid; d uuid:=(v->>'domain')::uuid; m uuid;
 task public.assignments; resource public.learning_resources; batch_record public.batches;
 week smallint:=(v->>'week')::smallint; item_path text:=nullif(v->>'path',''); source_url text:=nullif(v->>'url','');
 heading text:=trim(coalesce(v->>'title','')); lifecycle text:=v->>'state'; due timestamptz:=(v->>'due')::timestamptz;
 allowed uuid[]; file_mime text; c text; saved uuid;
begin
 if staff is null or staff not in ('super_admin','administrator','reviewer')
   or (staff='reviewer' and op in ('domain','batch','extension')) then return '{"status":"denied"}'; end if;
 if op='domain' then
   if length(heading) not between 2 and 150 or coalesce(v->>'slug','') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     or lifecycle not in ('draft','published','archived') then return '{"status":"invalid"}'; end if;
   if target is null then
     insert into public.internship_domains(slug,title,category,summary,duration,delivery,published,enrollment_enabled,archived_at)
       values(v->>'slug',heading,left(v->>'category',120),left(v->>'summary',1500),'One month','Virtual',lifecycle='published',lifecycle='published' and v->>'enabled'='yes',
       case when lifecycle='archived' then now() end) returning id into target;
   else
     update public.internship_domains set title=heading,category=left(v->>'category',120),summary=left(v->>'summary',1500),
       published=lifecycle='published',enrollment_enabled=lifecycle='published' and v->>'enabled'='yes',
       archived_at=case when lifecycle='archived' then coalesce(archived_at,now()) end,updated_at=now()
     where id=target and slug=v->>'slug' returning id into saved;
     if saved is null then return '{"status":"missing"}'; end if;
   end if;
 elsif op='batch' then
   if coalesce(v->>'code','') !~ '^[A-Za-z0-9/-]{2,64}$' or lifecycle not in ('draft','active','completed','archived') then return '{"status":"invalid"}'; end if;
   select array_agg(distinct x::uuid) into allowed from jsonb_array_elements_text(coalesce(v->'domains','[]')) t(x);
   if allowed is not null and (select count(*) from public.internship_domains where id=any(allowed))<>cardinality(allowed) then return '{"status":"invalid"}'; end if;
   if target is null then
      insert into public.batches(code,opens_at,closes_at,starts_at) values(v->>'code',(v->>'opens')::timestamptz,(v->>'closes')::timestamptz,(v->>'starts')::timestamptz) returning id into target;
   end if;
   update public.batches set opens_at=(v->>'opens')::timestamptz,closes_at=(v->>'closes')::timestamptz,starts_at=(v->>'starts')::timestamptz,
     ends_at=(v->>'ends')::timestamptz,submissions_open_at=(v->>'submissions_open')::timestamptz,capacity=(v->>'capacity')::integer,
     allowed_domain_ids=allowed,flexible_completion=v->>'flexible'='yes',pass_percent=(v->>'pass_percent')::numeric,
     academic_status=lifecycle,published=lifecycle='active',announcement_enabled=v->>'announce'='yes',
     registration_mode=case when lifecycle='active' and v->>'enabled'='yes' then 'internal' else 'closed' end,
     completion_credentials=array(select jsonb_array_elements_text(coalesce(v->'credentials','[]'))),updated_at=now()
     where id=target and code=v->>'code' returning id into saved;
   if saved is null then return '{"status":"missing"}'; end if;
 elsif op in ('task','resource','extension') then
   if op='task' or op='extension' then
     select * into task from public.assignments where id=target for update;
     if target is not null and task.id is null then return '{"status":"missing"}'; end if;
     if op='extension' then
       if due is null or task.due_at is null or due<=greatest(task.due_at,now()) or not task.extensions_allowed or task.archived_at is not null then return '{"status":"invalid"}'; end if;
       update public.assignments set due_at=due,updated_at=now() where id=target;
       insert into public.student_notifications(enrollment_id,assignment_id,kind,title,body)
       select e.id,target,'deadline_reminder','Assignment deadline extended',task.title from public.enrollments e
       where e.batch_id=task.batch_id and e.domain_id=task.domain_id and e.status='active';
     end if;
   elsif target is not null then
     select * into resource from public.learning_resources where id=target for update;
     if not found then return '{"status":"missing"}'; end if;
   end if;
   if op<>'extension' then
     if lifecycle not in ('draft','published','archived') or length(heading) not between 2 and 160 then return '{"status":"invalid"}'; end if;
     if item_path is not null then
       select o.metadata->>'mimetype' into file_mime from storage.objects o where o.bucket_id='learning-resources' and o.name=item_path
        and split_part(o.name,'/',1)=auth.uid()::text and (o.metadata->>'size')::bigint between 1 and 10485760;
       if file_mime is null then return '{"status":"file"}'; end if;
     end if;
     if op='task' then
       select * into batch_record from public.batches where id=b;
       if batch_record.id is null or d is null or week is null or week not between 1 and 4 or due is null
         or not exists(select from public.internship_domains where id=d)
         or (batch_record.allowed_domain_ids is not null and not(d=any(batch_record.allowed_domain_ids))) then return '{"status":"invalid"}'; end if;
       if target is not null and (task.batch_id,task.domain_id) is distinct from (b,d) then return '{"status":"locked"}'; end if;
       if target is not null and exists(select from public.submissions s where s.assignment_id=target)
        and (lifecycle='draft' or task.max_marks<>(v->>'marks')::smallint) then return '{"status":"locked"}'; end if;
       insert into public.weekly_modules(batch_id,domain_id,week_number,title,published_at)
       values(b,d,week,'Week '||week,case when lifecycle='published' then now() end)
       on conflict(batch_id,domain_id,week_number) do update set published_at=coalesce(public.weekly_modules.published_at,excluded.published_at)
       returning id into m;
       if target is not null and task.module_id<>m then raise exception 'Existing tasks retain their original week'; end if;
       if target is null then
         insert into public.assignments(module_id,batch_id,domain_id,title) values(m,b,d,heading) returning id into target;
       end if;
       update public.assignments set title=heading,due_at=due,instructions=left(v->>'instructions',16000),deliverables=left(v->>'deliverables',4000),
         submission_requirements=left(v->>'rules',4000),max_marks=(v->>'marks')::smallint,
         submission_methods=array(select jsonb_array_elements_text(coalesce(v->'methods','[]'))),
         deadline_policy=case when v->>'flexible'='yes' or batch_record.flexible_completion then 'flexible' else 'strict' end,
         extensions_allowed=v->>'extensions'='yes',required=v->>'required'='yes',
         archived_at=case when lifecycle='archived' then now() end,
         published_at=case when lifecycle<>'draft' then coalesce(task.published_at,case when lifecycle='published' then now() end) end,
         updated_at=now() where id=target;
       if item_path is not null then
         update public.learning_resources set archived_at=now() where id in(select ar.resource_id from public.assignment_resources ar where ar.assignment_id=target and ar.is_guide);
         insert into public.learning_resources(domain_id,batch_id,module_id,title,category,file_type,action,storage_path,published_at)
           values(d,b,m,heading||' guide','guide',file_mime,'download',item_path,case when lifecycle='published' then now() end) returning id into saved;
         insert into public.assignment_resources(assignment_id,resource_id,is_guide) values(target,saved,true);
       elsif lifecycle in ('published','draft','archived') then
         update public.learning_resources r set published_at=case when lifecycle='published' then coalesce(r.published_at,now()) else r.published_at end,
           archived_at=case when lifecycle='archived' then now() else r.archived_at end
           where r.archived_at is null and r.id in (select ar.resource_id from public.assignment_resources ar where ar.assignment_id=target and ar.is_guide);
       end if;
       if lifecycle='published' and task.published_at is null then
         insert into public.student_notifications(enrollment_id,assignment_id,kind,title,body)
         select e.id,target,'assignment_published','A weekly task is available',heading from public.enrollments e where (e.batch_id,e.domain_id)=(b,d) and e.status='active';
       end if;
     else
       if week is not null then
         select id into m from public.weekly_modules where (batch_id,domain_id,week_number)=(b,d,week);
         if m is null then return '{"status":"invalid"}'; end if;
       end if;
       if source_url is not null and source_url !~ '^https://(github[.]com|docs[.]google[.]com|drive[.]google[.]com|developer[.]mozilla[.]org|learn[.]microsoft[.]com|docs[.]python[.]org|www[.]kaggle[.]com|archive[.]org)/[^[:space:]]+$' then
         return '{"status":"url"}';
       end if;
       if item_path is null and source_url is null then item_path:=resource.storage_path; source_url:=resource.external_url; file_mime:=resource.file_type; end if;
       if num_nonnulls(item_path,source_url)<>1 then return '{"status":"file"}'; end if;
       c:=v->>'category';
       if target is null then
         insert into public.learning_resources(domain_id,batch_id,module_id,title,description,category,file_type,action,storage_path,external_url,published_at,archived_at)
         values(d,b,m,heading,left(v->>'description',4000),c,coalesce(file_mime,'link'),case when item_path is null then 'open' else 'download' end,item_path,source_url,
            case when lifecycle='published' then now() end,case when lifecycle='archived' then now() end) returning id into target;
       else
         if exists(select from public.assignment_resources ar where ar.resource_id=target) then return '{"status":"locked"}'; end if;
         update public.learning_resources set domain_id=d,batch_id=b,module_id=m,title=heading,description=left(v->>'description',4000),
            category=c,file_type=coalesce(file_mime,'link'),action=case when item_path is null then 'open' else 'download' end,
            storage_path=item_path,external_url=source_url,published_at=case when lifecycle='published' then coalesce(published_at,now()) end,
            archived_at=case when lifecycle='archived' then now() end where id=target;
       end if;
     end if;
   end if;
 else return '{"status":"invalid"}'; end if;
 insert into public.audit_logs(actor_id,action,entity_id) values(auth.uid(),'academic.'||op,target);
 return jsonb_build_object('status','ok','id',target);
end $$;
revoke all on function ssg_private.curriculum_write(text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.curriculum_write(text,jsonb) to authenticated;
create function public.ssg_curriculum_write(op text,v jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select ssg_private.curriculum_write(op,v)
$$;
revoke all on function public.ssg_curriculum_write(text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_curriculum_write(text,jsonb) to authenticated;
commit;
