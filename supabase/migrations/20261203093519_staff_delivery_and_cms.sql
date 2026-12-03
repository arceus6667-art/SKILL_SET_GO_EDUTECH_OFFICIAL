begin;
create function ssg_private.staff_delivery(op text,v jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target uuid:=(v->>'id')::uuid; enrollment uuid:=(v->>'enrollment')::uuid; selection uuid:=(v->>'scope_id')::uuid;
 doc public.issued_documents; kind text:=v->>'kind'; key_name text:=v->>'key'; layout_config jsonb:=v->'layout';
 item jsonb; settings jsonb; saved uuid; rows jsonb; mail ssg_private.outgoing_mail;
 subj text:=trim(coalesce(v->>'subject','')); msg text:=trim(coalesce(v->>'body',''));
 path text:=v->>'path'; mime text; scope text:=v->>'scope'; number_found int; page_offset int:=greatest(0,least(100000,coalesce((v->>'offset')::int,0)));
 q text:=lower(left(coalesce(v->>'q',''),120)); filter_kind text:=nullif(v->>'kind',''); filter_state text:=nullif(v->>'state',''); count_rows int;
 ids uuid[]; grouping uuid[]; template ssg_private.document_templates;
begin
 if not ssg_private.document_staff() then return '{"status":"denied"}'; end if;
 if op='documents' then
  with candidates as (
   select d.id,d.created_at,to_jsonb(d)-'student_storage_path'||jsonb_build_object('batch',b.code,'student_id',p.student_id,'domain',dm.title,
     'file',d.student_storage_path is not null) payload from public.issued_documents d
   left join public.enrollments e on e.id=d.enrollment_id left join public.batches b on b.id=e.batch_id
   left join public.internship_domains dm on dm.id=e.domain_id left join public.profiles p on p.id=d.user_id
   where (selection is null or e.domain_id=selection) and (enrollment is null or d.enrollment_id=enrollment)
    and (filter_kind is null or ssg_private.credential_type(d.document_type)=filter_kind)
    and (filter_state is null or d.status=filter_state) and strpos(lower(concat_ws(' ',d.recipient_display_name,p.student_id,d.document_number,b.code,dm.title)),q)>0
   )
   select (select count(*) from candidates),coalesce((select jsonb_agg(x.payload order by x.created_at desc,x.id) from
    (select * from candidates order by created_at desc,id offset page_offset limit 20) x),'[]') into count_rows,rows;
   return jsonb_build_object('status','ok','rows',rows,'total',count_rows,
   'templates',(select coalesce(jsonb_agg(to_jsonb(t)-'background' order by t.created_at desc),'[]') from ssg_private.document_templates t),
   'people',(select coalesce(jsonb_agg(to_jsonb(e)),'[]') from (select e.id,p.display_name||' ? '||coalesce(p.student_id,'-')||' ? '||d.title||' ? '||b.code as label
     from public.enrollments e join public.profiles p on p.id=e.user_id join public.internship_domains d on d.id=e.domain_id join public.batches b on b.id=e.batch_id
     where e.status in ('active','completed') and p.status='active' order by p.display_name,e.id) e),
   'domains',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'label',d.title) order by d.title),'[]') from public.internship_domains d));
 elsif op='mail_view' then
   select value into settings from public.platform_settings where key='automation';
   select coalesce(jsonb_agg(to_jsonb(j) order by j.created_at desc),'[]') into rows from (
     select m.id,m.recipient,m.subject,m.status,m.trigger_source,m.attachment_ids,m.attempts,m.provider_id,m.error,m.sent_at,m.created_at,m.scheduled_at,
        p.display_name as student from ssg_private.outgoing_mail m left join public.enrollments en on en.id=m.enroll_id left join public.profiles p on p.id=en.user_id
     order by m.created_at desc offset page_offset limit 20) j;
   return jsonb_build_object('status','ok','settings',coalesce(settings,'{}'),'rows',rows,
   'completion_jobs',(select coalesce(jsonb_agg(to_jsonb(j) order by j.created_at desc),'[]') from (select o.id,o.kind,o.status,o.error,o.created_at,p.display_name from ssg_private.completion_document_jobs o join public.enrollments e on e.id=o.enrollment_id join public.profiles p on p.id=e.user_id order by o.created_at desc limit 30) j),
   'onboarding',(select coalesce(jsonb_agg(to_jsonb(j) order by j.created_at desc),'[]') from
     (select o.id,o.status,a.legal_name,o.created_at,o.attempts,o.last_error,o.enrollment_id,o.offer_id,
       o.status<>'sent' and o.created_at<now()-interval '24 hours' as overdue
      from ssg_private.onboarding_jobs o join public.applications a on a.id=o.application_id order by o.created_at desc limit 40) j),
   'people',(select coalesce(jsonb_agg(to_jsonb(i)),'[]') from (select e.id,p.display_name||' ? '||coalesce(p.student_id,'-') as label
      from public.enrollments e join public.profiles p on p.id=e.user_id where e.status in ('active','completed') and p.status='active' order by p.display_name,e.id) i),
   'batches',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'label',b.code) order by b.starts_at desc),'[]') from public.batches b),
   'domains',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'label',d.title) order by d.title),'[]') from public.internship_domains d));
 elsif op='settings' then
   if subj !~ '^[^[:cntrl:]]{2,180}$' or length(msg) not between 2 and 12000 or strpos(msg,'{{secure_account_setup_link}}')=0
     or strpos(msg,'{{student_id}}')=0 then return '{"status":"invalid"}'; end if;
   item:=jsonb_build_object('provision',v->'provision'='true','offer',v->'offer'='true','welcome',v->'welcome'='true',
     'paused',v->'paused'='true','completion',v->'completion'='true','certificate_email',v->'certificate_email'='true','support_email',v->'support_email'='true','assignment_email',v->'assignment_email'='true','subject',subj,'body',msg);
   insert into public.platform_settings(key,value) values('automation',item) on conflict(key) do update set value=excluded.value,updated_at=now();
 elsif op='template' then
   if kind not in ('offer_letter','experience_letter','letter_of_recommendation') or length(trim(v->>'version')) not between 1 and 80
       or jsonb_typeof(layout_config) is distinct from 'object' or not (layout_config ?& array['student_name','document_number','verification_qr']) then return '{"status":"invalid"}'; end if;
   select o.metadata->>'mimetype' into mime from storage.objects o where o.bucket_id='ssg-document-templates' and o.name=path
     and split_part(o.name,'/',1)=auth.uid()::text and (o.metadata->>'size')::bigint between 1 and 10485760;
   if mime not in ('application/pdf','image/png','image/jpeg') or mime is null then return '{"status":"file"}'; end if;
   perform pg_advisory_xact_lock(hashtext('ssg.template.'||kind));
   update ssg_private.document_templates t set archived_at=now() where t.kind=staff_delivery.kind and t.archived_at is null;
   insert into ssg_private.document_templates(kind,version,background,mime,layout,approved_by)
    values(kind,trim(v->>'version'),path,mime,layout_config,auth.uid()) returning id into target;
 elsif op='template_read' then
   select * into template from ssg_private.document_templates where id=target;
   return jsonb_build_object('status',case when found then 'ok' else 'missing' end,'template',to_jsonb(template));
 elsif op='reserve_document' then
   return ssg_private.reserve_document(enrollment,kind,v->>'title',auth.uid());
 elsif op='publish_document' then
   return ssg_private.publish_document(target,coalesce(v->>'version','manual'),auth.uid());
 elsif op='document_file' then
   select * into doc from public.issued_documents where id=target;
   if doc.id is null or doc.student_storage_path is null then return '{"status":"missing"}'; end if;
   return jsonb_build_object('status','ok','path',doc.student_storage_path,'number',doc.document_number);

 elsif op='revoke_bulk' then
   if length(trim(coalesce(v->>'reason',''))) not between 2 and 400 or v->>'confirm' is distinct from 'yes' then return '{"status":"invalid"}'; end if;
   select array_agg(distinct x::uuid) into ids from jsonb_array_elements_text(coalesce(v->'selected','[]')) a(x);
   if coalesce(cardinality(ids),0) not between 1 and 20 then return '{"status":"invalid"}'; end if;
   perform 1 from public.issued_documents d where d.id=any(ids) order by d.id for update;
   if cardinality(ids)<>(select count(*) from public.issued_documents d where d.id=any(ids) and d.status='valid') then return '{"status":"locked"}'; end if;
   update public.issued_documents set status='revoked',revoked_at=now(),revocation_reason=trim(v->>'reason'),updated_at=now() where id=any(ids);
   insert into public.audit_logs(actor_id,action,entity_id) select auth.uid(),'delivery.revoke_document',x from unnest(ids) x;
 elsif op='revoke_document' then
   if length(trim(coalesce(v->>'reason',''))) not between 2 and 400 then return '{"status":"invalid"}'; end if;
   update public.issued_documents set status='revoked',revoked_at=now(),revocation_reason=trim(v->>'reason'),updated_at=now()
      where id=target and status='valid'; if not found then return '{"status":"missing"}'; end if;
 elsif op='run_onboarding' then
   update ssg_private.onboarding_jobs o set status='queued',manual_run=true,retry_at=now(),attempts=0,last_error=null
     where o.id=target and o.status in ('queued','failed')
       and not exists(select from ssg_private.outgoing_mail m where m.onboarding_id=o.id)
       and ssg_private.paid_approval(o.application_id);
   if not found then return '{"status":"locked"}'; end if;
 elsif op='retry_completion' then
    update ssg_private.completion_document_jobs set status='queued',attempts=0,error=null where id=target and status='failed';
    if not found then return '{"status":"locked"}'; end if;
 elsif op='retry_mail' then
   update ssg_private.outgoing_mail set status='queued',scheduled_at=now(),attempts=0,error=null
    where id=target and status='failed' and (first_attempt_at is null or first_attempt_at>now()-interval '23 hours');
   if not found then return '{"status":"locked"}'; end if;
 elsif op='compose' then
   if subj !~ '^[^[:cntrl:]]{2,180}$' or length(msg) not between 2 and 12000 or scope not in ('one','selected','batch','domain','test') then
    return '{"status":"invalid"}'; end if;
   select coalesce(array_agg(distinct x::uuid),'{}') into ids from jsonb_array_elements_text(coalesce(v->'attachments','[]')) a(x);
   if cardinality(ids)>3 then return '{"status":"file"}'; end if;
   if scope='test' then
     insert into ssg_private.outgoing_mail(recipient,subject,body,trigger_source,created_by)
      select u.email,'[Test] '||left(subj,173),msg,'test',auth.uid() from auth.users u where id=auth.uid() returning id into target;
   else
     select coalesce(array_agg(distinct x::uuid),'{}') into grouping from jsonb_array_elements_text(coalesce(v->'selected','[]')) a(x);
     with targets as (
       select distinct on (e.user_id) e.id,u.email,p.display_name,p.student_id,d.title,b.code
       from public.enrollments e join public.profiles p on p.id=e.user_id join auth.users u on u.id=e.user_id
       join public.internship_domains d on d.id=e.domain_id join public.batches b on b.id=e.batch_id
       where e.status in ('active','completed') and p.status='active' and u.email_confirmed_at is not null
       and ((scope='one' and e.id=enrollment) or (scope='selected' and e.id=any(grouping)) or
        (scope='domain' and e.domain_id=selection) or (scope='batch' and e.batch_id=selection))
       order by e.user_id,e.created_at desc
     ) select count(*) into number_found from targets;
     if number_found not between 1 and 100 or (scope<>'one' and v->>'confirm' is distinct from 'yes') then return '{"status":"confirm"}'; end if;
     if cardinality(ids)>0 and (scope<>'one' or cardinality(ids)<>(select count(*) from public.issued_documents d
       where d.id=any(ids) and d.enrollment_id=enrollment and d.status='valid' and d.student_storage_path is not null)) then return '{"status":"file"}'; end if;
     insert into ssg_private.outgoing_mail(enroll_id,recipient,subject,body,attachment_ids,trigger_source,created_by,scheduled_at)
      select distinct on (e.user_id) e.id,lower(u.email),subj,
      replace(replace(replace(replace(msg,'{{student_name}}',p.display_name),'{{student_id}}',coalesce(p.student_id,'')),
        '{{internship_domain}}',d.title),'{{batch_id}}',b.code),
       ids,'manual',auth.uid(),coalesce((v->>'schedule')::timestamptz,now())
      from public.enrollments e join public.profiles p on p.id=e.user_id join auth.users u on u.id=e.user_id
      join public.internship_domains d on d.id=e.domain_id join public.batches b on b.id=e.batch_id
      where e.status in ('active','completed') and p.status='active' and u.email_confirmed_at is not null
      and ((scope='one' and e.id=enrollment) or (scope='selected' and e.id=any(grouping))
        or (scope='domain' and e.domain_id=selection) or (scope='batch' and e.batch_id=selection))
      order by e.user_id,e.created_at desc limit 100;
   end if;
 elsif op='site_read' then
   return jsonb_build_object('status','ok','settings',coalesce((select jsonb_object_agg(s.key,s.value) from public.platform_settings s
      where s.key in ('cms_home','cms_contact','cms_faq','cms_benefits')),'{}'),
      'courses',coalesce((select jsonb_agg(to_jsonb(c) order by c.title) from public.courses c),'[]'),
      'policies',coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from public.policy_versions p),'[]'));

 elsif op='site_announcement' then
   if length(trim(coalesce(v->>'title',''))) not between 2 and 140 or length(msg) not between 2 and 800 or v->>'confirm' is distinct from 'yes' then
      return '{"status":"invalid"}'; end if;
   insert into public.announcements(title,body,starts_at,ends_at,published)
   values(trim(v->>'title'),msg,coalesce((v->>'schedule')::timestamptz,now()),(v->>'expiry')::timestamptz,true) returning id into target;
 elsif op='site_save' then
   if key_name not in ('cms_home','cms_contact','cms_faq','cms_benefits') or jsonb_typeof(v->'value') is distinct from 'object' then return '{"status":"invalid"}'; end if;
   insert into public.platform_settings(key,value) values(key_name,v->'value') on conflict(key) do update set value=excluded.value,updated_at=now();
 elsif op='policy_publish' then
   if kind not in ('terms','privacy','refund') or length(msg) not between 10 and 12000 or coalesce(v->>'version','') !~ '^[A-Za-z0-9._-]{1,40}$'
     or v->>'confirm' is distinct from 'yes' then return '{"status":"invalid"}'; end if;
   perform pg_advisory_xact_lock(hashtext('ssg.policy.'||kind));
   update public.policy_versions p set published_at=null where p.kind=staff_delivery.kind and p.published_at is not null;
   insert into public.policy_versions(kind,version,body,published_at) values(kind,v->>'version',msg,now()) returning id into target;
 elsif op='course_save' then
   if coalesce(v->>'slug','') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v->>'title') not between 2 and 150
      or v->>'state' not in ('draft','published','coming_soon','archived') then return '{"status":"invalid"}'; end if;
   insert into public.courses(slug,title,summary,description,difficulty,status,approved_at)
    values(v->>'slug',v->>'title',left(msg,350),msg,v->>'difficulty',v->>'state',case when v->>'state'='published' then now() end)
     on conflict(slug) do update set title=excluded.title,summary=excluded.summary,description=excluded.description,
       difficulty=excluded.difficulty,status=excluded.status,approved_at=excluded.approved_at,updated_at=now() returning id into target;
 else return '{"status":"invalid"}'; end if;
 insert into public.audit_logs(actor_id,action,entity_id) values(auth.uid(),'delivery.'||op,target);
 return jsonb_build_object('status','ok','id',target);
end $$;
revoke all on function ssg_private.staff_delivery(text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.staff_delivery(text,jsonb) to authenticated;
create function public.ssg_staff_delivery(op text,v jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select ssg_private.staff_delivery(op,v) $$;
revoke all on function public.ssg_staff_delivery(text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_staff_delivery(text,jsonb) to authenticated;
grant select(key,value) on public.platform_settings to anon,authenticated;
create policy public_site_cms on public.platform_settings for select to anon,authenticated
 using(key in ('cms_home','cms_contact','cms_faq','cms_benefits'));
commit;
