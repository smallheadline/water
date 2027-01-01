begin;
alter table public.portal_roles add column session_cutoff timestamptz not null default '-infinity',
 add column banned boolean not null default false,
 add column closed boolean not null default false,
 add column disqualified boolean not null default false,
 add constraint terminal_role check(not (banned or closed) or (role='volunteer' and revoked_at is not null and not paused));
create or replace function water_admin.active_portal_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id = s.user_id
    where s.user_id = auth.uid()
      and s.id = (auth.jwt()->>'session_id')::uuid
      and (s.not_after is null or s.not_after > clock_timestamp())
      and u.email_confirmed_at is not null
      and u.deleted_at is null
      and not exists(select from public.portal_roles r where r.user_id=u.id
        and (r.revoked_at is not null or s.created_at is null or s.created_at<=r.session_cutoff))
      and u.is_anonymous is false
      and (u.banned_until is null or u.banned_until <= now())
  )
$$;
create or replace function water_admin.ticket_active(p_actor uuid,p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
      join public.portal_roles r on r.user_id=u.id
    where s.id=p_session and u.id=p_actor and (s.not_after is null or s.not_after>clock_timestamp())
      and u.email_confirmed_at is not null and u.is_anonymous is false
      and (u.banned_until is null or u.banned_until<=now())
      and u.deleted_at is null and s.created_at>r.session_cutoff and r.revoked_at is null and r.role in ('volunteer','admin')
  )
$$;

-- Covers the original suspend/revoke/resume RPC as well. Restoring access requires a fresh login.
create function water_admin.cut_sessions() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.banned and not new.banned or old.closed and not new.closed then raise exception 'Terminal account';end if;
 if new.revoked_at is distinct from old.revoked_at or new.paused<>old.paused or new.closed<>old.closed or new.banned<>old.banned then
  new.session_cutoff:=clock_timestamp();
 end if;
 if old.paused and new.revoked_at is null then
  delete from water_admin.denied_signup where subject=new.user_id;
 elsif new.revoked_at is not null then
  insert into water_admin.denied_signup(address,subject)
    select sha256(convert_to(lower(email),'UTF8')),new.user_id from auth.users where id=new.user_id and email is not null
    union select original_address,new.user_id from water_admin.training where member=new.user_id and original_address is not null
    on conflict do nothing;
 end if;
 return new;
end $$;
create trigger cut_sessions before update on public.portal_roles for each row execute function water_admin.cut_sessions();

create function water_admin.reject_return() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from water_admin.denied_signup where address=new.address) then raise exception 'Registration denied'; end if;
 return new;
end $$;
create trigger reject_return before insert or update of member,address on water_admin.signup_requests for each row execute function water_admin.reject_return();
-- Recheck email when training completes, including the invitation path.
create function water_admin.no_return() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from auth.users u join water_admin.denied_signup d on d.address=sha256(convert_to(lower(u.email),'UTF8'))
   where u.id=new.user_id) then raise exception 'Registration denied'; end if;
 return new;
end $$;
create trigger no_return before insert on public.portal_roles for each row execute function water_admin.no_return();
revoke all on function water_admin.cut_sessions(),water_admin.reject_return(),water_admin.no_return() from public,anon,authenticated,service_role;


-- The invitation queue no longer needs a second, unbounded role inventory.
create or replace function public.recruitment() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin();
begin
 return jsonb_build_object('applications',coalesce((select jsonb_agg((to_jsonb(a)-'form_id'-'attempt'-'sender_session'-'sender'-'recipient')||
 jsonb_build_object('history',coalesce((select jsonb_agg(jsonb_build_object('action',action,'note',note,'at',recorded,'actor',actor_profile.handle) order by e.id desc)
 from water_admin.staff_events e left join water_admin.profiles actor_profile on actor_profile.member=e.actor where subject=a.id),'[]')) order by created desc)
 from water_admin.applications a),'[]'));
end $$;

