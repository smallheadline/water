begin;

-- An old unchecked potability box means unknown, never an unsafe or safe finding.
-- An old seasonal observation alone does not document confirmed closure.
alter table public.submissions
  add column nonpotable boolean not null default false,
  -- Private, attributed to reviewed_by at reviewed_at. No direct client grant.
  add column public_access_review text,
  add constraint documented_fountain_access check (public_access_review is null or
    (kind='fountain' and status='accepted' and free_without_purchase is false
      and reviewed_by is not null and reviewed_at is not null
      and public_access_review ~ '[^[:space:]]')),
  add constraint distinct_water_observations check (not nonpotable or potable_water_confirmed is false);
alter table public.water_locations
  add column nonpotable boolean not null default false,
  add column seasonal_confirmed boolean not null default false,
  add constraint distinct_water_observations check (not (nonpotable and potable_water_confirmed)),
  add constraint confirmed_closure_only check (not seasonal_confirmed or operational_status='seasonal_unavailable'),
  drop constraint verified_before_approval,
  add constraint verified_before_approval check (status <> 'approved' or (
    verified_at is not null and isfinite(verified_at) and verified_at <= now() and
    verified_by is not null and verified_by ~ '[^[:space:]]' and
    access_instructions ~ '[^[:space:]]' and
    free_without_purchase and (kind='fountain' or potable_water_confirmed) and
    (kind = 'business' or (
      field_verified and
      coalesce(array_to_string(photo_paths,''),'') ~ '[^[:space:]]' and
      (gps_accuracy_m <= 5 or
        (position_confirmed_at is not null and position_confirmed_at <= verified_at))
    ))
  ));

grant insert(nonpotable),select(nonpotable) on public.submissions to authenticated;

-- Retain the original view column order, ACLs, and restrictive test-account policy.
create or replace view water_admin.sites as
select w.id,w.kind,w.name,w.address,w.access_instructions,w.operating_hours,w.accessibility,
  w.photo_paths,w.latitude,w.longitude,w.gps_accuracy_m,w.position_confirmed_by,w.position_confirmed_at,
  w.position_confirmation_method,w.operational_status,w.potable_water_confirmed,w.field_verified,
  w.free_without_purchase,w.verified_at,w.reinspection_interval_days,w.verified_by,w.status,w.is_public,
  w.created_at,w.latest_inspection,w.suspended_at,w.source_inspection,w.geographic_review,
  w.geography_checked_by,w.geography_checked_at,w.admin_action,w.admin_actor,w.admin_notes,w.revision,
  w.verified_at+w.reinspection_interval_days*interval '24 hours' as due,
  case
    when w.verified_at+w.reinspection_interval_days*interval '24 hours'<=now() then 'unconfirmed'
    when w.operational_status='broken' then 'broken'
    when w.operational_status='seasonal_unavailable' and w.seasonal_confirmed then 'seasonal'
    when w.operational_status='working' and w.potable_water_confirmed and not w.nonpotable then 'available'
    else 'unconfirmed'
  end as classification, w.nonpotable, w.seasonal_confirmed
from public.water_locations w
where w.status='approved' and w.is_public and w.verified_at<=now()
  and w.free_without_purchase and ((w.kind='business' and w.potable_water_confirmed)
    or (w.kind='fountain' and w.field_verified))
  and not exists(select from public.submissions s join public.portal_roles r on r.user_id=s.submitted_by
    where s.id in (w.source_inspection,w.latest_inspection) and r.is_test);

-- Phase 8B and other unversioned readers treat every result as a destination.
-- Keep the original table grants and approval policy. The existing restrictive
-- exclude_test_sites policy calls this predicate on every anonymous table read.
create or replace function water_admin.directory_site(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from water_admin.sites where id=p_id and classification='available')
$$;

