begin;

-- Legacy records stay private and unassigned. Only new field visits need these fields.
alter table public.submissions
  add column submitted_by uuid references auth.users(id) on delete restrict,
  add column measured_latitude double precision,
  add column measured_longitude double precision,
  add column measured_accuracy_m double precision,
  add column measured_at timestamptz,
  add column operational_status text,
  add column potable_water_confirmed boolean,
  add column business_participation_confirmed boolean,
  add column inspection_notes text,
  add constraint field_visit_valid check (submitted_by is null or (
    measured_latitude between -90 and 90 and measured_longitude between -180 and 180
    and measured_accuracy_m > 0 and measured_accuracy_m < 1000000
    and isfinite(measured_at) and measured_at <= now() + interval '5 minutes'
    and gps_accuracy_m = round(measured_accuracy_m::numeric,3)
    and operational_status in ('working','broken','seasonal_unavailable','unknown')
    and name ~ '[^[:space:]]' and length(name) <= 150
    and address ~ '[^[:space:]]' and length(address) <= 300
    and access_instructions ~ '[^[:space:]]' and length(access_instructions) <= 1500
    and length(operating_hours) between 1 and 500 and operating_hours ~ '[^[:space:]]'
    and length(accessibility) between 1 and 1000 and accessibility ~ '[^[:space:]]'
    and length(coalesce(inspection_notes,'')) <= 3000
    and business_participation_confirmed = (kind = 'business')
    and cardinality(photo_paths) between (case when kind='fountain' then 1 else 0 end) and 3
    and num_nulls(latitude,longitude,measured_latitude,measured_longitude,measured_accuracy_m,
      measured_at,gps_accuracy_m,operational_status,address,access_instructions,operating_hours,
      accessibility,business_participation_confirmed,free_without_purchase,potable_water_confirmed) = 0
  ));

alter table public.submissions alter column submitted_by set default auth.uid();
create index submissions_author_time on public.submissions(submitted_by, created_at desc);
-- Resolve roles through the Phase 3A RLS policy on every statement, including session checks.
create policy own_inspections on public.submissions for select to authenticated
using (submitted_by = (select auth.uid()) and exists (
  select 1 from public.portal_roles where user_id = (select auth.uid()) and role in ('volunteer','admin')
));
create policy submit_inspections on public.submissions for insert to authenticated
with check (submitted_by = (select auth.uid()) and status='pending' and location_id is null
  and exists (select 1 from public.portal_roles where user_id = (select auth.uid()) and role in ('volunteer','admin')));
revoke all on public.submissions from public,anon,authenticated;
grant insert (id,kind,name,address,latitude,longitude,measured_latitude,measured_longitude,
  measured_at,measured_accuracy_m,gps_accuracy_m,photo_paths,access_instructions,operating_hours,
  accessibility,operational_status,potable_water_confirmed,free_without_purchase,
  business_participation_confirmed,inspection_notes) on public.submissions to authenticated;
grant select (id,kind,name,address,latitude,longitude,measured_latitude,measured_longitude,
  measured_at,measured_accuracy_m,gps_accuracy_m,access_instructions,operating_hours,accessibility,
  operational_status,potable_water_confirmed,free_without_purchase,business_participation_confirmed,
  inspection_notes,created_at,status) on public.submissions to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('field-evidence','field-evidence',false,5242880,array['image/jpeg']);

-- A volunteer's JWT never authorizes a Storage operation, including through
-- unrelated permissive policies. Only the trusted server writes the new bucket.
create policy evidence_guard on storage.objects as restrictive for all to public
  using (bucket_id <> 'field-evidence') with check (bucket_id <> 'field-evidence');

-- One small project-wide write lock. Each quota check takes a new snapshot
-- after the UPDATE. No lock is held over HTTP, image processing or Storage I/O.
create table water_admin.evidence_budget (
  singleton boolean primary key default true check(singleton),
  revision bigint not null default 0,
  minute_attempts integer not null default 6 check(minute_attempts > 0),
  daily_attempts integer not null default 40 check(daily_attempts > 0),
  daily_files integer not null default 15 check(daily_files > 0),
  daily_bytes bigint not null default 20971520 check(daily_bytes > 0),
  owner_bytes bigint not null default 83886080 check(owner_bytes > 0),
  project_bytes bigint not null default 734003200 check(project_bytes > 0)
);
insert into water_admin.evidence_budget default values;
create table water_admin.evidence (
  id uuid primary key default gen_random_uuid(),
  actor uuid not null,
  session_id uuid not null,
  path text generated always as (actor::text || '/' || id::text || '.jpg') stored unique,
  started timestamptz not null default clock_timestamp(),
  reserved timestamptz,
  bytes integer check(bytes between 1 and 5242880),
  phase text not null default 'attempt'
    check(phase in ('attempt','reserved','ready','linked','deleting','deleted')),
  submission_id uuid,
  check ((phase='attempt') = (reserved is null)),
  check ((phase='attempt') = (bytes is null))
);
create index evidence_actor_time on water_admin.evidence(actor,started);
create index evidence_reserved on water_admin.evidence(reserved);
alter table water_admin.evidence enable row level security;
alter table water_admin.evidence_budget enable row level security;
revoke all on water_admin.evidence,water_admin.evidence_budget from public,anon,authenticated;

