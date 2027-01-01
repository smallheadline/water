begin;
-- Match whole words and underscore-delimited spans, including deliberately split words.
-- Never allow an exception to override a staff name, a removed handle or another member.
create table water_admin.word_rules(word text not null,allow_exact boolean not null,primary key(word,allow_exact));
alter table water_admin.word_rules enable row level security;
revoke all on water_admin.word_rules from public,anon,authenticated,service_role;
-- Original project-maintained English and Spanish word list. CC0-1.0 for
-- newly authored additions only. No third-party corpus, external lookup or substring matching.
insert into water_admin.word_rules(word,allow_exact) values
 ('fuck',false),('shit',false),('bitch',false),('asshole',false),('cunt',false),('dick',false),
 ('nigger',false),('nigga',false),('faggot',false),('puta',false),('mierda',false),('pendejo',false),
 ('fucker',false),('fucking',false),('fuckface',false),('fuckoff',false),('motherfucker',false),
 ('motherfucking',false),('bullshit',false),('shithead',false),('shitty',false),('dumbass',false),
 ('dickhead',false),('assholes',false),('bitches',false),('bastard',false),('cock',false),
 ('pussy',false),('whore',false),('slut',false),('jackass',false),('wanker',false),('twat',false),
 ('puto',false),('putas',false),('putos',false),('putamadre',false),('pendeja',false),
 ('pendejos',false),('pendejas',false),('cabron',false),('cabrona',false),('cabrones',false),
 ('culero',false),('culera',false),('culo',false),('chingar',false),('chingada',false),
 ('chingado',false),('chingatumadre',false),('pinche',false),('gilipollas',false),
 ('joder',false),('jodete',false),('hijodeputa',false),('hijaputa',false),('maricon',false),
 ('marica',false),('verga',false),('mamon',false),('mamona',false),('carajo',false);
create function water_admin.fold_handle(name_text text) returns text language sql immutable set search_path='' as $$
 select translate(replace(lower(normalize(name_text,NFKC) collate "C"),'_',''),'01345789','oieastbg')
$$;
create index folded_profiles on water_admin.profiles(water_admin.fold_handle(handle));
create index folded_corrections on water_admin.corrections(water_admin.fold_handle(removed_handle));
create function water_admin.validate_handle(h text,actor uuid) returns void
language plpgsql security definer set search_path='' as $$
declare folded text:=water_admin.fold_handle(h); part text; exempt boolean;
begin
 perform water_admin.lock_engagement('handles');
 if h is null or h collate "C" !~ '^[A-Za-z][A-Za-z0-9_]{2,19}$'
   or replace(folded,'l','i') ~ '^(admin|moderator|officiai|staff|support|fssp|fortsmithwater|system|root|arwater|fortsmithstudentsforprogress|waterteam|wateradmin)|(?:admin|moderator|officiai|staff|fssp|arwater)$'
   or replace(folded,'l','i') ~ '(support|wateradmin|waterteam)$'

   or lower(replace(h collate "C",'_','')) ~ '^scout[a-f0-9]{14}$'
   or exists(select from water_admin.corrections where water_admin.fold_handle(removed_handle)=folded)
   or exists(select from water_admin.profiles p where p.member is distinct from actor and water_admin.fold_handle(p.handle)=folded)
 then raise exception 'Unavailable username' using errcode='22023'; end if;
 exempt:=exists(select from water_admin.word_rules where allow_exact and word=lower(h collate "C"));
 for part in select substr(h,i,j-i+1) from generate_series(1,length(h)) i,generate_series(i,length(h)) j
   where (i=1 or substr(h,i-1,1)='_') and (j=length(h) or substr(h,j+1,1)='_') loop
   if replace(water_admin.fold_handle(part),'l','i') in
     ('admin','staff','fssp','arwater','moderator','support','officiai','system','wateradmin','waterteam')
    or (not exempt and exists(select from water_admin.word_rules w where not allow_exact
     and exists(select from (values(water_admin.fold_handle(part)),
       (water_admin.fold_handle(regexp_replace(part,'[0-9_]+$','')))) f(candidate)
       where w.word=candidate or (length(w.word)>=4 and
          regexp_replace(candidate,'(.)\1+','\1','g')=regexp_replace(w.word,'(.)\1+','\1','g')))))
   then raise exception 'Unavailable username' using errcode='22023'; end if;
 end loop;