-- Only classification-aware clients opt in to infrastructure. Project the
-- sessionless, reviewed public set explicitly. Never expose the private view.
create function public.water_infrastructure_v2() returns table (
  id uuid,kind text,name text,address text,access_instructions text,operating_hours text,
  accessibility text,latitude numeric,longitude numeric,gps_accuracy_m numeric,
  field_verified boolean,free_without_purchase boolean,verified_at timestamptz,
  operational_status text,potable_water_confirmed boolean,nonpotable boolean,
  seasonal_confirmed boolean,reinspection_interval_days integer,overdue boolean,
  classification text
) language sql stable security definer set search_path='' as $$
  select s.id,s.kind,s.name,s.address,s.access_instructions,s.operating_hours,
    s.accessibility,s.latitude,s.longitude,s.gps_accuracy_m,s.field_verified,
    s.free_without_purchase,s.verified_at,s.operational_status,s.potable_water_confirmed,
    s.nonpotable,s.seasonal_confirmed,s.reinspection_interval_days,s.due<=now(),s.classification
  from water_admin.sites s
$$;
revoke all on function public.water_infrastructure_v2() from public,anon,authenticated;
grant execute on function public.water_infrastructure_v2() to anon;

create or replace function public.water_impact() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('sources',count(*),'fountains',count(*) filter(where kind='fountain'),
   'businesses',count(*) filter(where kind='business'),
   'available',count(*) filter(where classification='available'),
   -- Keep the original keys for older clients. Working means safe to recommend.
   'working',count(*) filter(where classification='available'),
   'broken',count(*) filter(where classification='broken'),
   'seasonal',count(*) filter(where classification='seasonal'),
   'unknown',count(*) filter(where classification='unconfirmed'),
   'overdue',count(*) filter(where due<=now()),
   'visits',(select count(*) from public.submissions s join public.portal_roles r on r.user_id=s.submitted_by
     where s.status='accepted' and s.reinspection_of is not null and not r.is_test
       and not exists(select from water_admin.corrections where action='reverse' and subject=s.id)),
   'contributors',(select count(distinct member) from water_admin.credits a join public.portal_roles r
     on r.user_id=a.member where r.revoked_at is null))
 from water_admin.sites
$$;

