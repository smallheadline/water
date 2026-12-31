begin;

-- Preserve earlier inspections. NULL means the older form recorded no basis.
-- Feedback is separate from private reviewer notes and only visible through
-- the existing own-inspections policy or the administrator's detail RPC.
alter table public.submissions
  add column seasonal_basis text,
  add column volunteer_feedback text,
  add constraint seasonal_observation check (seasonal_basis is null or (
    operational_status is not distinct from 'seasonal_unavailable'
    and (seasonal_basis='confirmed' or (seasonal_basis='suspected' and kind='fountain'))
    and coalesce(inspection_notes,'') ~ '[^[:space:]]'
  )),
  add constraint rejection_feedback check (volunteer_feedback is null or (
    status='rejected' and reviewed_by is not null and reviewed_at is not null
    and volunteer_feedback ~ '[^[:space:]]' and length(volunteer_feedback)<=1500
  ));
grant insert(seasonal_basis), select(seasonal_basis,volunteer_feedback,reinspection_of)
  on public.submissions to authenticated;

-- Keep the Phase 8B award/duplicate wrapper and all 00800 checks in the
-- same transaction. Neither private entry point can be called by clients.
alter function water_admin.admin_review(uuid,text,jsonb) rename to review_inspection_00800;
revoke all on function water_admin.review_inspection_00800(uuid,text,jsonb) from public,anon,authenticated;

create function water_admin.admin_review(p_id uuid,p_action text,p_input jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  result uuid;
  feedback text;
  evidence text;
begin
  perform water_admin.require_admin();
  if p_action='reject' then
    if jsonb_typeof(p_input->'feedback') is distinct from 'string' then
      raise exception 'Correction instructions required' using errcode='22023';
    end if;
    feedback:=water_admin.require_note(p_input->>'feedback');
    if length(feedback)>1500 then raise exception 'Feedback too long' using errcode='22023'; end if;
  elsif p_input->'seasonal_confirmed'='true'::jsonb then
    -- A seasonal guess, including a volunteer's choice, is never proof.
    if jsonb_typeof(p_input->'seasonal_evidence') is distinct from 'string' then
      raise exception 'Seasonal closure evidence required' using errcode='22023';
    end if;
    evidence:=water_admin.require_note(p_input->>'seasonal_evidence');
    p_input:=jsonb_set(p_input,'{notes}',to_jsonb(water_admin.require_note(p_input->>'notes')
      || E'\nSeasonal closure evidence: ' || evidence));
  end if;
  result:=water_admin.review_inspection_00800(p_id,p_action,p_input);
  if feedback is not null then
    update public.submissions set volunteer_feedback=feedback where id=p_id and status='rejected';
  end if;
  return result;
end;
$$;
revoke all on function water_admin.admin_review(uuid,text,jsonb) from public,anon,authenticated;

-- The location editor cannot bypass the requirement for a confirmation source.
alter function public.admin_manage(uuid,integer,text,jsonb) set schema water_admin;
revoke all on function water_admin.admin_manage(uuid,integer,text,jsonb) from public,anon,authenticated;
create function public.admin_manage(p_id uuid,p_revision integer,p_action text,p_input jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare evidence text;
begin
  perform water_admin.require_admin();
  if p_action='edit' and p_input->>'operational_status'='seasonal_unavailable'
     and p_input->'seasonal_confirmed'='true'::jsonb
     and not exists(select from public.water_locations where id=p_id and revision=p_revision and seasonal_confirmed) then
    if jsonb_typeof(p_input->'seasonal_evidence') is distinct from 'string' then
      raise exception 'Seasonal closure evidence required' using errcode='22023';
    end if;
    evidence:=water_admin.require_note(p_input->>'seasonal_evidence');
    p_input:=jsonb_set(p_input,'{notes}',to_jsonb(water_admin.require_note(p_input->>'notes')
      || E'\nSeasonal closure evidence: ' || evidence));
  end if;
  return water_admin.admin_manage(p_id,p_revision,p_action,p_input);
end;
$$;
revoke all on function public.admin_manage(uuid,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_manage(uuid,integer,text,jsonb) to authenticated;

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
    where w.status in ('approved','suspended');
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
      'target', (select jsonb_build_object('name',w.name,'address',w.address,'revision',w.revision,'status',w.status,
        'nonpotable',w.nonpotable,'days',w.reinspection_interval_days,
        'cutoff',greatest(w.verified_at,w.suspended_at,w.created_at))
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
