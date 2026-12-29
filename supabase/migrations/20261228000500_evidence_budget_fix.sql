-- Keep the serialization write scoped to the singleton for hosted safe updates.
create or replace function public.begin_field_photo() returns uuid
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
  update water_admin.evidence_budget set revision=revision+1
    where singleton = true returning * into strict limits;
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

create or replace function public.reserve_field_photo(p_id uuid,p_actor uuid,p_bytes integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  item water_admin.evidence;
  limits water_admin.evidence_budget;
  since_time timestamptz;
begin
  if p_bytes is null or p_bytes not between 1 and 5242880 then raise exception 'Invalid size'; end if;
  update water_admin.evidence_budget set revision=revision+1
    where singleton = true returning * into strict limits;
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