-- Only this inexpensive attempt counter is callable with a volunteer JWT.
-- An attempt cannot be used to write Storage or attach a photo.
create function public.begin_field_photo() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  limits water_admin.evidence_budget;
  at_time timestamptz;
  ticket uuid;
begin
  if not water_admin.active_portal_session() or not exists (
    select 1 from public.portal_roles where user_id=actor_id and revoked_at is null
      and role in ('volunteer','admin')
  ) then raise exception 'Inactive account' using errcode='42501'; end if;
  update water_admin.evidence_budget set revision=revision+1 returning * into strict limits;
  at_time := clock_timestamp();
  if (select count(*) >= limits.daily_attempts or
        count(*) filter(where started > at_time - interval '60 seconds') >= limits.minute_attempts
      from water_admin.evidence where actor=actor_id and started > at_time - interval '24 hours')
  then raise exception 'Attempt limit' using errcode='PT429'; end if;
  insert into water_admin.evidence(actor,session_id)
    values (actor_id,(auth.jwt()->>'session_id')::uuid) returning id into ticket;
  return ticket;
end;
$$;
revoke all on function public.begin_field_photo() from public,anon,authenticated;
grant execute on function public.begin_field_photo() to authenticated;

-- Service requests do not carry the volunteer JWT. Revalidate the original
-- identity, session and role before reserving space and again before sealing.
create function water_admin.ticket_active(p_actor uuid,p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
      join public.portal_roles r on r.user_id=u.id
    where s.id=p_session and u.id=p_actor and (s.not_after is null or s.not_after>now())
      and u.email_confirmed_at is not null and u.is_anonymous is false
      and (u.banned_until is null or u.banned_until<=now())
      and r.revoked_at is null and r.role in ('volunteer','admin')
  )
$$;
revoke all on function water_admin.ticket_active(uuid,uuid) from public,anon,authenticated;

