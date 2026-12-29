begin;

-- No new direct table or Storage grants. All portal operations go through
-- fixed-search-path functions that check the current JWT session and role.
alter table public.submissions
  add column reinspection_of uuid references public.water_locations(id),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid,
  add column review_notes text,
  add column geographic_review text;
grant insert(reinspection_of) on public.submissions to authenticated;

-- Keep the original server-only sealing checks. Fingerprint the normalized
-- JPEG on the server so a new filename cannot disguise identical evidence.
alter table water_admin.evidence add column image_digest text,
  add column accepted_fountain_photo boolean not null default false;
create index evidence_digest_idx on water_admin.evidence(image_digest);
-- Two different reviewers cannot concurrently accept the same normalized image.
create unique index accepted_fountain_digest on water_admin.evidence(image_digest)
  where accepted_fountain_photo;
create function public.seal_inspection_photo(p_id uuid,p_actor uuid,p_digest text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then raise exception 'Invalid digest'; end if;
  if public.seal_field_photo(p_id,p_actor) is not true then raise exception 'Sealing failed'; end if;
  update water_admin.evidence set image_digest=p_digest where id=p_id and actor=p_actor and phase='ready';
  if not found then raise exception 'Missing evidence'; end if;
  return true;
end;
$$;
revoke all on function public.seal_inspection_photo(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.seal_inspection_photo(uuid,uuid,text) to service_role;

alter table public.water_locations
  add constraint inspection_interval_limit check (reinspection_interval_days between 1 and 90),
  add constraint complete_fountain_photos check (
    status <> 'approved' or kind <> 'fountain' or (
      photo_paths is not null and cardinality(photo_paths) between 1 and 3
      and array_ndims(photo_paths)=1 and array_lower(photo_paths,1)=1
      and array_position(photo_paths,null) is null
      and array_to_string(photo_paths,',') !~ '(^|,)[[:space:]]*(,|$)'
    )
  ) not valid,
  add column latest_inspection uuid unique references public.submissions(id),
  add column suspended_at timestamptz,
  add column source_inspection uuid unique references public.submissions(id),
  add column geographic_review text,
  add column geography_checked_by uuid,
  add column geography_checked_at timestamptz,
  add column admin_action text,
  add column admin_actor uuid,
  add column admin_notes text,
  add column revision integer not null default 1,
  add constraint documented_public_geography check (
    status <> 'approved' or not is_public or (
      geographic_review is not null and geographic_review ~ '[^[:space:]]'
      and geography_checked_by is not null and geography_checked_at is not null
    )
  ) not valid;
-- NOT VALID preserves pre-existing rows. New publications and subsequent
-- updates to public rows must satisfy the constraint.
-- No earlier suspension timestamps exist. Require a visit after migration.
update public.water_locations set suspended_at=now() where status='suspended';

create function water_admin.require_admin() returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not water_admin.active_portal_session() or not exists (
    select 1 from public.portal_roles where user_id=actor and role='admin' and revoked_at is null
  ) then raise exception 'Administrator required' using errcode='42501'; end if;
  return actor;
end;
$$;

create function water_admin.require_note(value text) returns text
language plpgsql immutable set search_path='' as $$
begin
  if value is null or value !~ '[^[:space:]]' or length(value)>3000 then
    raise exception 'A documented explanation is required' using errcode='22023';
  end if;
  return btrim(value);
end;
$$;

-- Only return a canonical path from the sealed ledger to an active admin.
-- The web route fetches the bytes server-side, without issuing signed URLs.
create function public.admin_photo(p_id uuid,p_slot integer) returns text
language plpgsql security definer set search_path='' as $$
declare result text;
begin
  perform water_admin.require_admin();
  if p_slot between 1 and 3 then
    select e.path into result from public.submissions s
    join water_admin.evidence e on e.submission_id=s.id and e.actor=s.submitted_by
    join storage.objects o on o.bucket_id='field-evidence' and o.name=e.path
    where s.id=p_id and e.phase='linked' and e.path=s.photo_paths[p_slot]
      and (o.metadata->>'size')::bigint=e.bytes;
  end if;
  return result;
end;
$$;

create function public.admin_review(p_id uuid,p_action text,p_input jsonb) returns uuid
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
    or s.potable_water_confirmed is not true or s.free_without_purchase is not true
    or (s.kind='business' and s.business_participation_confirmed is not true)
    or (s.kind='fountain' and cardinality(s.photo_paths)=0)
    or p_input->'confirmed' is distinct from 'true'::jsonb then
    raise exception 'Incomplete inspection confirmations' using errcode='22023';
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
    cutoff:=greatest(w.verified_at,w.suspended_at,w.created_at);
    if s.created_at<=cutoff or field_time<=cutoff or s.operational_status='unknown'
      or s.measured_at <= now()-w.reinspection_interval_days*interval '24 hours'
      or p_input->'potable' is distinct from 'true'::jsonb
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
    potable_water_confirmed,free_without_purchase,field_verified,verified_at,verified_by,
    position_confirmed_by,position_confirmed_at,position_confirmation_method,
    geographic_review,geography_checked_by,geography_checked_at,
    admin_action,admin_actor,admin_notes,status,is_public
  ) values (
    s.id,s.id,s.kind,s.name,s.address,s.access_instructions,s.operating_hours,s.accessibility,
    s.photo_paths,lat,lng,s.gps_accuracy_m,s.operational_status,
    s.potable_water_confirmed,s.free_without_purchase,s.kind='fountain',field_time,actor::text,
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
      free_without_purchase=s.free_without_purchase,potable_water_confirmed=s.potable_water_confirmed,
      operational_status=s.operational_status,field_verified=s.kind='fountain',
      position_confirmed_by=actor::text,position_confirmed_at=field_time,position_confirmation_method=method,
      verified_by=actor::text,verified_at=field_time,geographic_review=geo,geography_checked_by=actor,geography_checked_at=now(),
      admin_action='reinspect',admin_actor=actor,admin_notes=explanation,revision=revision+1 where id=w.id;
  end if;
  update public.submissions set status='accepted',location_id=site,reviewed_by=actor,
    reviewed_at=now(),review_notes=explanation,geographic_review=geo where id=s.id;
  return site;
end;
$$;

-- Only capitalization and equivalent whitespace are clerical identity edits.
create function water_admin.identity_key(value text) returns text
language sql immutable set search_path='' as $$
  select lower(btrim(regexp_replace(value,'[[:space:]]+',' ','g')))
$$;
revoke all on function water_admin.identity_key(text) from public,anon,authenticated;

create function public.admin_manage(p_id uuid,p_revision integer,p_action text,p_input jsonb)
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
      or visit.potable_water_confirmed is not true or visit.free_without_purchase is not true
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

create function public.admin_dashboard(p_filter text,p_offset integer) returns jsonb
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
    'seasonal',count(*) filter(where w.operational_status='seasonal_unavailable'))
  into stats from public.water_locations w join water_admin.location_review v using(id)
    where w.status in ('approved','suspended');
  select coalesce(jsonb_agg(to_jsonb(r) order by created_at desc,id),'[]'::jsonb) into items from (
    select id,name,address,kind,status,operational_status,created_at,false as managed,null::timestamptz as due
      from public.submissions where p_filter='all' or (p_filter in ('pending','accepted','rejected') and status=p_filter)
    union all
    select w.id,w.name,w.address,w.kind,w.status,w.operational_status,w.created_at,true,v.reinspection_due_at
      from public.water_locations w join water_admin.location_review v using(id)
      where w.status in ('approved','suspended') and (
        p_filter='locations' or (p_filter='published' and w.is_public and w.status='approved')
        or (p_filter='suspended' and w.status='suspended') or (p_filter='overdue' and v.needs_reinspection)
        or (p_filter='broken' and w.operational_status='broken')
        or (p_filter='seasonal' and w.operational_status='seasonal_unavailable'))
    order by created_at desc,id limit 20 offset greatest(0,p_offset)
  ) r;
  return jsonb_build_object('counts',stats,'items',items);
end;
$$;

create function public.admin_detail(p_id uuid,p_managed boolean) returns jsonb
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

revoke all on function water_admin.require_admin(),water_admin.require_note(text) from public,anon,authenticated;
revoke all on function public.admin_photo(uuid,integer),public.admin_dashboard(text,integer),
  public.admin_detail(uuid,boolean),public.admin_review(uuid,text,jsonb),
  public.admin_manage(uuid,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_photo(uuid,integer),public.admin_dashboard(text,integer),
  public.admin_detail(uuid,boolean),public.admin_review(uuid,text,jsonb),
  public.admin_manage(uuid,integer,text,jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
