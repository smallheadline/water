begin;

create table public.portal_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('volunteer','admin')),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
alter table public.portal_roles enable row level security;
revoke all on public.portal_roles from public, anon, authenticated;
grant usage on schema public to authenticated;
grant select (user_id, role) on public.portal_roles to authenticated;

-- Narrow existence check, no caller-supplied identifiers or access to auth tables.
-- The Phase 2 private schema stays outside the Data API.
create function water_admin.active_portal_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id = s.user_id
    where s.user_id = auth.uid()
      and s.id = (auth.jwt()->>'session_id')::uuid
      and (s.not_after is null or s.not_after > now())
      and u.email_confirmed_at is not null
      and u.is_anonymous is false
      and (u.banned_until is null or u.banned_until <= now())
  )
$$;
revoke all on function water_admin.active_portal_session() from public, anon, authenticated;
grant execute on function water_admin.active_portal_session() to authenticated;

create policy read_own_active_role on public.portal_roles
for select to authenticated using (
  user_id = (select auth.uid()) and revoked_at is null
  and (select water_admin.active_portal_session())
);
-- No INSERT, UPDATE or DELETE grants or policies, including for portal admins.
notify pgrst, 'reload schema';
commit;
