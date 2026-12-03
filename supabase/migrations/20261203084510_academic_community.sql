begin;
create table ssg_private.community_channels (
 id uuid primary key default gen_random_uuid(), domain_id uuid unique references public.internship_domains(id),
 title text not null, is_general boolean not null default false, check(is_general=(domain_id is null))
);
create unique index community_general_idx on ssg_private.community_channels(is_general) where is_general;
insert into ssg_private.community_channels(title,is_general) values('General Community',true);
insert into ssg_private.community_channels(domain_id,title) select id,title from public.internship_domains where archived_at is null;

create table ssg_private.community_messages (
 id uuid primary key default gen_random_uuid(), channel_id uuid not null references ssg_private.community_channels(id),
 author_id uuid not null references public.profiles(id), staff boolean not null, body text not null check(length(trim(body)) between 2 and 2400),
 created_at timestamptz not null default now(), removed_at timestamptz, removed_by uuid references public.profiles(id), removal_reason text,
 check(removed_at is null or (removed_by is not null and length(removal_reason) between 2 and 450))
);
create table ssg_private.community_reports (
 id uuid primary key default gen_random_uuid(), message_id uuid not null references ssg_private.community_messages(id),
 reporter_id uuid not null references public.profiles(id), reason text not null check(length(trim(reason)) between 2 and 450),
 created_at timestamptz not null default now(), resolved_at timestamptz, resolved_by uuid references public.profiles(id), unique(message_id,reporter_id)
);
create table ssg_private.community_restrictions (
 id uuid primary key default gen_random_uuid(), student_id uuid not null references public.profiles(id),
 actor_id uuid not null references public.profiles(id), reason text not null check(length(trim(reason)) between 2 and 450),
 starts_at timestamptz not null default now(), ends_at timestamptz not null, revoked_at timestamptz,
 check(ends_at>starts_at)
);
alter table ssg_private.community_channels enable row level security;
alter table ssg_private.community_messages enable row level security;
alter table ssg_private.community_reports enable row level security;
alter table ssg_private.community_restrictions enable row level security;
revoke all on ssg_private.community_channels,ssg_private.community_messages,ssg_private.community_reports,ssg_private.community_restrictions from public,anon,authenticated;
create index community_history_idx on ssg_private.community_messages(channel_id,created_at desc,id);
create index community_message_author_idx on ssg_private.community_messages(author_id,created_at desc);
create index community_restriction_student_idx on ssg_private.community_restrictions(student_id,ends_at) where revoked_at is null;
create index community_unresolved_reports_idx on ssg_private.community_reports(created_at) where resolved_at is null;
create function ssg_private.ensure_domain_channel() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.published then
   insert into ssg_private.community_channels(domain_id,title) values(new.id,new.title) on conflict(domain_id) do update set title=excluded.title;
 end if;
 return new;
end $$;
revoke all on function ssg_private.ensure_domain_channel() from public,anon,authenticated;
create trigger domain_community_channel after insert or update of published,title on public.internship_domains
for each row execute function ssg_private.ensure_domain_channel();