-- Preserve the invitation RPC but retire the older unconfirmed role mutation path.
alter function public.staff_decision(uuid,text,text) set schema water_admin;
revoke all on function water_admin.staff_decision(uuid,text,text) from public,anon,authenticated,service_role;
create function public.staff_decision(target uuid,decision text,reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform water_admin.require_admin();
 if decision in ('suspend','resume','revoke') then raise exception 'Use confirmed account management';end if;
 return water_admin.staff_decision(target,decision,reason);
end $$;
revoke all on function public.staff_decision(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.staff_decision(uuid,text,text) to authenticated;

-- Keep legacy moderation for reports and ledger corrections. Protect administrator
-- profiles and serialize old assignment-based resets with rename and account closure.
alter function public.moderate(text,text,text) set schema water_admin;
revoke all on function water_admin.moderate(text,text,text) from public,anon,authenticated,service_role;
create function public.moderate(p_target text,p_action text,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform water_admin.require_admin();
 if p_action='reset' then
   perform water_admin.lock_engagement('handles');
   perform 1 from public.portal_roles r join water_admin.profiles p on p.member=r.user_id
     where p.assignment=p_target::uuid and r.role='volunteer' and not r.closed and not r.banned for update of r;
   if not found then raise exception 'Protected or stale target' using errcode='PT409';end if;
 elsif p_action='reverse' then
   perform water_admin.lock_engagement('competitions');
 end if;
 perform water_admin.require_admin();
 perform water_admin.moderate(p_target,p_action,p_reason);
end $$;
revoke all on function public.moderate(text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.moderate(text,text,text) to authenticated;

-- Lock and recheck at insertion as legacy requests can wait on the hours
-- or evidence budget gate after the initial authorization check.
create function water_admin.guard_member_write() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.portal_roles where user_id=auth.uid() and revoked_at is null for share;
 if not found or not water_admin.active_portal_session() then
   raise exception 'Inactive member' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function water_admin.guard_member_write() from public,anon,authenticated,service_role;
create trigger guard_service before insert on water_admin.service for each row execute function water_admin.guard_member_write();
create trigger guard_attempt before insert on water_admin.evidence for each row execute function water_admin.guard_member_write();

create function public.manage_member(target_id uuid,operation text,reason text,confirmed boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin(); note text:=water_admin.require_note(reason); r public.portal_roles;
begin
 if confirmed is not true or length(note)>600 then raise exception 'Confirm decision'; end if;
 perform water_admin.lock_engagement('enrollment');
 perform water_admin.lock_engagement('signup');
 perform water_admin.lock_engagement('competitions');
 perform water_admin.lock_engagement('handles');
 perform water_admin.require_admin();
 select * into r from public.portal_roles where user_id=target_id and role='volunteer' and user_id<>actor for update;
 if not found or ((r.closed or r.banned) and operation is distinct from 'delete') then raise exception 'Protected account';end if;
 perform water_admin.require_admin();
 if operation in ('suspend','resume','revoke') then
   perform water_admin.staff_decision(target_id,operation,note);
   return target_id;
 elsif operation='provisional' and not r.provisional and not r.is_test and (r.revoked_at is null or r.paused) then
   -- Existing pending records remain reviewable but cannot qualify the member.
   -- first_observation counts every pending record. Only a NEW first_review can promote.
   update public.portal_roles set provisional=true where user_id=target_id;
 elsif operation='sessions' then
   update public.portal_roles set session_cutoff=clock_timestamp() where user_id=target_id;
 elsif operation in ('ban','delete') then
   update public.portal_roles set revoked_at=clock_timestamp(),paused=false,
     closed=operation='delete',banned=banned or operation='ban' where user_id=target_id;
   if operation='delete' then
     update water_admin.profiles set handle=default,assignment=default,chosen=false,listed=false,avatar='initials' where member=target_id;
   end if;
 elsif operation in ('exclude','include') then
   update public.portal_roles set disqualified=operation='exclude' where user_id=target_id;
 elsif operation='reset' then
   perform water_admin.moderate((select assignment::text from water_admin.profiles where member=target_id),'reset',note);
 else raise exception 'Invalid decision'; end if;
 insert into water_admin.staff_events(actor,subject,action,note) values(actor,target_id,operation,note);
 return target_id;
end $$;

-- Disqualification affects calculated standings only. Preserve the frozen scores and original ranks.
create or replace function water_admin.month_scores(period date) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(member,units),'{}') from (
  select c.member,sum(c.units) units from water_admin.credits c
  join public.portal_roles r on r.user_id=c.member and r.revoked_at is null
   and r.role='volunteer' and r.is_test is false and not r.paused and not r.disqualified
  join water_admin.profiles p on p.member=c.member and p.chosen and p.listed
  where c.awarded>=period::timestamp at time zone 'America/Chicago'
   and c.awarded<(period+interval '1 month') at time zone 'America/Chicago'
  group by c.member) q
$$;
alter table public.water_locations add column removed_at timestamptz,
 add column blocked boolean not null default false,
 add constraint removed_private check((removed_at is null or (status='suspended' and not is_public)) and (not blocked or removed_at is not null));
create index removed_blocked on public.water_locations(kind) where blocked;

-- Exact normalized identity AND matching position, never a proximity-only exclusion.
-- An explicit revisit of the blocked ID cannot substitute a new identity.
create function water_admin.check_blocked_site() returns trigger language plpgsql security definer set search_path='' as $$
declare linked uuid;
begin
 if tg_table_name='submissions' then
   perform water_admin.lock_engagement('registrations');
   linked:=new.reinspection_of;
 elsif new.removed_at is not null then return new;
 elsif tg_op='UPDATE' and old.removed_at is not null then return new;
 end if;
 if exists(select from public.water_locations w where
  (w.id=linked and w.removed_at is not null) or
  (w.blocked and w.kind=new.kind
    and water_admin.identity_key(w.name)=water_admin.identity_key(new.name)
    and water_admin.identity_key(w.address)=water_admin.identity_key(new.address)
    and abs(w.latitude-new.latitude)<0.00001 and abs(w.longitude-new.longitude)<0.000012))
 then raise exception 'Blocked location' using errcode='PT409'; end if;
 return new;
end $$;
create trigger blocked_observation before insert on public.submissions for each row execute function water_admin.check_blocked_site();
create trigger blocked_publication before insert or update of is_public,latitude,longitude,name,address,kind on public.water_locations
 for each row when (new.is_public) execute function water_admin.check_blocked_site();
revoke all on function water_admin.check_blocked_site() from public,anon,authenticated,service_role;

-- Serialize new inspections, reviews, edits and removals before locking a site.
-- Recheck author eligibility after waiting. Rejection remains possible after a ban.
alter function public.admin_review(uuid,text,jsonb) rename to publish_00900;
alter function public.publish_00900(uuid,text,jsonb) set schema water_admin;
alter function public.admin_manage(uuid,integer,text,jsonb) rename to edit_00900;
alter function public.edit_00900(uuid,integer,text,jsonb) set schema water_admin;
alter function public.admin_detail(uuid,boolean) set schema water_admin;
revoke all on function water_admin.publish_00900(uuid,text,jsonb),water_admin.edit_00900(uuid,integer,text,jsonb),
 water_admin.admin_detail(uuid,boolean) from public,anon,authenticated,service_role;

create function public.admin_review(p_id uuid,p_action text,p_input jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
begin
 perform water_admin.require_admin();
 perform water_admin.lock_engagement('registrations');
 if p_action in ('approve','reinspect') then
   perform 1 from public.portal_roles r join public.submissions s on s.submitted_by=r.user_id
    where s.id=p_id and r.revoked_at is null for update of r;
   if not found then raise exception 'Inactive author' using errcode='PT409';end if;
 end if;
 return water_admin.publish_00900(p_id,p_action,p_input);
end $$;
create function public.admin_manage(p_id uuid,p_revision integer,p_action text,p_input jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
begin
 perform water_admin.require_admin();
 perform water_admin.lock_engagement('registrations');
 return water_admin.edit_00900(p_id,p_revision,p_action,p_input);
end $$;

-- Local equirectangular distances in metres for review only. Compare the original
-- fix AND the adjusted pin, with a bounded allowance for measurement uncertainty.
create function public.admin_detail(p_id uuid,p_managed boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb:=water_admin.admin_detail(p_id,p_managed); nearby jsonb;
begin
 if p_managed or result is null then return result;end if;
 select coalesce(jsonb_agg(q order by q.metres,q.id),'[]') into nearby from (
   select w.id,w.name,w.address,round(d.metres)::int metres
   from public.submissions s join public.water_locations w on w.blocked and w.kind=s.kind
   cross join lateral (
     select min(111195*sqrt((w.latitude-x.lat)^2+
       ((w.longitude-x.lon)*cos(radians(w.latitude)))^2)) metres
     from (values(s.latitude,s.longitude),(s.measured_latitude,s.measured_longitude)) x(lat,lon)
   ) d
   where s.id=p_id and d.metres<=least(50,greatest(25,s.measured_accuracy_m+w.gps_accuracy_m))
   order by d.metres,w.id limit 5
 ) q;
 return result||jsonb_build_object('nearby_blocks',nearby);
end $$;
revoke all on function public.admin_review(uuid,text,jsonb),public.admin_manage(uuid,integer,text,jsonb),
 public.admin_detail(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.admin_review(uuid,text,jsonb),public.admin_manage(uuid,integer,text,jsonb),
 public.admin_detail(uuid,boolean) to authenticated;

-- Preserve audit snapshots independently for the rare unlinked legacy record eligible for erasure.
create table water_admin.retained_history as select * from public.verification_logs with no data;
alter table water_admin.retained_history enable row level security;
revoke all on water_admin.retained_history from public,anon,authenticated,service_role;

create function public.manage_site(target_id uuid,expected_revision integer,operation text,reason text,confirmation text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=water_admin.require_admin(); note text:=water_admin.require_note(reason); w public.water_locations;
begin
 if confirmation is distinct from (case when operation='purge' then 'DELETE '||target_id::text else 'confirm' end)
   or length(note)>600 then raise exception 'Confirm action';end if;
 perform water_admin.lock_engagement('registrations');
 perform water_admin.require_admin();
 select * into w from public.water_locations where id=target_id for update;
 if not found or w.revision is distinct from expected_revision then raise exception 'Stale target';end if;
 perform water_admin.require_admin();
 if operation='unpublish' and w.is_public then
   perform public.admin_manage(w.id,w.revision,'suspend',jsonb_build_object('notes',note));
 elsif operation in ('remove','block') and w.removed_at is null then
   update public.water_locations set removed_at=clock_timestamp(),blocked=operation='block',
     is_public=false,status='suspended',suspended_at=clock_timestamp(),revision=revision+1,
     admin_action=operation,admin_actor=actor,admin_notes=note where id=w.id;
 elsif operation='recover' and w.removed_at is not null then
   -- Recovery never republishes. Require a new visit after recovery.
   update public.water_locations set removed_at=null,blocked=false,suspended_at=clock_timestamp(),revision=revision+1,
    admin_action=operation,admin_actor=actor,admin_notes=note where id=w.id;
 elsif operation='purge' and not w.blocked and w.removed_at<clock_timestamp()-interval '30 days'
    and w.source_inspection is null and w.latest_inspection is null and cardinality(w.photo_paths)=0
    and not exists(select from public.submissions where location_id=w.id or reinspection_of=w.id)
    and not exists(select from public.status_reports where location_id=w.id)
    and not exists(select from water_admin.awards where site=w.id)
    and not exists(select from water_admin.duplicate_overrides where site=w.id or w.id=any(matches)) then
    with retained as (delete from public.verification_logs where location_id=w.id returning *)
      insert into water_admin.retained_history select * from retained;
    delete from public.water_locations where id=w.id;
 else raise exception 'Ineligible action'; end if;
 insert into water_admin.staff_events(actor,subject,action,note) values(actor,w.id,operation,note);
end $$;

-- Prevent older admin forms from changing archived evidence or restoring removed listings.
create function water_admin.freeze_archived() returns trigger language plpgsql set search_path='' as $$
begin
 if old.removed_at is not null and new.removed_at is not null then raise exception 'Recover before review';end if;
 return new;
end $$;
create trigger freeze_archived before update on public.water_locations for each row execute function water_admin.freeze_archived();
revoke all on function water_admin.freeze_archived() from public,anon,authenticated,service_role;

create or replace function public.admin_dashboard(p_filter text,p_offset integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  stats jsonb;
  items jsonb;
begin
  perform water_admin.require_admin();
  select jsonb_build_object('all',count(*),
    'revisits',count(*) filter(where status='pending' and reinspection_of is not null),
    'suspected',count(*) filter(where status='pending' and seasonal_basis='suspected'),
    'pending',count(*) filter(where status='pending'),
    'accepted',count(*) filter(where status='accepted'),'rejected',count(*) filter(where status='rejected'))
  into stats from public.submissions;
  select stats || jsonb_build_object(
    'locations',count(*),
    'published',count(*) filter(where w.is_public and w.status='approved'),
    'suspended',count(*) filter(where w.status='suspended'),
    'overdue',count(*) filter(where v.needs_reinspection),
    'broken',count(*) filter(where w.operational_status='broken'),
    'seasonal',count(*) filter(where w.operational_status='seasonal_unavailable' and w.seasonal_confirmed))
  into stats from public.water_locations w join water_admin.location_review v using(id)
    where w.removed_at is null and w.status in ('approved','suspended');
  select coalesce(jsonb_agg(to_jsonb(r) order by created_at desc,id),'[]'::jsonb) into items from (
    select id,name,address,kind,status,operational_status,potable_water_confirmed,nonpotable,
      seasonal_basis,reinspection_of is not null as revisit,created_at,false as managed,null::timestamptz as due
      from public.submissions where (p_filter='revisits' and reinspection_of is not null and status='pending')
        or (p_filter='suspected' and seasonal_basis='suspected' and status='pending')
        or p_filter='all' or (p_filter in ('pending','accepted','rejected') and status=p_filter)
    union all
    select w.id,w.name,w.address,w.kind,w.status,
      case when w.operational_status='seasonal_unavailable' and not w.seasonal_confirmed
        then 'unknown' else w.operational_status end,w.potable_water_confirmed,w.nonpotable,
      case when w.operational_status='seasonal_unavailable' and not w.seasonal_confirmed then 'suspected' end,
      false,w.created_at,true,v.reinspection_due_at
      from public.water_locations w join water_admin.location_review v using(id)
      where w.removed_at is null and w.status in ('approved','suspended') and (
        p_filter='locations' or (p_filter='published' and w.is_public and w.status='approved')
        or (p_filter='suspended' and w.status='suspended') or (p_filter='overdue' and v.needs_reinspection)
        or (p_filter='broken' and w.operational_status='broken')
        or (p_filter='seasonal' and w.operational_status='seasonal_unavailable' and w.seasonal_confirmed))
    order by created_at desc,id limit 20 offset greatest(0,p_offset)
  ) r;
  return jsonb_build_object('counts',stats,'items',items);
end;
$$;

revoke all on function public.manage_member(uuid,text,text,boolean),
 public.manage_site(uuid,integer,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.manage_member(uuid,text,text,boolean),
 public.manage_site(uuid,integer,text,text,text) to authenticated;
-- Keep the earlier operations page bounded too. Aggregate exports use full counts.
drop function public.admin_engagement();
create function public.admin_engagement(p_members integer default 1,p_schedule integer default 1,
 p_reports integer default 1,p_ledger integer default 1) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform water_admin.require_admin();
 if exists(select from unnest(array[p_members,p_schedule,p_reports,p_ledger]) n
    where n is null or n not between 1 and 1000000) then raise exception 'Invalid page';end if;
 return (with members as (
   select p.member,p.handle,p.assignment,p.listed,p.chosen,r.role from water_admin.profiles p
   join public.portal_roles r on r.user_id=p.member where r.revoked_at is null and not r.is_test
 ), sites as (
   select id,name,due,due<=now() overdue from water_admin.sites
 ), reports as (
   select r.id,r.location_id,w.name,r.description,r.created_at from public.status_reports r
   join public.water_locations w on w.id=r.location_id where r.resolved_at is null
 )
 select jsonb_build_object('impact',public.water_impact(),
   'counts',jsonb_build_object('members',(select count(*) from members),'reports',(select count(*) from reports),
     'schedule',(select count(*) from sites),'ledger',(select count(*) from water_admin.awards),
     'volunteers',(select count(*) from members where role='volunteer'),
     'listed',(select count(*) from members where listed),'overdue',(select count(*) from sites where overdue)),
   'members',coalesce((select jsonb_agg(q order by handle) from (
      select m.handle,m.assignment,m.listed,m.chosen,m.role,coalesce(sum(c.units),0) units,count(c.inspection) contributions
      from (select * from members order by handle limit 20 offset (p_members-1)*20) m
      left join water_admin.credits c on c.member=m.member
      group by m.handle,m.assignment,m.listed,m.chosen,m.role) q),'[]'),
   'reports',coalesce((select jsonb_agg(q order by created_at,id) from (
      select * from reports order by created_at,id limit 20 offset (p_reports-1)*20) q),'[]'),
   'schedule',coalesce((select jsonb_agg(q order by due,id) from (
      select * from sites order by due,id limit 20 offset (p_schedule-1)*20) q),'[]'),
   'ledger',coalesce((select jsonb_agg(q order by awarded desc,inspection) from (
      select a.inspection,a.awarded,a.units,a.basis,p.handle,c.reason,c.recorded,reviewer.handle approved_by,moderator.handle reversed_by
      from water_admin.awards a join water_admin.profiles p on p.member=a.member
      left join water_admin.profiles reviewer on reviewer.member=a.reviewer
      left join water_admin.corrections c on c.subject=a.inspection and c.action='reverse'
      left join water_admin.profiles moderator on moderator.member=c.actor
      order by a.awarded desc,a.inspection limit 20 offset (p_ledger-1)*20) q),'[]')));
end $$;
revoke all on function public.admin_engagement(integer,integer,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.admin_engagement(integer,integer,integer,integer) to authenticated;
notify pgrst,'reload schema';
commit;
