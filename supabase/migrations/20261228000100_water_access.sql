begin;

create table public.water_locations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('fountain','business')),
  name text not null check (btrim(name) <> ''),
  address text not null,
  access_instructions text not null,
  operating_hours text,
  accessibility text,
  photo_paths text[] not null default '{}',
  latitude numeric(10,8) not null check (latitude between -90 and 90),
  longitude numeric(11,8) not null check (longitude between -180 and 180),
  gps_accuracy_m numeric(9,3) not null check (gps_accuracy_m > 0 and gps_accuracy_m < 'Infinity'),
  position_confirmed_by text,
  position_confirmed_at timestamptz,
  position_confirmation_method text,
  constraint complete_position_review check (
    num_nonnulls(position_confirmed_by,position_confirmed_at,position_confirmation_method) = 0
    or (num_nonnulls(position_confirmed_by,position_confirmed_at,position_confirmation_method) = 3
      and position_confirmed_by ~ '[^[:space:]]' and isfinite(position_confirmed_at)
      and position_confirmation_method ~ '[^[:space:]]')
  ),
  operational_status text not null default 'unknown'
    check (operational_status in ('working','broken','seasonal_unavailable','unknown')),
  potable_water_confirmed boolean not null default false,
  field_verified boolean not null default false,
  free_without_purchase boolean not null default false,
  verified_at timestamptz,
  reinspection_interval_days integer not null default 90 check (reinspection_interval_days > 0),
  verified_by text,
  status text not null default 'pending' check (status in ('pending','approved','suspended','rejected')),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  constraint verified_before_approval check (status <> 'approved' or (
    verified_at is not null and isfinite(verified_at) and verified_at <= now() and
    verified_by is not null and verified_by ~ '[^[:space:]]' and
    access_instructions ~ '[^[:space:]]' and
    free_without_purchase and potable_water_confirmed and
    (kind = 'business' or (
      field_verified and
      coalesce(array_to_string(photo_paths,''),'') ~ '[^[:space:]]' and
      (gps_accuracy_m <= 5 or
        (position_confirmed_at is not null and position_confirmed_at <= verified_at))
    ))
  ))
);

-- Manual position corrections must never improve the reported instrument reading.
create function public.guard_water_position() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.gps_accuracy_m is distinct from old.gps_accuracy_m then
    raise exception 'Preserve the original measured GPS accuracy';
  end if;
  if new.kind = 'fountain' and
     (new.latitude,new.longitude) is distinct from (old.latitude,old.longitude) and
     (new.field_verified or new.position_confirmed_at is not null) then
    raise exception 'Clear field verification and manual review before moving a fountain, then reverify';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_water_position() from public, anon, authenticated;
create trigger guard_water_position before update on public.water_locations
for each row execute function public.guard_water_position();

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('fountain','business')),
  name text not null,
  address text,
  latitude numeric(10,8) check (latitude between -90 and 90),
  longitude numeric(11,8) check (longitude between -180 and 180),
  gps_accuracy_m numeric(9,3) check (gps_accuracy_m > 0 and gps_accuracy_m < 'Infinity'),
  check ((latitude is null) = (longitude is null)),
  photo_paths text[] not null default '{}',
  access_instructions text,
  operating_hours text,
  accessibility text,
  free_without_purchase boolean,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  location_id uuid references public.water_locations,
  created_at timestamptz not null default now()
);

create table public.verification_logs (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.water_locations,
  recorded_at timestamptz not null default now(),
  snapshot jsonb not null,
  notes text
);

create table public.status_reports (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.water_locations,
  description text not null check (btrim(description) <> ''),
  photo_paths text[] not null default '{}',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- Optional administrative screening envelope, never a municipal boundary.
-- No configured row means all coordinates need review.
create schema water_admin;
revoke all on schema water_admin from public, anon, authenticated;
create table water_admin.fort_smith_screen (
  singleton boolean primary key default true check (singleton),
  south numeric not null, north numeric not null,
  west numeric not null, east numeric not null,
  source text not null check (source ~ '[^[:space:]]'),
  check (-90 <= south and south < north and north <= 90),
  check (-180 <= west and west < east and east <= 180)
);
alter table water_admin.fort_smith_screen enable row level security;

create view water_admin.location_review with (security_invoker = true) as
select w.id, w.name, w.operational_status, w.verified_at,
  w.verified_at + w.reinspection_interval_days * interval '24 hours' as reinspection_due_at,
  coalesce(w.verified_at + w.reinspection_interval_days * interval '24 hours' <= now(),true)
    as needs_reinspection,
  case when s.singleton is null then 'unconfigured'
    when w.latitude between s.south and s.north and w.longitude between s.west and s.east
      then 'inside_screen' else 'outside_screen' end as geographic_screen,
  not coalesce(w.latitude between s.south and s.north and
               w.longitude between s.west and s.east,false) as needs_geographic_review
from public.water_locations w left join water_admin.fort_smith_screen s on true;
revoke all on water_admin.fort_smith_screen, water_admin.location_review from public, anon, authenticated;

-- Record the reviewed site details, verifier, evidence paths and publication changes.
create function public.record_water_review() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.verification_logs(location_id,snapshot) values (new.id,to_jsonb(new));
  return new;
end;
$$;
revoke all on function public.record_water_review() from public, anon, authenticated;
create trigger water_review_history after insert or update on public.water_locations
for each row execute function public.record_water_review();

alter table public.water_locations enable row level security;
alter table public.submissions enable row level security;
alter table public.verification_logs enable row level security;
alter table public.status_reports enable row level security;

revoke all on table public.water_locations, public.submissions,
  public.verification_logs, public.status_reports from public, anon, authenticated;

grant usage on schema public to anon;
grant select (id,kind,name,address,access_instructions,operating_hours,accessibility,
  latitude,longitude,gps_accuracy_m,field_verified,free_without_purchase,verified_at,
  operational_status,potable_water_confirmed,reinspection_interval_days)
  on public.water_locations to anon;
create policy approved_public_sites on public.water_locations for select to anon
  using (status = 'approved' and is_public and verified_at <= now() and
    free_without_purchase and potable_water_confirmed and
    (kind = 'business' or (kind = 'fountain' and field_verified)));

-- No client policies on private tables or for mutations.
notify pgrst, 'reload schema';
commit;