create function ssg_private.community(op text,v jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare staff boolean:=ssg_private.staff_inbox_allowed(); actor uuid:=auth.uid(); selected uuid:=(v->>'channel')::uuid;
 enrollment uuid:=(v->>'enrollment')::uuid; target uuid:=(v->>'id')::uuid;
 body text:=trim(coalesce(v->>'message','')); offset_rows int:=greatest(0,least(99900,coalesce((v->>'offset')::int,0)));
 channel_ids uuid[]; result jsonb; message_row ssg_private.community_messages;
 restriction_until timestamptz:=(v->>'until')::timestamptz;
begin
 if actor is null then return '{"status":"denied"}'; end if;
 select array_agg(c.id order by c.is_general desc,c.title) into channel_ids from ssg_private.community_channels c
 where staff or exists(select from ssg_private.student_enrollments() e where e.id=enrollment and (c.is_general or e.domain_id=c.domain_id));
 if channel_ids is null then return '{"status":"denied"}'; end if;
 selected:=coalesce(selected,channel_ids[1]);
 if not(selected=any(channel_ids)) then return '{"status":"denied"}'; end if;
 if op='read' then
   select jsonb_build_object('status','ok','channel',selected,
    'channels',(select jsonb_agg(jsonb_build_object('id',c.id,'label',c.title) order by c.is_general desc,c.title)
      from ssg_private.community_channels c where c.id=any(channel_ids)),
    'messages',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at,m.id) from
      (select m0.id,m0.staff,case when m0.removed_at is null then m0.body end body,m0.removed_at,m0.created_at,
       case when m0.staff then 'Academy staff' else p.display_name end name
       from ssg_private.community_messages m0 join public.profiles p on p.id=m0.author_id
       where m0.channel_id=selected order by m0.created_at desc,m0.id desc offset offset_rows limit 30) m),'[]'),
    'total',(select count(*) from ssg_private.community_messages m where m.channel_id=selected)) into result;
   if staff and v->>'tab'='reports' then
     result:=result||jsonb_build_object('reports',coalesce((select jsonb_agg(to_jsonb(r)) from
       (select r0.id,r0.message_id,r0.reason,r0.created_at,r0.resolved_at,m.channel_id,m.body,p.display_name as reporter
        from ssg_private.community_reports r0 join ssg_private.community_messages m on m.id=r0.message_id join public.profiles p on p.id=r0.reporter_id
        order by (r0.resolved_at is not null),r0.created_at desc limit 100) r),'[]'));
   elsif staff and v->>'tab'='restrictions' then
     result:=result||jsonb_build_object('restrictions',coalesce((select jsonb_agg(to_jsonb(r)) from
       (select r0.id,r0.student_id,p.display_name,r0.reason,r0.ends_at,r0.revoked_at from ssg_private.community_restrictions r0
        join public.profiles p on p.id=r0.student_id order by r0.starts_at desc limit 100) r),'[]'));
   end if;
   return result;
 elsif op='post' then
   if length(body) not between 2 and 2400 then return '{"status":"invalid"}'; end if;
   perform 1 from public.profiles where id=actor for update;
   if not staff and (exists(select from ssg_private.community_restrictions r where r.student_id=actor and r.ends_at>now() and r.revoked_at is null)
     or (select count(*) from ssg_private.community_messages m where m.author_id=actor and m.created_at>now()-interval '1 minute')>=6)
     then return '{"status":"restricted"}'; end if;
   insert into ssg_private.community_messages(channel_id,author_id,staff,body) values(selected,actor,staff,body) returning id into target;
 elsif op='report' then
   if staff or length(body) not between 2 and 450 then return '{"status":"invalid"}'; end if;
   select * into message_row from ssg_private.community_messages where id=target and channel_id=selected and removed_at is null;
   if not found or message_row.author_id=actor then return '{"status":"invalid"}'; end if;
   insert into ssg_private.community_reports(message_id,reporter_id,reason) values(target,actor,body) on conflict do nothing;
 elsif staff and op='remove' then
   if length(body) not between 2 and 450 then return '{"status":"invalid"}'; end if;
   update ssg_private.community_messages set removed_at=now(),removed_by=actor,removal_reason=trim(coalesce(v->>'message','')) where id=target and removed_at is null;
   if not found then return '{"status":"missing"}'; end if;
   update ssg_private.community_reports set resolved_at=now(),resolved_by=actor where message_id=target and resolved_at is null;
 elsif staff and op='resolve_report' then
   update ssg_private.community_reports set resolved_at=now(),resolved_by=actor where id=target and resolved_at is null;
   if not found then return '{"status":"missing"}'; end if;
 elsif staff and op='restrict' then
   if length(body) not between 2 and 450 or restriction_until is null or restriction_until<=now() or restriction_until>now()+interval '365 days'
     or not exists(select from public.user_roles where user_id=target and role='student')
     or exists(select from public.user_roles where user_id=target and role<>'student') then return '{"status":"invalid"}'; end if;
   insert into ssg_private.community_restrictions(student_id,actor_id,reason,ends_at) values(target,actor,body,restriction_until) returning id into target;
 elsif staff and op='lift' then
   update ssg_private.community_restrictions set revoked_at=now() where id=target and revoked_at is null;
   if not found then return '{"status":"missing"}'; end if;
 else return '{"status":"denied"}'; end if;
 if staff then insert into public.audit_logs(actor_id,action,entity_id) values(actor,'community.'||op,target); end if;
 return '{"status":"ok"}';
end $$;
revoke all on function ssg_private.community(text,jsonb) from public,anon,authenticated;
grant execute on function ssg_private.community(text,jsonb) to authenticated;
create function public.ssg_community(op text,v jsonb) returns jsonb language sql security invoker set search_path='' as $$ select ssg_private.community(op,v) $$;
revoke all on function public.ssg_community(text,jsonb) from public,anon,authenticated;
grant execute on function public.ssg_community(text,jsonb) to authenticated;
commit;