end $$;

create function water_admin.screen_signup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.purpose='signup' then perform water_admin.validate_handle(new.handle,null);end if;
 return new;
end $$;
create trigger screen_signup before insert on water_admin.signup_requests for each row execute function water_admin.screen_signup();

-- Preserve legacy defaults. A moderated member must choose a replacement before more fieldwork.
create function water_admin.require_new_handle() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from water_admin.profiles p join water_admin.corrections c on c.subject=p.member
    where p.member=auth.uid() and not p.chosen and c.action='reset') then
  raise exception 'Choose a new username' using errcode='PT412';
 end if;
 return new;
end $$;
revoke all on function water_admin.require_new_handle() from public,anon,authenticated,service_role;
create trigger require_new_handle before insert on public.submissions for each row execute function water_admin.require_new_handle();

create function public.word_policy(entry text,decision text,reason text,confirmed boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin(); note text:=water_admin.require_note(reason);
 term text:=lower(normalize(btrim(entry),NFKC) collate "C");
begin
 if confirmed is not true or length(note)>600 or term is null or term !~ '^[a-z][a-z0-9_]{1,19}$'
   or decision is null or decision not in ('allow','block','remove','unallow') then raise exception 'Invalid rule';end if;
 perform water_admin.lock_engagement('handles');
 perform water_admin.require_admin();
 if decision in ('remove','block') then term:=water_admin.fold_handle(term);end if;
 if decision in ('remove','unallow') then delete from water_admin.word_rules where word=term and allow_exact=(decision='unallow');
 else

   insert into water_admin.word_rules values(term,decision='allow')
   on conflict do nothing;
 end if;
 insert into water_admin.staff_events(actor,action,note) values(actor,decision||' username '||term,note);
end $$;
create function public.username_rules() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform water_admin.require_admin();
 return (select coalesce(jsonb_agg(w order by word),'[]') from water_admin.word_rules w);end $$;

create or replace function public.save_profile(p_handle text,p_avatar text,p_listed boolean)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.member_id(); h text:=normalize(btrim(p_handle),NFKC);
begin
 perform water_admin.lock_engagement('handles');
 perform 1 from public.portal_roles where user_id=actor and revoked_at is null for share;
 if not found or not water_admin.active_portal_session() then raise exception 'Inactive';end if;
 -- Always permit hiding an existing name even if a new rule would block it.
 if not exists(select from water_admin.profiles where member=actor and chosen and handle=h and not p_listed)
 then perform water_admin.validate_handle(h,actor); end if;
 update water_admin.profiles set assignment=case when handle=h then assignment else gen_random_uuid() end,
   handle=h,chosen=true,avatar=p_avatar,listed=p_listed where member=actor;
end $$;
revoke all on function water_admin.fold_handle(text),water_admin.validate_handle(text,uuid),water_admin.screen_signup(),
 public.word_policy(text,text,text,boolean),public.username_rules() from public,anon,authenticated,service_role;
grant execute on function public.word_policy(text,text,text,boolean),public.username_rules() to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('profile-images','profile-images',false,102400,array['image/webp']);
create policy profile_guard on storage.objects as restrictive for all to public
 using (bucket_id<>'profile-images') with check(bucket_id<>'profile-images');
insert into water_admin.engagement_gates(scope) values ('portraits');
alter table water_admin.profiles add column picture uuid unique, add column picture_version bigint not null default 0;
create table water_admin.picture_budget(
 singleton boolean primary key default true check(singleton),
 capacity integer not null default 1024 check(capacity between 1 and 4096)
);
insert into water_admin.picture_budget default values;
alter table water_admin.picture_budget enable row level security;
revoke all on water_admin.picture_budget from public,anon,authenticated,service_role;
create table water_admin.portraits (
 id uuid primary key default gen_random_uuid(),member uuid not null references water_admin.profiles,
 session_id uuid not null, version bigint not null, fingerprint text, suppressed boolean not null default false,
 created timestamptz not null default clock_timestamp(), state text not null default 'reserved'
 check(state in ('reserved','current','obsolete','cleaning','removed'))
);
create index portrait_attempts on water_admin.portraits(member,created);
create unique index one_picture on water_admin.portraits(member) where state='current';
create table water_admin.picture_reports(
 picture uuid references water_admin.portraits,reporter uuid not null,reported timestamptz default now(),
 primary key(picture,reporter)
);
alter table water_admin.portraits enable row level security;
alter table water_admin.picture_reports enable row level security;
revoke all on water_admin.portraits,water_admin.picture_reports from public,anon,authenticated,service_role;

create function public.picture_usage() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform water_admin.require_admin();
 return (select jsonb_build_object(
   'capacity',(select capacity from water_admin.picture_budget),
   'used',count(*) filter(where state<>'removed'),
   'current',count(*) filter(where state='current'),
   'reserved',count(*) filter(where state='reserved'),
   'backlog',count(*) filter(where state in ('obsolete','cleaning') or
       (state='reserved' and created<now()-interval '1 hour')),
   'bytes',(select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects where bucket_id='profile-images')
 ) from water_admin.portraits);
end $$;
create function public.picture_capacity(slots integer,reason text,confirmed boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin(); previous integer;
begin
 if confirmed is not true or slots is null or slots not between 1 and 4096 then raise exception 'Invalid capacity';end if;
 perform water_admin.lock_engagement('portraits');
 perform water_admin.require_admin();
 select capacity into strict previous from water_admin.picture_budget where singleton;
 update water_admin.picture_budget set capacity=slots where singleton=true;
 insert into water_admin.staff_events(actor,action,note)
 values(actor,'picture capacity '||previous||' to '||slots,water_admin.require_note(reason));
end $$;
revoke all on function public.picture_usage(),public.picture_capacity(integer,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.picture_usage(),public.picture_capacity(integer,text,boolean) to authenticated;

create function public.reserve_picture() returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.member_id(); ticket uuid;
begin
 perform 1 from public.portal_roles where user_id=actor and revoked_at is null for share;
 if not found then raise exception 'Inactive';end if;
 perform water_admin.lock_engagement('portraits');
 perform water_admin.member_id();
 if exists(select from water_admin.profiles p join water_admin.corrections c on c.subject=p.member
   where p.member=auth.uid() and not p.chosen and c.action='reset') then raise exception 'Choose a new username';end if;
 -- Even unsealed and retired files consume budget until Storage confirms cleanup.
 if (select count(*) from water_admin.portraits where member=actor and created>clock_timestamp()-interval '24 hours')>=6
 or (select count(*) from water_admin.portraits where member=actor and created>clock_timestamp()-interval '10 minutes')>=2
 or (select count(*) from water_admin.portraits where state<>'removed')>=coalesce((select capacity from water_admin.picture_budget where singleton),0)
 then raise exception 'Upload limit' using errcode='PT429';end if;
 insert into water_admin.portraits(member,session_id,version)
   select actor,(auth.jwt()->>'session_id')::uuid,picture_version from water_admin.profiles where member=actor returning id into strict ticket;
 return ticket;
end $$;

create function public.commit_picture(ticket uuid,owner_id uuid,bytes integer,content_hash text) returns void
language plpgsql security definer set search_path='' as $$
declare job water_admin.portraits;
begin
 perform 1 from public.portal_roles where user_id=owner_id and revoked_at is null for share;
 if not found then raise exception 'Inactive'; end if;
 perform water_admin.lock_engagement('portraits');
 select * into strict job from water_admin.portraits where id=ticket and member=owner_id and state='reserved'
   and created>clock_timestamp()-interval '5 minutes' for update;
 if content_hash is null or content_hash !~ '^[0-9a-f]{64}$'
   or exists(select from water_admin.portraits where member=owner_id and fingerprint=content_hash and suppressed)
   or not water_admin.ticket_active(owner_id,job.session_id) or bytes is null or bytes not between 1 and 102399
  or not exists(select from storage.objects o where o.bucket_id='profile-images' and o.name=ticket::text||'.webp'
   and (o.metadata->>'size')::int=bytes) then raise exception 'Invalid picture';end if;
 update water_admin.profiles set picture=ticket,picture_version=picture_version+1
   where member=owner_id and picture_version=job.version;
 if not found then raise exception 'Stale upload';end if;
 update water_admin.portraits set state='obsolete' where member=owner_id and state='current';
 update water_admin.portraits set state='current',fingerprint=content_hash where id=ticket;
end $$;

-- Replace by version, never by an untrusted storage path. Closing an account or resetting a
-- username also invalidates in-flight uploads. Pending reports cannot be used to read old images.
create function water_admin.clear_picture() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not new.chosen and (old.chosen or old.assignment<>new.assignment) then
   new.picture:=null;new.picture_version:=old.picture_version+1;
 end if;
 if new.picture is null and old.picture is not null then
   update water_admin.portraits set state='obsolete' where id=old.picture and state='current';
 end if;
 return new;
end $$;
create trigger clear_picture before update on water_admin.profiles for each row execute function water_admin.clear_picture();

create function public.picture_visible(ticket uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from water_admin.profiles p join public.portal_roles r on r.user_id=p.member
 where p.picture=ticket and (p.member=water_admin.member_id()
  or (p.chosen and p.listed and r.revoked_at is null and not r.is_test)
  or exists(select from public.portal_roles where user_id=auth.uid() and role='admin' and revoked_at is null)))
 and water_admin.active_portal_session() and exists(select from public.portal_roles where user_id=auth.uid() and revoked_at is null)
$$;
create function public.picture_action(ticket uuid,operation text,reason text,confirmed boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.member_id(); target_id uuid;
begin
 perform 1 from public.portal_roles where user_id=actor and revoked_at is null for share;
 if not found then raise exception 'Inactive';end if;
 perform water_admin.lock_engagement('portraits');
 if confirmed is not true or not public.picture_visible(ticket) then raise exception 'Unavailable';end if;
 select member into strict target_id from water_admin.profiles where picture=ticket for update;
 if not public.picture_visible(ticket) then raise exception 'Unavailable';end if;
 if operation='report' and actor<>target_id then
  insert into water_admin.picture_reports(picture,reporter) values(ticket,actor) on conflict do nothing;
 elsif operation='remove' then
  if actor<>target_id then
   perform water_admin.require_admin();
   update water_admin.portraits set suppressed=true where id=ticket and member=target_id;
   insert into water_admin.staff_events(actor,subject,action,note) values(actor,target_id,'remove picture',water_admin.require_note(reason));
  end if;
  update water_admin.profiles set picture=null,picture_version=picture_version+1 where member=target_id;
 else raise exception 'Invalid decision';end if;
end $$;

create function public.picture_cleanup(done uuid default null) returns setof uuid
language plpgsql security definer set search_path='' as $$
begin
 perform water_admin.lock_engagement('portraits');
 if done is not null then
   update water_admin.portraits set state='removed',fingerprint=case when suppressed then fingerprint end where id=done and state='cleaning'
    and not exists(select from storage.objects where bucket_id='profile-images' and name=done::text||'.webp');
   return;
 end if;
 return query update water_admin.portraits set state='cleaning' where id in
 (select t.id from water_admin.portraits t where
   (t.state in ('obsolete','cleaning') or (t.state='reserved' and t.created<now()-interval '1 hour'))
   and not exists(select from water_admin.profiles p where p.picture=t.id)
   order by t.created limit 20) returning id;
end $$;
revoke all on function public.reserve_picture(),public.commit_picture(uuid,uuid,integer,text),water_admin.clear_picture(),
 public.picture_visible(uuid),public.picture_action(uuid,text,text,boolean),public.picture_cleanup(uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.reserve_picture(),public.picture_visible(uuid),public.picture_action(uuid,text,text,boolean) to authenticated;
grant execute on function public.commit_picture(uuid,uuid,integer,text),public.picture_cleanup(uuid) to service_role;

-- Keep period-only calls working. Rank the full eligible set before taking a page.
drop function public.volunteer_summary(text);
create function public.volunteer_summary(p_period text default 'all',p_page integer default 1) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=water_admin.member_id(); start_time timestamptz; result jsonb;
begin
 if p_page is null or p_page not between 1 and 1000000 then raise exception 'Invalid page'; end if;
 if p_period='all' then start_time:='-infinity';
 elsif p_period in ('month','week') then start_time:=date_trunc(p_period,now(),'America/Chicago');
 else raise exception 'Invalid period'; end if;
 with scores as (
  select p.handle as username,p.avatar,p.picture,p.member=actor as me,
    coalesce(sum(c.units),0) as units,count(*) filter(where category='fountain') as fountains,
    count(*) filter(where category='business') as businesses,count(*) filter(where category='visit') as visits
  from water_admin.profiles p join public.portal_roles r on r.user_id=p.member
  left join water_admin.credits c on c.member=p.member and c.awarded>=start_time
  where r.revoked_at is null and not r.is_test and (p_period<>'month' or (r.role='volunteer' and not r.paused and not r.disqualified)) and p.listed and p.chosen
  group by p.member having p_period<>'month' or count(c.member)>0
 ), ranking as (
  select *,rank() over(order by units desc) as rank from scores
 ), page_rows as (
  select * from ranking order by rank,lower(username collate "C") limit 20 offset (p_page-1)*20
 )
 select jsonb_build_object('username',p.handle,'picture',p.picture,'chosen',p.chosen,'avatar',p.avatar,'listed',p.listed,'since',r.granted_at,
   'rank',(select rank from ranking where me),
   'total',(select count(*) from ranking),
   'board',coalesce((select jsonb_agg(q order by rank,lower(username collate "C")) from page_rows q),'[]'),
   'pending',(select count(*) from public.submissions where submitted_by=actor and status='pending'),
   'accepted',(select count(*) from public.submissions where submitted_by=actor and status='accepted'),
   'rejected',(select count(*) from public.submissions where submitted_by=actor and status='rejected'),
   'completed',(select count(*) from public.submissions where submitted_by=actor and status='accepted' and reinspection_of is not null),
   'history',coalesce((select jsonb_agg(rec order by awarded desc) from
      (select category,units,awarded from water_admin.credits where member=actor order by awarded desc limit 8) rec),'[]'),
   'milestones',coalesce((select jsonb_agg(category order by awarded,inspection) from
     (select category,awarded,inspection from water_admin.credits where member=actor) m),'[]')
 ) into result from water_admin.profiles p join public.portal_roles r on r.user_id=p.member where p.member=actor;
 return result;
end $$;

-- Apply privacy filters after assigning snapshot ranks. Page the two lists independently.
create function water_admin.board_page(scores jsonb,page_number integer) returns jsonb
language sql stable security invoker set search_path='' as $$
 with ranked as (
  select key::uuid member,value::integer units,rank() over(order by value::integer desc) rank
  from jsonb_each_text(scores)
 ), visible as (
  select p.handle,q.units,q.rank from ranked q
  join water_admin.profiles p on p.member=q.member and p.listed and p.chosen
  join public.portal_roles r on r.user_id=q.member and r.role='volunteer' and not r.is_test
   and r.revoked_at is null and not r.paused
 ), page_rows as (
  select * from visible order by rank,lower(handle collate "C") limit 20 offset (page_number-1)*20
 )
 select jsonb_build_object('total',(select count(*) from visible),
  'rows',coalesce((select jsonb_agg(q order by rank,lower(handle collate "C")) from page_rows q),'[]'))
$$;
drop function public.month_results(date);
create function public.month_results(period date,p_page integer default 1,p_final_page integer default 1) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.member_id(); m water_admin.months; scores jsonb; live jsonb; frozen jsonb;
begin
 if period is null or not isfinite(period) or extract(day from period)<>1 or period>(now() at time zone 'America/Chicago')::date
   or p_page is null or p_page not between 1 and 1000000 or p_final_page is null or p_final_page not between 1 and 1000000
 then raise exception 'Invalid month or page'; end if;
 select * into m from water_admin.months where month=period;
 scores:=water_admin.month_scores(period);
 live:=water_admin.board_page(scores,p_page);
 if m.finalized is not null then frozen:=water_admin.board_page(m.standings,p_final_page); end if;
 return jsonb_build_object('start',period,'end',(period+interval '1 month')::date-1,
   'prize',m.prize,'finalized',m.finalized,'changed',m.standings is not null and scores<>m.standings,
   'final_board',frozen->'rows','final_total',frozen->'total','board',live->'rows','total',live->'total');
end $$;
revoke all on function public.volunteer_summary(text,integer),water_admin.board_page(jsonb,integer),
 public.month_results(date,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.volunteer_summary(text,integer),public.month_results(date,integer,integer) to authenticated;


create index inspection_history on public.submissions(submitted_by,created_at desc,id);
create function public.management_records(p_tab text default 'locations',p_page integer default 1,
 p_search text default '',p_status text default '',p_kind text default '',p_member uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare term text:=lower(btrim(p_search)); result jsonb; skip_rows integer;
begin
 perform water_admin.require_admin();
 if term is null or length(p_search)>100 or p_page is null or p_page not between 1 and 1000000
  or p_status is null or length(p_status)>32 or p_kind is null or p_kind not in ('','business','fountain')
 then raise exception 'Invalid search';end if;
 skip_rows:=(p_page-1)*20;
 if p_tab='history' and p_member is not null then
   with items as (
    select s.id,s.name,s.status,c.units credit,s.created_at
    from public.submissions s left join water_admin.credits c on c.inspection=s.id
    where s.submitted_by=p_member order by s.created_at desc,s.id limit 20 offset skip_rows
   )
   select jsonb_build_object('handle',(select handle from water_admin.profiles where member=p_member),
     'total',(select count(*) from public.submissions where submitted_by=p_member),
     'inspections',coalesce((select jsonb_agg(i order by created_at desc,id) from items i),'[]')) into result;
 elsif p_tab='users' then
   with accounts as (
     select r.user_id id,p.handle,p.picture,r.role,r.provisional,r.disqualified excluded,r.is_test test,
       case when r.closed then 'deleted' when r.banned then 'banned' when r.paused then 'suspended'
         when r.revoked_at is not null then 'revoked' else 'active' end state,
       (select count(*) from water_admin.picture_reports where picture=p.picture) reports
     from public.portal_roles r join water_admin.profiles p on p.member=r.user_id
     where term='' or strpos(lower(concat_ws(' ',p.handle,r.user_id,r.role)),term)>0
   ), matches as (
     select * from accounts where p_status='' or state=p_status or (p_status='reported' and reports>0)
       or (role='volunteer' and p_status=case when provisional then 'provisional' else 'verified' end)
   ), items as (
     select * from matches order by reports desc,lower(handle collate "C"),id limit 20 offset skip_rows
   )
   select jsonb_build_object('total',(select count(*) from matches),
     'reported',(select count(*) from matches where reports>0),
     'users',coalesce((select jsonb_agg(i order by reports desc,lower(handle collate "C"),id) from items i),'[]')) into result;
 elsif p_tab='locations' then
   with sites as (
     select w.id,w.name,w.address,w.kind,w.revision,w.operational_status condition,p.handle,w.removed_at removed,
       case when w.blocked then 'blocked' when w.removed_at is not null then 'removed'
         when w.is_public then 'published' else w.status end status
     from public.water_locations w left join public.submissions s on s.id=w.source_inspection
     left join water_admin.profiles p on p.member=s.submitted_by
     where (p_kind='' or w.kind=p_kind) and
       (term='' or strpos(lower(concat_ws(' ',w.name,w.address,p.handle,'Fort Smith',w.id)),term)>0)
   ), matches as (
     select * from sites where p_status='' or p_status in (status,condition)
   ), items as (
     select * from matches order by lower(name),id limit 20 offset skip_rows
   )
   select jsonb_build_object('total',(select count(*) from matches),
     'locations',coalesce((select jsonb_agg(i order by lower(name),id) from items i),'[]')) into result;
 else raise exception 'Invalid inventory';end if;
 return result;
end $$;
revoke all on function public.management_records(text,integer,text,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.management_records(text,integer,text,text,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