create function public.reserve_field_photo(p_id uuid,p_actor uuid,p_bytes integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  item water_admin.evidence;
  limits water_admin.evidence_budget;
  since_time timestamptz;
begin
  if p_bytes is null or p_bytes not between 1 and 5242880 then raise exception 'Invalid size'; end if;
  update water_admin.evidence_budget set revision=revision+1 returning * into strict limits;
  select * into item from water_admin.evidence where id=p_id and actor=p_actor
    and phase='attempt' and started > clock_timestamp()-interval '5 minutes' for update;
  if not found or not water_admin.ticket_active(item.actor,item.session_id)
    then raise exception 'Invalid attempt' using errcode='42501'; end if;
  since_time := clock_timestamp()-interval '24 hours';
  if (select
        count(*) filter(where actor=p_actor and reserved>since_time) >= limits.daily_files
        or coalesce(sum(bytes) filter(where actor=p_actor and reserved>since_time),0)+p_bytes > limits.daily_bytes
        or coalesce(sum(bytes) filter(where actor=p_actor and phase<>'deleted'),0)+p_bytes > limits.owner_bytes
        or coalesce(sum(bytes) filter(where phase<>'deleted'),0)+p_bytes > limits.project_bytes
      from water_admin.evidence where bytes is not null)
    then raise exception 'Evidence quota reached' using errcode='PT429'; end if;
  update water_admin.evidence set phase='reserved',reserved=clock_timestamp(),bytes=p_bytes where id=p_id;
  return item.path;
end;
$$;

-- The service attests that Sharp produced these bytes and Storage accepted them.
-- The size check corroborates the receipt. A MIME declaration is never proof.
create function public.seal_field_photo(p_id uuid,p_actor uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare item water_admin.evidence;
begin
  select * into item from water_admin.evidence where id=p_id and actor=p_actor
    and phase='reserved' and reserved > clock_timestamp()-interval '10 minutes' for update;
  if not found or not water_admin.ticket_active(item.actor,item.session_id)
    then raise exception 'Inactive reservation' using errcode='42501'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id='field-evidence'
    and o.name=item.path and (o.metadata->>'size')::bigint=item.bytes)
    then raise exception 'Missing or incomplete object'; end if;
  update water_admin.evidence set phase='ready' where id=p_id;
  return true;
end;
$$;
revoke all on function public.reserve_field_photo(uuid,uuid,integer),public.seal_field_photo(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.reserve_field_photo(uuid,uuid,integer),public.seal_field_photo(uuid,uuid)
  to service_role;

-- Mark references in the same transaction as their parent. A failed INSERT rolls
-- back the marks. Cleanup and attachment contend for exactly the same row.
create function water_admin.check_evidence() returns trigger
language plpgsql security definer set search_path = '' as $$
declare affected integer;
begin
  if new.submitted_by is distinct from auth.uid() or new.submitted_by is null then
    raise exception 'Missing submission owner' using errcode='42501';
  end if;
  if cardinality(new.photo_paths)>3 then raise exception 'Too many photos' using errcode='23514'; end if;
  update water_admin.evidence e set phase='linked',submission_id=new.id
    where e.actor=new.submitted_by and e.path=any(new.photo_paths)
    and (e.phase='ready' or (e.phase='linked' and e.submission_id=new.id))
    and exists (select 1 from storage.objects o where o.bucket_id='field-evidence'
      and o.name=e.path and (o.metadata->>'size')::bigint=e.bytes);
  get diagnostics affected = row_count;
  if affected <> cardinality(new.photo_paths) then
    raise exception 'Invalid inspection evidence' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function water_admin.check_evidence() from public,anon,authenticated;
create trigger validate_inspection_photos before insert on public.submissions
for each row execute function water_admin.check_evidence();

-- Protect later trusted references as well, without affecting non-bucket paths.
create function water_admin.protect_evidence() returns trigger
language plpgsql security definer set search_path = '' as $$
declare item water_admin.evidence;
begin
  for item in select * from water_admin.evidence where path=any(new.photo_paths) order by id for update loop
    if item.phase not in ('ready','linked') then raise exception 'Evidence unavailable'; end if;
    update water_admin.evidence set phase='linked' where id=item.id;
  end loop;
  return new;
end;
$$;
revoke all on function water_admin.protect_evidence() from public,anon,authenticated;
create trigger protect_site_photos before insert or update of photo_paths on public.water_locations
  for each row execute function water_admin.protect_evidence();
create trigger protect_report_photos before insert or update of photo_paths on public.status_reports
  for each row execute function water_admin.protect_evidence();
create trigger protect_inspection_photos before update of photo_paths on public.submissions
  for each row execute function water_admin.protect_evidence();

-- Only known server reservations can become cleanup targets. Ignore legacy
-- or unknown objects and all linked records, even if later removed from a form.
create function public.field_photo_cleanup(p_claim boolean default false)
returns table(photo_id uuid,object_path text,stored_bytes integer)
language plpgsql security definer set search_path = '' as $$
declare item water_admin.evidence;
begin
  if p_claim then
    delete from water_admin.evidence where phase='attempt' and started < now()-interval '48 hours';
  end if;
  for item in
    select e.* from water_admin.evidence e
    where e.phase in ('reserved','ready','deleting') and e.reserved < now()-interval '48 hours'
      and not exists(select 1 from public.submissions s where e.path=any(s.photo_paths))
      and not exists(select 1 from public.water_locations w where e.path=any(w.photo_paths))
      and not exists(select 1 from public.status_reports r where e.path=any(r.photo_paths))
      and not exists(select 1 from public.verification_logs l where (l.snapshot->'photo_paths') ? e.path)
    order by e.reserved limit 50 for update of e skip locked
  loop
    if p_claim then update water_admin.evidence set phase='deleting' where id=item.id; end if;
    photo_id:=item.id; object_path:=item.path; stored_bytes:=item.bytes;
    return next;
  end loop;
end;
$$;

-- The Storage API performs the removal, never DELETE on storage.objects.
create function public.finish_field_cleanup(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update water_admin.evidence e set phase='deleted' where e.id=p_id and e.phase='deleting'
    and not exists(select 1 from storage.objects o where o.bucket_id='field-evidence' and o.name=e.path);
  return found;
end;
$$;
revoke all on function public.field_photo_cleanup(boolean),public.finish_field_cleanup(uuid)
  from public,anon,authenticated;
grant execute on function public.field_photo_cleanup(boolean),public.finish_field_cleanup(uuid)
  to service_role;

notify pgrst, 'reload schema';
commit;
