begin;
-- No pending applicant has a portal role. The existing session/RLS checks
-- continue to govern every protected resource, including photo reservations.
insert into water_admin.engagement_gates(scope) values ('applications'),('enrollment'),('hours'),('competitions');
-- Opt-in server gateway. No Supabase secret key on anonymous intake.
create table water_admin.intake_config (
 singleton boolean primary key default true check(singleton),
 token_digest bytea not null check(octet_length(token_digest)=32)
);
alter table water_admin.intake_config enable row level security;
revoke all on water_admin.intake_config from public,anon,authenticated,service_role;
create table water_admin.applications (
 form_id uuid not null unique,
 id uuid primary key default gen_random_uuid(),
 preferred text not null check(length(preferred) between 1 and 70),
 email text not null check(length(email)<=254 and email=lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
 area text not null check(area='Fort Smith'), membership boolean,
 affiliation text check(length(affiliation)<=100),
 reason text not null check(length(reason) between 10 and 600),
 terms text not null default 'v1' check(terms='v1'),
 created timestamptz not null default now(), changed timestamptz not null default now(),
 state text not null default 'pending' check(state in ('pending','clarification','approved','sending','failed','sent','joined','rejected')),
 attempt uuid, sender uuid, sender_session uuid, sent timestamptz, recipient uuid,
 approval_until timestamptz, onboarding_until timestamptz,
 attempts integer not null default 0
);
create unique index active_application on water_admin.applications(email) where state not in ('rejected','joined');
create index application_time on water_admin.applications(created);
create table water_admin.training (
 member uuid primary key references auth.users on delete cascade,
 application uuid unique, version text not null, recorded timestamptz not null default now(),
 check((version='legacy' and application is null) or (version='v1' and application is not null))
);
insert into water_admin.training(member,version) select user_id,'legacy' from public.portal_roles;
create table water_admin.staff_events (
 id bigint generated always as identity primary key, actor uuid, subject uuid, action text not null,
 note text check(length(note)<=600), recorded timestamptz not null default clock_timestamp()
);
create index staff_subject on water_admin.staff_events(subject,recorded);
alter table public.portal_roles add column paused boolean not null default false;
create table water_admin.service (
 id uuid primary key default gen_random_uuid(), member uuid not null references auth.users,
 started timestamp not null, minutes integer not null check(minutes between 1 and 480),
 activity text not null check(activity in ('Inspection','Reinspection','Outreach','Training','Other')),
 description text not null check(length(description) between 5 and 400),
 inspection uuid references public.submissions, created timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 credited integer check(credited between 1 and 480), reviewer uuid, reviewed timestamptz,
 comment text check(length(comment)<=400),
 check(reviewer<>member),
 check((status='approved')=(credited is not null)),
 check((status='pending')=(reviewer is null))
);
create index service_calendar on water_admin.service(member,started);
create table water_admin.months (
 month date primary key check(extract(day from month)=1),
 prize text check(length(prize)<=160), finalized timestamptz, reviewer uuid, standings jsonb
);
create table water_admin.schedule (
 singleton boolean primary key default true check(singleton),
 days integer not null default 21 check(days between 1 and 90)
);
insert into water_admin.schedule default values;
alter table water_admin.applications enable row level security;
revoke all on water_admin.applications from public,anon,authenticated,service_role;
alter table water_admin.training enable row level security;
revoke all on water_admin.training from public,anon,authenticated,service_role;
alter table water_admin.staff_events enable row level security;
revoke all on water_admin.staff_events from public,anon,authenticated,service_role;
alter table water_admin.service enable row level security;
revoke all on water_admin.service from public,anon,authenticated,service_role;
alter table water_admin.months enable row level security;
revoke all on water_admin.months from public,anon,authenticated,service_role;
alter table water_admin.schedule enable row level security;
revoke all on water_admin.schedule from public,anon,authenticated,service_role;

-- Approved membership is created only by the final knowledge check. Trusted
-- manual grants remain available to SQL operators for administrators.
create function public.apply_volunteer(p jsonb, intake_token text, ticket uuid) returns void
language plpgsql security definer set search_path='' as $$
declare addr text:=lower(btrim(p->>'email'));
begin
 if ticket is null or length(intake_token) is distinct from 64 or not exists(
   select from water_admin.intake_config where token_digest=sha256(convert_to(intake_token,'UTF8'))
 ) then raise exception 'Intake unavailable' using errcode='42501'; end if;
 if p->'agree' is distinct from 'true'::jsonb or p->>'area' is distinct from 'Fort Smith'
   or coalesce(p->>'website','')<>'' or length(p::text)>4000
   or addr is null or length(addr)>254 or addr !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
   or addr like '%..%' or addr ~ '[[:cntrl:]]' or length(split_part(addr,'@',1))>64
   or p - array['preferred','email','area','membership','affiliation','reason','agree','website'] <> '{}'::jsonb
   or length(btrim(coalesce(p->>'preferred',''))) not between 1 and 70
   or length(btrim(coalesce(p->>'reason',''))) not between 10 and 600
   or length(coalesce(p->>'affiliation',''))>100
   or coalesce(p->>'membership','') not in ('','yes','no')
   or exists(select from jsonb_each(p) v where v.key<>'agree' and jsonb_typeof(v.value)<>'string')
   then raise exception 'Invalid application'; end if;
 perform water_admin.lock_engagement('applications');
 -- Global pressure always returns the same response, even for a known address.
 if (select count(*) from water_admin.applications where created>now()-interval '5 minutes')>=5
    or (select count(*) from water_admin.applications where created>now()-interval '1 hour')>=20
    or (select count(*) from water_admin.applications where created>now()-interval '1 day')>=80
    then raise exception 'Please try later' using errcode='PT429'; end if;
 if exists(select from water_admin.applications where form_id=ticket or
    (email=addr and (state<>'rejected' or changed>now()-interval '7 days'))) then return; end if;
 -- Slow alias bursts and repeated boilerplate without retaining network identifiers.
 if (select count(*) from water_admin.applications where created>now()-interval '1 hour'
    and regexp_replace(email,'[+][^@]*@','@')=regexp_replace(addr,'[+][^@]*@','@'))>=2
    or (select count(*) from water_admin.applications where created>now()-interval '1 hour'
    and lower(regexp_replace(reason,'[[:space:]]','','g'))=lower(regexp_replace(p->>'reason','[[:space:]]','','g')))>=3
    then raise exception 'Please try later' using errcode='PT429'; end if;
 insert into water_admin.applications(form_id,preferred,email,area,membership,affiliation,reason)
 values(ticket,btrim(p->>'preferred'),addr,p->>'area',case p->>'membership' when 'yes' then true when 'no' then false end,
 nullif(btrim(p->>'affiliation'),''),btrim(p->>'reason'));
end $$;

create function public.recruitment() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin();
begin
 return jsonb_build_object('applications',coalesce((select jsonb_agg((to_jsonb(a)-'form_id'-'attempt'-'sender_session'-'sender'-'recipient')||
 jsonb_build_object('history',coalesce((select jsonb_agg(jsonb_build_object('action',action,'note',note,'at',recorded,'actor',actor_profile.handle) order by e.id desc)
 from water_admin.staff_events e left join water_admin.profiles actor_profile on actor_profile.member=e.actor where subject=a.id),'[]')) order by created desc)
 from water_admin.applications a),'[]'),
 'members',coalesce((select jsonb_agg(jsonb_build_object('id',r.user_id,'handle',p.handle,'state',
 case when revoked_at is null then 'active' when paused then 'suspended' else 'revoked' end,
 'training',t.version) order by p.handle)
 from public.portal_roles r join water_admin.profiles p on p.member=r.user_id
 left join water_admin.training t on t.member=r.user_id where r.role='volunteer'),'[]'));
end $$;

create function public.staff_decision(target uuid, decision text, reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin(); a water_admin.applications; result jsonb:='{}'; existing auth.users;
begin
 -- All membership transitions share one write gate before application or role locks.
 perform water_admin.lock_engagement('enrollment');
 perform 1 from public.portal_roles where user_id=actor and role='admin' and revoked_at is null for share;
 if not found or not water_admin.active_portal_session() then raise exception 'Access denied' using errcode='42501'; end if;
 if decision in ('suspend','revoke','resume') then
   update public.portal_roles set revoked_at=case when decision='resume' then null else now() end,paused=decision='suspend'
   where user_id=target and user_id<>actor and role='volunteer'
   and ((decision='resume' and paused and revoked_at is not null) or (decision='suspend' and revoked_at is null)
     or (decision='revoke' and (revoked_at is null or paused)));
   if not found then raise exception 'Invalid access change'; end if;
 else
   select * into strict a from water_admin.applications where id=target for update;
   if decision in ('approve','clarification') and a.state in ('pending','clarification') then
     update water_admin.applications set state=case when decision='approve' then 'approved' else decision end,changed=now(),
       approval_until=case when decision='approve' then clock_timestamp()+interval '168 hours' end where id=target;
   elsif decision='renew' and a.state in ('approved','sending','failed','sent')
       and coalesce(a.onboarding_until,a.approval_until)<=clock_timestamp() then
     update water_admin.applications set state='approved',attempt=null,sent=null,approval_until=clock_timestamp()+interval '168 hours',
        onboarding_until=null,changed=now() where id=target;
   elsif decision='reject' and a.state not in ('joined','rejected') then
     update water_admin.applications set state='rejected',changed=now(),attempt=null where id=target;
   elsif decision='invite' and coalesce(a.onboarding_until,a.approval_until)>clock_timestamp() and (a.state='approved' or (a.state in ('failed','sent','sending') and a.sent<now()-interval '5 minutes'))
     and (select count(*) from water_admin.staff_events where subject=target and action='invite' and recorded>now()-interval '1 day')<5 then
     select * into existing from auth.users where lower(email)=a.email and deleted_at is null;
     if exists(select from public.portal_roles where user_id=existing.id) or
       (a.recipient is not null and existing.id is distinct from a.recipient) then raise exception 'Account already managed'; end if;
     update water_admin.applications set state='sending',sender=actor,sender_session=(auth.jwt()->>'session_id')::uuid,
       changed=now(),sent=clock_timestamp(),attempt=gen_random_uuid(),attempts=attempts+1,recipient=existing.id where id=target
       returning jsonb_build_object('attempt',attempt,'email',email,'recipient',existing.id,'existing',existing.email_confirmed_at is not null) into result;
   elsif decision is distinct from 'note' then raise exception 'Invalid state'; end if;
 end if;
 insert into water_admin.staff_events(actor,subject,action,note) values(actor,target,decision,water_admin.require_note(reason));
 return result;
end $$;

-- Check the lease immediately before contacting Auth and again after the call.
create function water_admin.valid_sender(a water_admin.applications) returns boolean
language sql volatile security definer set search_path='' as $$
 select a.state='sending' and a.sent>clock_timestamp()-interval '5 minutes'
 and coalesce(a.onboarding_until,a.approval_until)>clock_timestamp() and exists(
   select from public.portal_roles r join auth.sessions s on s.user_id=r.user_id join auth.users u on u.id=r.user_id
   where r.user_id=a.sender and r.role='admin' and r.revoked_at is null and s.id=a.sender_session
   and (s.not_after is null or s.not_after>clock_timestamp()) and (u.banned_until is null or u.banned_until<=clock_timestamp())
   and u.email_confirmed_at is not null and u.is_anonymous is false and u.deleted_at is null)
$$;
revoke all on function water_admin.valid_sender(water_admin.applications) from public,anon,authenticated,service_role;

create function public.invitation_ready(ticket uuid) returns boolean
language sql volatile security definer set search_path='' as $$
 select exists(select from water_admin.applications a where a.attempt=ticket and water_admin.valid_sender(a))
$$;
create function public.invitation_result(ticket uuid,delivered_to uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare a water_admin.applications; outcome text:='failed';
begin
 perform water_admin.lock_engagement('enrollment');
 select * into strict a from water_admin.applications where attempt=ticket and state='sending' for update;
 perform 1 from public.portal_roles where user_id=a.sender for share;
 if delivered_to is not null and (a.recipient is null or a.recipient=delivered_to)
    and exists(select from auth.users where id=delivered_to and lower(email)=a.email and deleted_at is null and is_anonymous is false)
    and not exists(select from public.portal_roles where user_id=delivered_to)
    and water_admin.valid_sender(a)
 then outcome:='sent'; end if;
 update water_admin.applications set state=outcome,attempt=null,changed=now(),
   recipient=case when outcome='sent' then delivered_to else recipient end,
   onboarding_until=case when outcome='sent' then coalesce(onboarding_until,clock_timestamp()+interval '168 hours') else onboarding_until end
 where id=a.id;
 insert into water_admin.staff_events(actor,subject,action) values(a.sender,a.id,outcome);
 return outcome='sent';
end $$;

create function public.can_train() returns boolean language sql volatile security definer set search_path='' as $$
 select water_admin.active_portal_session() and exists(
   select from water_admin.applications a join auth.users u on u.id=a.recipient
   join auth.sessions s on s.user_id=u.id and s.id=(auth.jwt()->>'session_id')::uuid
   where a.state='sent' and a.recipient=auth.uid() and lower(u.email)=a.email
    and u.deleted_at is null and a.onboarding_until>clock_timestamp() and s.created_at>=a.sent
    and exists(select from public.portal_roles r where r.user_id=a.sender and r.role='admin' and r.revoked_at is null)
    and coalesce(u.encrypted_password,'')<>'' and not exists(select from public.portal_roles where user_id=u.id))
$$;

create function public.complete_training(answers text[],ack boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); a water_admin.applications;
begin
 perform water_admin.lock_engagement('enrollment');
 select * into strict a from water_admin.applications where recipient=actor and state='sent' for update;
 perform 1 from public.portal_roles where user_id=a.sender and role='admin' and revoked_at is null for share;
 if not found or not public.can_train() or ack is not true or answers is distinct from array['permission','measured','private','report']
 then raise exception 'Training incomplete'; end if;
 insert into water_admin.training(member,application,version) values(actor,a.id,'v1');
 insert into public.portal_roles(user_id,role) values(actor,'volunteer');
 update water_admin.applications set state='joined',changed=now() where id=a.id;
 insert into water_admin.staff_events(actor,subject,action) values(actor,a.id,'joined');
end $$;

-- Operator-only retention. Audit identities and decisions survive, free text does not.
create function water_admin.purge_applications() returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 with removed as (delete from water_admin.applications where changed<now()-interval '90 days' returning id),
 scrub as (update water_admin.staff_events set note=null where subject in(select id from removed))
 select count(*) into n from removed;
 return n;
end $$;
revoke all on function water_admin.purge_applications() from public,anon,authenticated,service_role;

create function public.log_service(start_time timestamp,duration integer,category text,details text,link uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.member_id(); finish timestamp:=start_time+duration*interval '1 minute';
begin
 perform water_admin.lock_engagement('hours');
 if not isfinite(start_time) or start_time<>date_trunc('minute',start_time)
 or start_time::date<(now() at time zone 'America/Chicago')::date-90
 or finish>date_trunc('day',start_time)+interval '1 day'
 or finish at time zone 'America/Chicago'>now()
 or (start_time at time zone 'America/Chicago') at time zone 'America/Chicago'<>start_time
 or (finish at time zone 'America/Chicago')-(start_time at time zone 'America/Chicago')<>duration*interval '1 minute'
 or duration not between 1 and 480
 or exists(select from public.portal_roles where user_id=actor and is_test)
 or (link is not null and not exists(select from public.submissions where id=link and submitted_by=actor))
 or exists(select from water_admin.service where member=actor and status<>'rejected' and
   ((inspection=link) or (started<finish and started+minutes*interval '1 minute'>start_time)))
 or (select coalesce(sum(minutes),0) from water_admin.service where member=actor and started::date=start_time::date and status<>'rejected')+duration>480
 then raise exception 'Invalid time or overlap'; end if;
 insert into water_admin.service(member,started,minutes,activity,description,inspection)
 values(actor,start_time,duration,category,btrim(details),link);
end $$;

create function public.review_service(target uuid,decision text,duration integer,reason text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin();
begin
 perform water_admin.lock_engagement('hours');
 update water_admin.service s set status=case when decision='reject' then 'rejected' else 'approved' end,
 credited=case decision when 'approve' then minutes when 'correct' then duration end,
 reviewer=actor,reviewed=now(),comment=water_admin.require_note(reason)
 where s.id=target and member<>actor and status='pending'
 and (decision in ('approve','reject') or (decision='correct' and duration between 1 and minutes-1))
 and exists(select from public.portal_roles where user_id=s.member and not is_test);
 if not found then raise exception 'Invalid review'; end if;
 insert into water_admin.staff_events(actor,subject,action,note) values(actor,target,'service_'||decision,reason);
end $$;

create function public.service_records(everyone boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.member_id();
begin
 if everyone then perform water_admin.require_admin(); end if;
 return coalesce((select jsonb_agg((to_jsonb(s)-'member'-'reviewer')||jsonb_build_object('handle',p.handle) order by s.started desc)
 from water_admin.service s join water_admin.profiles p on p.member=s.member
 join public.portal_roles r on r.user_id=s.member and not r.is_test
 where everyone or s.member=actor),'[]');
end $$;

create function public.routine_days() returns integer language plpgsql security definer set search_path='' as $$
begin
 perform water_admin.member_id();
 return (select days from water_admin.schedule);
end $$;

-- Keep the earlier volunteer_summary monthly projection consistent. Other periods are unchanged.
create or replace function public.volunteer_summary(p_period text default 'all') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=water_admin.member_id(); start_time timestamptz; result jsonb;
begin
 if p_period='all' then start_time:='-infinity';
 elsif p_period in ('month','week') then start_time:=date_trunc(p_period,now(),'America/Chicago');
 else raise exception 'Invalid period'; end if;
 with scores as (
  select p.handle as username,p.avatar,p.member=actor as me,
    coalesce(sum(c.units),0) as units,count(*) filter(where category='fountain') as fountains,
    count(*) filter(where category='business') as businesses,count(*) filter(where category='visit') as visits
  from water_admin.profiles p join public.portal_roles r on r.user_id=p.member
  left join water_admin.credits c on c.member=p.member and c.awarded>=start_time
  where r.revoked_at is null and not r.is_test and (p_period<>'month' or (r.role='volunteer' and not r.paused)) and p.listed and p.chosen
  group by p.member
 ), ranking as (
  select *,row_number() over(order by units desc,lower(username collate "C")) as rank from scores
 )
 select jsonb_build_object('username',p.handle,'chosen',p.chosen,'avatar',p.avatar,'listed',p.listed,'since',r.granted_at,
   'rank',(select rank from ranking where me),
   'board',coalesce((select jsonb_agg(q order by rank) from ranking q),'[]'),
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

-- Boundaries are local calendar midnights, including daylight saving changes.
create function water_admin.month_scores(period date) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(member,units),'{}') from (
  select c.member,sum(c.units) units from water_admin.credits c
  join public.portal_roles r on r.user_id=c.member and r.revoked_at is null
   and r.role='volunteer' and r.is_test is false and not r.paused
  join water_admin.profiles p on p.member=c.member and p.chosen and p.listed
  where c.awarded>=period::timestamp at time zone 'America/Chicago'
   and c.awarded<(period+interval '1 month') at time zone 'America/Chicago'
  group by c.member) q
$$;
revoke all on function water_admin.month_scores(date) from public,anon,authenticated,service_role;

-- The snapshot is immutable through the API. Suppress hidden identities at
-- read time, preserving original ranks even when this leaves gaps.
create function water_admin.visible_board(scores jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
 with ranked as (
  select key::uuid member,value::integer units,rank() over(order by value::integer desc) place
  from jsonb_each_text(scores)
 )
 select coalesce(jsonb_agg(jsonb_build_object('handle',p.handle,'units',q.units,'rank',q.place)
   order by q.place,p.handle),'[]') from ranked q
 join water_admin.profiles p on p.member=q.member and p.listed and p.chosen
 join public.portal_roles r on r.user_id=q.member and r.role='volunteer' and r.is_test is false
    and r.revoked_at is null and not r.paused
$$;
revoke all on function water_admin.visible_board(jsonb) from public,anon,authenticated,service_role;

create function public.month_results(period date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.member_id(); m water_admin.months; scores jsonb;
begin
 if period is null or not isfinite(period) or extract(day from period)<>1 or period>(now() at time zone 'America/Chicago')::date then raise exception 'Invalid month'; end if;
 select * into m from water_admin.months where month=period;
 scores:=water_admin.month_scores(period);
 return jsonb_build_object('start',period,'end',(period+interval '1 month')::date-1,
   'prize',m.prize,'finalized',m.finalized,
   'changed',m.standings is not null and scores<>m.standings,
   'final_board',case when m.finalized is not null then water_admin.visible_board(m.standings) end,
   'board',water_admin.visible_board(scores));
end $$;

-- Retain the existing correction ledger (actor, timestamp, subject and
-- reason). Link post-finalization reversals to the affected month as well.
create function water_admin.record_month_reversal() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform water_admin.lock_engagement('competitions');
 insert into water_admin.staff_events(actor,subject,action)
 select new.actor,new.subject,'monthly reversal '||m.month::text
 from water_admin.awards a join water_admin.months m
 on m.month=date_trunc('month',a.awarded at time zone 'America/Chicago')::date
 where a.inspection=new.subject and m.finalized is not null;
 return new;
end $$;
revoke all on function water_admin.record_month_reversal() from public,anon,authenticated,service_role;
create trigger monthly_reversal after insert on water_admin.corrections for each row
 when(new.action='reverse') execute function water_admin.record_month_reversal();

create function public.manage_program(decision text,period date,setting text,reason text) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin(); current_month date:=date_trunc('month',now() at time zone 'America/Chicago')::date;
begin
 perform water_admin.lock_engagement('competitions');
 if decision='target' then
   update water_admin.schedule set days=setting::integer where singleton=true;
 elsif period is not null and isfinite(period) and extract(day from period)=1 and decision='prize' and period>=current_month then
   insert into water_admin.months(month,prize) values(period,nullif(btrim(setting),''))
   on conflict(month) do update set prize=excluded.prize;
 elsif decision='finalize' and isfinite(period) and period<current_month then
   insert into water_admin.months(month,finalized,reviewer,standings)
   values(period,now(),actor,water_admin.month_scores(period))
   on conflict(month) do nothing;
   if not found then
     update water_admin.months set finalized=now(),reviewer=actor,standings=water_admin.month_scores(period)
     where month=period and finalized is null;
     if not found then raise exception 'Already finalized'; end if;
   end if;
 else raise exception 'Invalid action'; end if;
 insert into water_admin.staff_events(actor,action,note) values(actor,decision||' '||case when decision='target' then setting else period::text end ||
   case when decision='prize' then ' '||coalesce(setting,'') else '' end,water_admin.require_note(reason));
end $$;

-- Preserve Phase 6 approval, audit and duplicate guards. Require 504 hours
-- between measurements AND between repeat credits, even after reversals.
create or replace function public.admin_review(p_id uuid,p_action text,p_input jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin(); s public.submissions; prior public.water_locations;
  site_id uuid; basis text; candidates uuid[]; justification text;
begin
  select * into s from public.submissions where id=p_id for update;
  if p_action='approve' then perform water_admin.lock_engagement('registrations'); end if;
  if p_action in ('approve','reinspect') then
    perform 1 from public.portal_roles where user_id=s.submitted_by for share;
  end if;
  if s.reinspection_of is not null and p_action='reinspect' then
    select * into prior from public.water_locations where id=s.reinspection_of for update;
  end if;
  site_id:=water_admin.admin_review(p_id,p_action,p_input);
  if p_action='reject' then return site_id; end if;
  if exists(select from public.portal_roles where user_id=s.submitted_by and is_test)
    or p_input->'test'='true'::jsonb then
    raise exception 'Reject test inspections instead' using errcode='22023';
  end if;
  if s.reinspection_of is null then
    -- Serialize even distinct submissions for the same physical site.
    select array_agg(x.id order by x.id) into candidates
      from public.water_locations x join public.water_locations y on y.id=site_id
      where x.id<>site_id and x.kind=y.kind and (
        (water_admin.identity_key(x.name)=water_admin.identity_key(y.name)
         and water_admin.identity_key(x.address)=water_admin.identity_key(y.address))
        or (abs(x.latitude-y.latitude)<0.000035 and abs(x.longitude-y.longitude)<0.00004));
    if candidates is not null then
      if p_input->'distinct_site' is distinct from 'true'::jsonb then
        raise exception 'Possible duplicate location' using errcode='PT422';
      end if;
      if jsonb_typeof(p_input->'distinct_reason') is distinct from 'string' then
        raise exception 'Distinct site justification required' using errcode='22023';
      end if;
      justification:=water_admin.require_note(p_input->>'distinct_reason');
      insert into water_admin.duplicate_overrides(inspection,site,matches,reviewer,justification)
        values(s.id,site_id,candidates,actor,justification);
    end if;
    basis:='registration';
  elsif least(s.measured_at,now()) >= prior.verified_at+least(prior.reinspection_interval_days,(select days from water_admin.schedule))*interval '24 hours' then
    basis:='due';
  elsif p_input->'material'='true'::jsonb and (
    prior.status='suspended' or prior.operational_status<>s.operational_status or
    water_admin.identity_key(prior.name)<>water_admin.identity_key(s.name) or
    water_admin.identity_key(prior.address)<>water_admin.identity_key(s.address) or
    water_admin.identity_key(prior.access_instructions)<>water_admin.identity_key(s.access_instructions) or
    water_admin.identity_key(prior.operating_hours)<>water_admin.identity_key(s.operating_hours) or
    water_admin.identity_key(prior.accessibility)<>water_admin.identity_key(s.accessibility) or
    abs(prior.latitude-(p_input->>'latitude')::numeric)>0.00005 or
    abs(prior.longitude-(p_input->>'longitude')::numeric)>0.00006
  ) then basis:='material'; end if;
  -- No self-awards, inactive accounts or rapid repeat visit credits.
  if actor<>s.submitted_by and basis is not null
    and exists(select from public.portal_roles where user_id=s.submitted_by and revoked_at is null)
    and (basis='registration' or least(s.measured_at,now())>=prior.verified_at+interval '504 hours')
    and not exists(select from water_admin.awards a where a.site=site_id and a.category='visit'
      and a.awarded>now()-interval '504 hours') then
    insert into water_admin.awards(inspection,member,site,category,units,reviewer,basis)
    values(s.id,s.submitted_by,site_id,case when basis='registration' then s.kind else 'visit' end,
      case when basis='registration' then 2 else 1 end,actor,basis);
  end if;
  return site_id;
end $$;

revoke all on function public.apply_volunteer(jsonb,text,uuid),public.invitation_ready(uuid),public.invitation_result(uuid,uuid),
 public.recruitment(),
 public.staff_decision(uuid,text,text),
 public.can_train(),
 public.complete_training(text[],boolean),
 public.log_service(timestamp,integer,text,text,uuid),
 public.review_service(uuid,text,integer,text),
 public.service_records(boolean),
 public.routine_days(),
 public.month_results(date),
 public.manage_program(text,date,text,text) from public,anon,authenticated,service_role;
grant execute on function public.apply_volunteer(jsonb,text,uuid) to anon;
grant execute on function public.invitation_ready(uuid),public.invitation_result(uuid,uuid) to service_role;
grant execute on function public.recruitment(),
 public.staff_decision(uuid,text,text),
 public.can_train(),
 public.complete_training(text[],boolean),
 public.log_service(timestamp,integer,text,text,uuid),
 public.review_service(uuid,text,integer,text),
 public.service_records(boolean),
 public.routine_days(),
 public.month_results(date),
 public.manage_program(text,date,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