-- Replace the internal review function only. Phase 8B's public wrapper still
-- serializes registrations, rejects tests and controls all awards.
create or replace function water_admin.admin_review(p_id uuid,p_action text,p_input jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := water_admin.require_admin();
  explanation text := water_admin.require_note(p_input->>'notes');
  s public.submissions;
  field_time timestamptz;
  w public.water_locations;
  cutoff timestamptz;
  site uuid;
  lat numeric(10,8);
  lng numeric(11,8);
  geo text;
  method text;
  unsafe boolean;
  seasonal boolean;
  access_review text;
begin
  select * into s from public.submissions where id=p_id for update;
  if not found or s.status<>'pending' or s.location_id is not null then
    raise exception 'Inspection already reviewed or missing' using errcode='PT409';
  end if;
  if p_action='reject' then
    update public.submissions set status='rejected',reviewed_by=actor,reviewed_at=now(),
      review_notes=explanation where id=s.id;
    return s.id;
  end if;
  if p_action is distinct from (case when s.reinspection_of is null then 'approve' else 'reinspect' end)
    or num_nulls(s.submitted_by,s.measured_latitude,s.measured_longitude,s.latitude,s.longitude,
      s.measured_accuracy_m,s.gps_accuracy_m,s.measured_at,s.photo_paths,s.operational_status,
      p_input->>'latitude',p_input->>'longitude')>0
    or s.gps_accuracy_m<=0 or s.measured_accuracy_m<=0
    or not isfinite(s.measured_at) or s.measured_at > now()+interval '5 minutes'
    or s.measured_at <= now()-interval '90 days'
    or cardinality(s.photo_paths)>3 or coalesce(array_ndims(s.photo_paths),1)<>1
    or (cardinality(s.photo_paths)>0 and array_lower(s.photo_paths,1)<>1)
    or s.potable_water_confirmed is null or s.free_without_purchase is null
    or (s.kind='business' and (not s.potable_water_confirmed or not s.free_without_purchase))
    or (s.kind='business' and s.business_participation_confirmed is not true)
    or (s.kind='fountain' and cardinality(s.photo_paths)=0)
    or p_input->'confirmed' is distinct from 'true'::jsonb then
    raise exception 'Incomplete inspection confirmations' using errcode='22023';
  end if;
  -- Older forms asked about free water. Establish public access independently
  -- from flow and potability, preserving the volunteer's original answer.
  if s.kind='fountain' and not s.free_without_purchase then
    if p_input->'public_access' is distinct from 'true'::jsonb
       or jsonb_typeof(p_input->'access_evidence') is distinct from 'string' then
      raise exception 'Document free public access' using errcode='22023';
    end if;
    access_review:=water_admin.require_note(p_input->>'access_evidence');
  end if;
  -- A reviewer may flag an explicit warning documented in legacy notes,
  -- but cannot upgrade an unchecked box to potable or remove a warning.
  unsafe:=s.nonpotable or (p_input->>'potability' is not distinct from 'nonpotable');
  seasonal:=s.operational_status='seasonal_unavailable'
    and p_input->'seasonal_confirmed' is not distinct from 'true'::jsonb;
  if not s.potable_water_confirmed and (p_input->>'potability' is null or
    p_input->>'potability' is distinct from (case when unsafe then 'nonpotable' else 'unknown' end)) then
    raise exception 'Review the unconfirmed or nonpotable finding' using errcode='22023';
  end if;
  -- Allow Phase 3B clock skew without extending freshness into the future.
  -- Phase 2 requires position_confirmed_at <= verified_at <= now().
  field_time:=least(s.measured_at,now());
  if s.reinspection_of is not null then
    select * into w from public.water_locations where id=s.reinspection_of for update;
    if not found or w.status not in ('approved','suspended') or w.kind<>s.kind
      or w.revision is distinct from (p_input->>'revision')::integer then
      raise exception 'Reinspection target changed' using errcode='PT409';
    end if;
    -- An inconclusive visit cannot clear a previously documented warning.
    unsafe:=unsafe or (w.nonpotable and not s.potable_water_confirmed);
    cutoff:=greatest(w.verified_at,w.suspended_at,w.created_at);
    if s.created_at<=cutoff or field_time<=cutoff or (s.kind='business' and s.operational_status='unknown')
      or s.measured_at <= now()-w.reinspection_interval_days*interval '24 hours'
      or (s.potable_water_confirmed and p_input->'potable' is distinct from 'true'::jsonb)
      or p_input->'free' is distinct from 'true'::jsonb
      or p_input->>'operational_status' is distinct from s.operational_status
      or (s.kind='business' and p_input->'participation' is distinct from 'true'::jsonb)
      or (s.kind='fountain' and p_input->'fresh_photo' is distinct from 'true'::jsonb) then
      raise exception 'New field visit and explicit confirmations required' using errcode='22023';
    end if;
  end if;
  for slot in 1..cardinality(s.photo_paths) loop
    if public.admin_photo(s.id,slot) is null then
      raise exception 'Missing verified evidence' using errcode='22023';
    end if;
    if s.kind='fountain' and not exists (
      select 1 from water_admin.evidence e where e.path=s.photo_paths[slot]
        and e.image_digest is not null
        and (cutoff is null or e.reserved>cutoff)
        and e.reserved between s.measured_at-interval '24 hours' and s.measured_at+interval '24 hours'
        and not exists (select 1 from water_admin.evidence prior
          join public.submissions used on used.id=prior.submission_id
          where prior.image_digest=e.image_digest and used.status='accepted')
    ) then raise exception 'Fresh fountain photograph required' using errcode='22023'; end if;
    if s.kind='fountain' then
      update water_admin.evidence set accepted_fountain_photo=true where path=s.photo_paths[slot];
    end if;
  end loop;
  geo:=water_admin.require_note(p_input->>'geography');
  lat:=(p_input->>'latitude')::numeric;
  lng:=(p_input->>'longitude')::numeric;
  method:=nullif(btrim(p_input->>'method'),'');
  if s.reinspection_of is not null or (s.kind='fountain' and (s.measured_accuracy_m>5 or
    lat<>round(s.measured_latitude::numeric,8) or lng<>round(s.measured_longitude::numeric,8))) then
    method:=water_admin.require_note(method);
  end if;
  if method is not null then method:=water_admin.require_note(method); end if;
  if s.reinspection_of is null then
  insert into public.water_locations (
    source_inspection,latest_inspection,kind,name,address,access_instructions,operating_hours,accessibility,
    photo_paths,latitude,longitude,gps_accuracy_m,operational_status,
    nonpotable,seasonal_confirmed,potable_water_confirmed,free_without_purchase,field_verified,verified_at,verified_by,
    position_confirmed_by,position_confirmed_at,position_confirmation_method,
    geographic_review,geography_checked_by,geography_checked_at,
    admin_action,admin_actor,admin_notes,status,is_public
  ) values (
    s.id,s.id,s.kind,s.name,s.address,s.access_instructions,s.operating_hours,s.accessibility,
    s.photo_paths,lat,lng,s.gps_accuracy_m,s.operational_status,
    unsafe,seasonal,s.potable_water_confirmed,s.free_without_purchase or access_review is not null,
    s.kind='fountain',field_time,actor::text,
    case when method is not null then actor::text end,case when method is not null then field_time end,method,
    geo,actor,now(),'publish',actor,explanation,'approved',true
  ) returning id into site;
  else
    site:=w.id;
    -- Keep Phase 2's original instrument reading immutable. The new visit
    -- retains its own GPS sample, accuracy, reviewer and sealed evidence.
    if (lat,lng) is distinct from (w.latitude,w.longitude) then
      update public.water_locations set status='suspended',is_public=false,
        latitude=lat,longitude=lng,field_verified=false,position_confirmed_by=null,
        position_confirmed_at=null,position_confirmation_method=null,
        admin_actor=actor,admin_notes=explanation,admin_action='position_reset' where id=w.id;
    end if;
    update public.water_locations set status=w.status,is_public=w.is_public,
      latest_inspection=s.id,name=s.name,address=s.address,photo_paths=s.photo_paths,
      access_instructions=s.access_instructions,operating_hours=s.operating_hours,accessibility=s.accessibility,
      free_without_purchase=s.free_without_purchase or access_review is not null,
      potable_water_confirmed=s.potable_water_confirmed,
      nonpotable=unsafe,seasonal_confirmed=seasonal,
      operational_status=s.operational_status,field_verified=s.kind='fountain',
      position_confirmed_by=actor::text,position_confirmed_at=field_time,position_confirmation_method=method,
      verified_by=actor::text,verified_at=field_time,geographic_review=geo,geography_checked_by=actor,geography_checked_at=now(),
      admin_action='reinspect',admin_actor=actor,admin_notes=explanation,revision=revision+1 where id=w.id;
  end if;
  update public.submissions set status='accepted',location_id=site,reviewed_by=actor,
    reviewed_at=now(),review_notes=explanation,geographic_review=geo,public_access_review=access_review where id=s.id;
  return site;
end;
$$;

create or replace function public.admin_manage(p_id uuid,p_revision integer,p_action text,p_input jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := water_admin.require_admin();
  explanation text := water_admin.require_note(p_input->>'notes');
  w public.water_locations;
  geo text;
  visit public.submissions;
  days integer;
begin
  select * into w from public.water_locations where id=p_id for update;
  if not found or w.revision is distinct from p_revision or w.status not in ('approved','suspended') then
    raise exception 'Location has changed' using errcode='PT409';
  end if;
  if p_action='edit' then
    days:=(p_input->>'days')::integer;
    if days is null or days not between 1 and 90 then raise exception 'Invalid interval'; end if;
    -- A clerical edit cannot revive expired evidence or certify renewed flow.
    if (days>w.reinspection_interval_days and w.verified_at+w.reinspection_interval_days*interval '24 hours'<=clock_timestamp())
       or (w.operational_status<>'working' and p_input->>'operational_status'='working') then
      raise exception 'Fresh inspection required' using errcode='PT412';
    end if;
    if water_admin.identity_key(w.name) is distinct from water_admin.identity_key(p_input->>'name')
       or water_admin.identity_key(w.address) is distinct from water_admin.identity_key(p_input->>'address') then
      raise exception 'Identity changes need reinspection' using errcode='PT422';
    end if;
    update public.water_locations set
      name=water_admin.require_note(p_input->>'name'),
      address=water_admin.require_note(p_input->>'address'),
      access_instructions=water_admin.require_note(p_input->>'access_instructions'),
      operating_hours=water_admin.require_note(p_input->>'operating_hours'),
      accessibility=water_admin.require_note(p_input->>'accessibility'),
      operational_status=p_input->>'operational_status',
      seasonal_confirmed=(p_input->>'operational_status'='seasonal_unavailable'
        and p_input->'seasonal_confirmed' is not distinct from 'true'::jsonb),
      reinspection_interval_days=days,
      admin_action=p_action,admin_actor=actor,admin_notes=explanation,revision=revision+1
    where id=w.id;
  elsif p_action='suspend' and w.status='approved' then
    update public.water_locations set status='suspended',is_public=false,suspended_at=now(),
      admin_action=p_action,admin_actor=actor,admin_notes=explanation,revision=revision+1 where id=w.id;
  elsif p_action='restore' and w.status='suspended' then
    geo:=water_admin.require_note(p_input->>'geography');
    select * into visit from public.submissions where id=w.latest_inspection
      and location_id=w.id and reinspection_of=w.id and status='accepted' and kind=w.kind;
    if not found or num_nulls(w.verified_at,w.suspended_at,visit.measured_at,visit.reviewed_at,
        visit.measured_accuracy_m,visit.latitude,visit.longitude,visit.photo_paths)>0
      or least(visit.measured_at,visit.created_at,visit.reviewed_at,w.verified_at)<=w.suspended_at
      or least(visit.measured_at,w.verified_at)+w.reinspection_interval_days*interval '24 hours'<=now()
      or visit.potable_water_confirmed is distinct from w.potable_water_confirmed
      or (visit.nonpotable and not w.nonpotable)
      or (w.kind='business' and visit.potable_water_confirmed is not true)
      or (visit.free_without_purchase is not true and
          (w.kind<>'fountain' or visit.public_access_review is null))
      or (w.kind='business' and visit.business_participation_confirmed is not true)
      or visit.operational_status is distinct from w.operational_status
      or water_admin.identity_key(visit.name) is distinct from water_admin.identity_key(w.name)
      or water_admin.identity_key(visit.address) is distinct from water_admin.identity_key(w.address)
      or visit.photo_paths is distinct from w.photo_paths
      or (w.kind='fountain' and cardinality(w.photo_paths)=0) then
      raise exception 'Current post-suspension reinspection required' using errcode='PT412';
    end if;
    for slot in 1..cardinality(visit.photo_paths) loop
      if public.admin_photo(visit.id,slot) is null then
        raise exception 'Missing verified evidence' using errcode='22023';
      end if;
    end loop;
    update public.water_locations set status='approved',is_public=true,
      geographic_review=geo,geography_checked_by=actor,geography_checked_at=now(),
      admin_action=p_action,admin_actor=actor,admin_notes=explanation,revision=revision+1 where id=w.id;
  else raise exception 'Invalid management action' using errcode='22023';
  end if;
  return w.id;
end;
$$;

create or replace function public.admin_dashboard(p_filter text,p_offset integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  stats jsonb;
  items jsonb;
begin
  perform water_admin.require_admin();
  select jsonb_build_object('all',count(*),'pending',count(*) filter(where status='pending'),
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
    where w.status in ('approved','suspended');
  select coalesce(jsonb_agg(to_jsonb(r) order by created_at desc,id),'[]'::jsonb) into items from (
    select id,name,address,kind,status,operational_status,potable_water_confirmed,nonpotable,
      created_at,false as managed,null::timestamptz as due
      from public.submissions where p_filter='all' or (p_filter in ('pending','accepted','rejected') and status=p_filter)
    union all
    select w.id,w.name,w.address,w.kind,w.status,
      case when w.operational_status='seasonal_unavailable' and not w.seasonal_confirmed
        then 'unknown' else w.operational_status end,w.potable_water_confirmed,w.nonpotable,
      w.created_at,true,v.reinspection_due_at
      from public.water_locations w join water_admin.location_review v using(id)
      where w.status in ('approved','suspended') and (
        p_filter='locations' or (p_filter='published' and w.is_public and w.status='approved')
        or (p_filter='suspended' and w.status='suspended') or (p_filter='overdue' and v.needs_reinspection)
        or (p_filter='broken' and w.operational_status='broken')
        or (p_filter='seasonal' and w.operational_status='seasonal_unavailable' and w.seasonal_confirmed))
    order by created_at desc,id limit 20 offset greatest(0,p_offset)
  ) r;
  return jsonb_build_object('counts',stats,'items',items);
end;
$$;

-- Only the existing admin-only detail RPC reads private snapshots.
create or replace function public.admin_detail(p_id uuid,p_managed boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform water_admin.require_admin();
  if p_managed then
    select (to_jsonb(w)-'photo_paths') || jsonb_build_object(
      'due',v.reinspection_due_at,'overdue',v.needs_reinspection,'screen',v.geographic_screen,
      'history',coalesce((select jsonb_agg(jsonb_build_object(
        'at',l.recorded_at,'actor',l.snapshot->>'admin_actor','action',l.snapshot->>'admin_action',
        'inspection',l.snapshot->>'latest_inspection',
        'notes',coalesce(l.snapshot->>'admin_notes',l.notes),'status',l.snapshot->>'status',
        'seasonal_confirmed',l.snapshot->'seasonal_confirmed',
        'nonpotable',l.snapshot->'nonpotable','potable_water_confirmed',l.snapshot->'potable_water_confirmed',
        'operational_status',l.snapshot->>'operational_status','geography',l.snapshot->>'geographic_review',
        'method',l.snapshot->>'position_confirmation_method','latitude',l.snapshot->'latitude',
        'longitude',l.snapshot->'longitude','verified_at',l.snapshot->>'verified_at'
      ) order by l.recorded_at desc, (l.snapshot->>'revision')::integer desc)
        from public.verification_logs l where l.location_id=w.id),'[]'::jsonb)
    ) into result from public.water_locations w join water_admin.location_review v using(id)
      where w.id=p_id and w.status in ('approved','suspended');
  else
    select (to_jsonb(s)-'photo_paths') || jsonb_build_object(
      'photo_count',cardinality(s.photo_paths),
      'target', (select jsonb_build_object('name',w.name,'address',w.address,'revision',w.revision,'status',w.status)
        from public.water_locations w where w.id=s.reinspection_of),
      'screen',case when f.singleton is null then 'unconfigured'
        when s.latitude between f.south and f.north and s.longitude between f.west and f.east
          then 'inside_screen' else 'outside_screen' end
    ) into result from public.submissions s left join water_admin.fort_smith_screen f on true
      where s.id=p_id;
  end if;
  return result;
end;
$$;

notify pgrst, 'reload schema';
commit;
