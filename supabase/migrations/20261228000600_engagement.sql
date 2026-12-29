begin;

-- No Data API table access. Portal roles remain the sole membership authority.
alter table public.portal_roles add column is_test boolean not null default false;
-- Explicit SQL operator decision only. Never infer test status from identity.
create table water_admin.test_designations (
  id bigint generated always as identity primary key,
  member uuid not null, is_test boolean not null, reason text not null,
  operator_name text not null default session_user,
  recorded timestamptz not null default clock_timestamp()
);
alter table water_admin.test_designations enable row level security;
revoke all on water_admin.test_designations from public,anon,authenticated,service_role;
create function water_admin.designate_test_account(p_member uuid,p_expected_handle text,p_test boolean,p_reason text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from water_admin.profiles where member=p_member and handle=p_expected_handle for update;
  if not found then raise exception 'Confirm member and current handle'; end if;
  update public.portal_roles set is_test=p_test where user_id=p_member and is_test<>p_test;
  if not found then raise exception 'Missing role or unchanged designation'; end if;
  insert into water_admin.test_designations(member,is_test,reason)
    values(p_member,p_test,water_admin.require_note(p_reason));
end $$;
revoke all on function water_admin.designate_test_account(uuid,text,boolean,text) from public,anon,authenticated,service_role;

-- A row write serializes each decision and rejects stale repeatable-read
-- snapshots. Always take the gate before reading the protected records.
create table water_admin.engagement_gates (
  scope text primary key, revision bigint not null default 0
);
insert into water_admin.engagement_gates(scope) values ('handles'),('reports'),('registrations');
alter table water_admin.engagement_gates enable row level security;
revoke all on water_admin.engagement_gates from public,anon,authenticated,service_role;
create function water_admin.lock_engagement(p_scope text) returns void
language plpgsql security invoker set search_path='' as $$
begin
  update water_admin.engagement_gates set revision=revision+1 where scope=p_scope;
  if not found then raise exception 'Missing engagement gate'; end if;
end $$;
revoke all on function water_admin.lock_engagement(text) from public,anon,authenticated,service_role;
create table water_admin.profiles (
  member uuid primary key references auth.users(id) on delete cascade,
  assignment uuid not null unique default gen_random_uuid(),
  handle text not null default ('Scout_'||left(replace(gen_random_uuid()::text,'-',''),14)),
  chosen boolean not null default false,
  listed boolean not null default false,
  avatar text not null default 'initials' check(avatar in ('initials','drop','compass','river')),
  check(handle collate "C" ~ '^[A-Za-z][A-Za-z0-9_]{2,19}$'),
  check(not listed or chosen)
);
create unique index handle_unique on water_admin.profiles(lower(handle collate "C"));
create table water_admin.awards (
  inspection uuid primary key references public.submissions,
  member uuid not null references auth.users,
  site uuid not null references public.water_locations,
  category text not null check(category in ('business','fountain','visit')),
  units smallint not null check(units=case when category='visit' then 1 else 2 end),
  awarded timestamptz not null default now(),
  reviewer uuid not null,
  basis text not null
);
create unique index one_registration on water_admin.awards(site) where category<>'visit';
create index site_visits on water_admin.awards(site,awarded);
create table water_admin.duplicate_overrides (
  inspection uuid primary key references public.submissions,
  site uuid not null references public.water_locations,
  matches uuid[] not null check(cardinality(matches)>0),
  reviewer uuid not null, justification text not null,
  recorded timestamptz not null default clock_timestamp()
);
alter table water_admin.duplicate_overrides enable row level security;
revoke all on water_admin.duplicate_overrides from public,anon,authenticated,service_role;
create table water_admin.corrections (
  id bigint generated always as identity primary key,
  actor uuid not null, subject uuid not null,
  action text not null check(action in ('reverse','reset','resolve','dismiss')),
  reason text not null,
  recorded timestamptz not null default now(),
  removed_handle text
);
create unique index single_reversal on water_admin.corrections(subject) where action='reverse';
create unique index blocked_names on water_admin.corrections(lower(removed_handle collate "C"));
alter table water_admin.profiles enable row level security;
alter table water_admin.awards enable row level security;
alter table water_admin.corrections enable row level security;
revoke all on water_admin.profiles,water_admin.awards,water_admin.corrections from public,anon,authenticated;

create function water_admin.init_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into water_admin.profiles(member) values(new.user_id) on conflict(member) do nothing;
  return new;
end $$;
create trigger profile_on_invite after insert on public.portal_roles for each row execute function water_admin.init_profile();
insert into water_admin.profiles(member) select user_id from public.portal_roles;

create function water_admin.member_id() returns uuid language plpgsql security definer set search_path='' as $$
begin
  if not water_admin.active_portal_session() or not exists(
    select from public.portal_roles where user_id=auth.uid() and revoked_at is null
  ) then raise exception 'Active member required' using errcode='42501'; end if;
  return auth.uid();
end $$;

create function public.save_profile(p_handle text,p_avatar text,p_listed boolean)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.member_id(); h text:=btrim(p_handle);
begin
  perform water_admin.lock_engagement('handles');
  if h is null or h collate "C" !~ '^[A-Za-z][A-Za-z0-9_]{2,19}$'
    or lower(replace(h collate "C",'_','')) ~ '^(admin|moderator|official|staff|support|fssp|fortsmithwater|system|root|scout[a-f0-9]{14}$)'
    or exists(select from water_admin.corrections where lower(removed_handle collate "C")=lower(h collate "C"))
    then raise exception 'Unavailable username' using errcode='22023'; end if;
  update water_admin.profiles set assignment=case when handle=h then assignment else gen_random_uuid() end,
    handle=h,chosen=true,avatar=p_avatar,listed=p_listed where member=actor;
end $$;

-- Preserve Phase 4 checks verbatim. The only callable entry point now also
-- adjudicates contributions. Row locks and the ledger PK cover retry races.
alter function public.admin_review(uuid,text,jsonb) set schema water_admin;
revoke all on function water_admin.admin_review(uuid,text,jsonb) from public,anon,authenticated;
create function public.admin_review(p_id uuid,p_action text,p_input jsonb) returns uuid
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
  elsif least(s.measured_at,now()) >= prior.verified_at+prior.reinspection_interval_days*interval '24 hours' then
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
    and not exists(select from water_admin.awards a where a.site=site_id and a.category='visit'
      and a.awarded>now()-interval '30 days') then
    insert into water_admin.awards(inspection,member,site,category,units,reviewer,basis)
    values(s.id,s.submitted_by,site_id,case when basis='registration' then s.kind else 'visit' end,
      case when basis='registration' then 2 else 1 end,actor,basis);
  end if;
  return site_id;
end $$;

-- Private projections used only by guarded functions.
create view water_admin.credits as
select a.* from water_admin.awards a
join public.submissions s on s.id=a.inspection and s.status='accepted' and s.location_id=a.site
join public.portal_roles r on r.user_id=a.member and not r.is_test
where not exists(select from water_admin.corrections c where c.action='reverse' and c.subject=a.inspection);
create view water_admin.sites as
select w.*,w.verified_at+w.reinspection_interval_days*interval '24 hours' as due
from public.water_locations w
where w.status='approved' and w.is_public and w.verified_at<=now()
  and w.free_without_purchase and w.potable_water_confirmed and (w.kind='business' or w.field_verified)
  and not exists(select from public.submissions s join public.portal_roles r on r.user_id=s.submitted_by
    where s.id in (w.source_inspection,w.latest_inspection) and r.is_test);
revoke all on water_admin.credits,water_admin.sites from public,anon,authenticated;
-- Restrict the Phase 2 anon policy further for previously published test data.
-- The definer owns the private view and underlying tables. No test identity is returned.
create function water_admin.directory_site(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from water_admin.sites where id=p_id)
$$;
revoke all on function water_admin.directory_site(uuid) from public,anon,authenticated;
grant execute on function water_admin.directory_site(uuid) to anon;
create policy exclude_test_sites on public.water_locations as restrictive for select to anon
  using (water_admin.directory_site(id));

create function public.water_impact() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('sources',count(*),'fountains',count(*) filter(where kind='fountain'),
   'businesses',count(*) filter(where kind='business'),
   'working',count(*) filter(where operational_status='working'),
   'broken',count(*) filter(where operational_status='broken'),
   'seasonal',count(*) filter(where operational_status='seasonal_unavailable'),
   'unknown',count(*) filter(where operational_status='unknown'),
   'overdue',(select count(*) from water_admin.sites where due<=now()),
   'visits',(select count(*) from public.submissions s join public.portal_roles r on r.user_id=s.submitted_by
     where s.status='accepted' and s.reinspection_of is not null and not r.is_test
       and not exists(select from water_admin.corrections where action='reverse' and subject=s.id)),
   'contributors',(select count(distinct member) from water_admin.credits a join public.portal_roles r
     on r.user_id=a.member where r.revoked_at is null))
 from water_admin.sites where due>now()
$$;

create function public.volunteer_summary(p_period text default 'all') returns jsonb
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
  where r.revoked_at is null and not r.is_test and p.listed and p.chosen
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

-- Category-only intake. Serialize and throttle even direct anon RPC calls.
create index reports_recent on public.status_reports(created_at);
create index reports_site on public.status_reports(location_id,created_at);
create function public.report_problem(p_site uuid,p_issue text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_issue is null or p_issue not in ('Broken fountain','Water unavailable','Incorrect location','Access changed')
   or not exists(select from water_admin.sites where id=p_site and (kind='fountain' or p_issue<>'Broken fountain'))
   then raise exception 'Invalid report' using errcode='22023'; end if;
 perform water_admin.lock_engagement('reports');
 if exists(select from public.status_reports where location_id=p_site and description=p_issue
       and (resolved_at is null or created_at>now()-interval '1 hour'))
   or exists(select from public.status_reports where location_id=p_site and created_at>now()-interval '1 minute')
   or (select count(*) from public.status_reports where created_at>now()-interval '10 minutes')>=30
   or (select count(*) from public.status_reports where location_id=p_site and created_at>now()-interval '1 day')>=8
   then raise exception 'Report limit reached' using errcode='PT429'; end if;
 insert into public.status_reports(location_id,description) values(p_site,p_issue);
end $$;

create function public.admin_engagement() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform water_admin.require_admin();
 return jsonb_build_object('impact',public.water_impact(),
  'members',coalesce((select jsonb_agg(m order by handle) from (
   select p.handle,p.assignment,p.listed,p.chosen,r.role,coalesce(sum(c.units),0) units,count(c.inspection) contributions
   from water_admin.profiles p join public.portal_roles r on r.user_id=p.member
   left join water_admin.credits c on c.member=p.member
   where r.revoked_at is null and not r.is_test group by p.member,r.role) m),'[]'),
  'reports',coalesce((select jsonb_agg(q order by created_at) from (
   select r.id,r.location_id,w.name,r.description,r.created_at from public.status_reports r
   join public.water_locations w on w.id=r.location_id where r.resolved_at is null) q),'[]'),
  'ledger',coalesce((select jsonb_agg(l order by awarded desc) from (
   select a.inspection,a.awarded,a.units,a.basis,p.handle,c.reason,c.recorded,reviewer.handle approved_by,moderator.handle reversed_by
   from water_admin.awards a join water_admin.profiles p on p.member=a.member
   left join water_admin.profiles reviewer on reviewer.member=a.reviewer
   left join water_admin.corrections c on c.subject=a.inspection and c.action='reverse'
   left join water_admin.profiles moderator on moderator.member=c.actor) l),'[]'),
  'schedule',coalesce((select jsonb_agg(q order by due) from (
   select id,name,due,due<=now() overdue from water_admin.sites) q),'[]'));
end $$;

create function public.moderate(p_target text,p_action text,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin(); note text:=water_admin.require_note(p_reason); target uuid; removed text;
begin
 if p_action='reset' then
   perform water_admin.lock_engagement('handles');
   select member,handle into target,removed from water_admin.profiles
     where assignment=p_target::uuid and chosen for update;
   if found then
     update water_admin.profiles set handle=default,assignment=default,chosen=false,listed=false
       where member=target;
   end if;
 elsif p_action='reverse' then
   select inspection into target from water_admin.awards where inspection=p_target::uuid for update;
 elsif p_action in ('resolve','dismiss') then
   update public.status_reports set resolved_at=now() where id=p_target::uuid and resolved_at is null returning id into target;
 end if;
 if target is null then raise exception 'Missing moderation target' using errcode='PT409'; end if;
 insert into water_admin.corrections(actor,subject,action,reason,removed_handle)
 values(actor,target,p_action,note,removed);
end $$;

revoke all on function water_admin.init_profile(),water_admin.member_id(),
 public.admin_review(uuid,text,jsonb),public.moderate(text,text,text),public.admin_engagement(),
 public.volunteer_summary(text),public.save_profile(text,text,boolean),public.water_impact(),
 public.report_problem(uuid,text) from public,anon,authenticated;
grant execute on function public.admin_review(uuid,text,jsonb),public.moderate(text,text,text),public.admin_engagement(),
 public.volunteer_summary(text),public.save_profile(text,text,boolean) to authenticated;
grant execute on function public.water_impact(),public.report_problem(uuid,text) to anon;
notify pgrst,'reload schema';
commit;
