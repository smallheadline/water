begin;
-- All pre-existing roles keep their capabilities. A new trained volunteer starts provisional.
alter table public.portal_roles add column provisional boolean not null default false,
  add column submission_revision bigint not null default 0;
alter table public.submissions add column first_review boolean not null default false;
create unique index one_first_review on public.submissions(submitted_by)
 where first_review and status='pending';
insert into water_admin.engagement_gates(scope) values ('signup');
create table water_admin.signup_requests(
 ticket uuid primary key, proof_id uuid unique, address bytea not null, purpose text not null,
 issued timestamptz not null default clock_timestamp(), handle text, member uuid unique,
 accepted_terms text, joined timestamptz
);
create index signup_age on water_admin.signup_requests(issued);
alter table water_admin.signup_requests enable row level security;
revoke all on water_admin.signup_requests from public,anon,authenticated,service_role;

create table water_admin.denied_signup(address bytea not null,subject uuid not null,primary key(address,subject));
alter table water_admin.denied_signup enable row level security;
revoke all on water_admin.denied_signup from public,anon,authenticated,service_role;

insert into water_admin.denied_signup(address,subject)
 select sha256(convert_to(lower(u.email),'UTF8')),r.user_id from public.portal_roles r join auth.users u on u.id=r.user_id
 where r.revoked_at is not null and u.email is not null;

-- Keep replay/cooldown keys for the signed form lifetime. Pending Auth users
-- retain the minimum binding needed to complete orientation after confirmation.
alter table water_admin.training add column original_address bytea;
create function water_admin.prune_registration() returns void language plpgsql security invoker set search_path='' as $$
begin
 perform water_admin.lock_engagement('signup');
 delete from water_admin.signup_requests g where issued<=clock_timestamp()-interval '1 hour'
   and (member is null or joined is not null or not exists(
     select from auth.users u where u.id=g.member and u.deleted_at is null
       and sha256(convert_to(lower(u.email),'UTF8'))=g.address)
     or exists(select from public.portal_roles where user_id=g.member));
 update water_admin.signup_requests set proof_id=null,handle=null,accepted_terms=null
   where member is null and proof_id is not null and issued<=clock_timestamp()-interval '120 seconds';
end $$;
revoke all on function water_admin.prune_registration() from public,anon,authenticated,service_role;

-- The server submits a signed form exactly once. Never use an IP or device identifier.
create function public.registration_attempt(intake_token text, ticket_id uuid, grant_id uuid, email_address text,
 purpose_name text, username text, agreed boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare addr text:=lower(btrim(email_address)); digest bytea;
begin
 if length(intake_token) is distinct from 64 or not exists(select from water_admin.intake_config
   where token_digest=sha256(convert_to(intake_token,'UTF8'))) then raise exception 'Forbidden' using errcode='42501'; end if;
 if addr is null or length(addr)>254 or addr !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
   or purpose_name is null or purpose_name not in ('signup','resend','verify') or ticket_id is null
   or (purpose_name='signup' and (agreed is not true or grant_id is null or username is null or
    username collate "C" !~ '^[A-Za-z][A-Za-z0-9_]{2,19}$')) then return false; end if;
 digest:=sha256(convert_to(addr,'UTF8'));
 perform water_admin.prune_registration();
 if exists(select from water_admin.signup_requests where ticket=ticket_id) or
    (select count(*) from water_admin.signup_requests where issued>now()-interval '1 hour'
      and (purpose='verify')=(purpose_name='verify')) >= (case when purpose_name='verify' then 300 else 60 end)
    or (select count(*) from water_admin.signup_requests where address=digest and issued>now()-interval '1 hour'
      and (purpose='verify')=(purpose_name='verify')) >= (case when purpose_name='verify' then 10 else 4 end)
    or (purpose_name<>'verify' and exists(select from water_admin.signup_requests where address=digest
      and purpose<>'verify' and issued>now()-interval '1 minute')) then return false; end if;
 insert into water_admin.signup_requests(ticket,proof_id,address,purpose,handle,accepted_terms)
 values(ticket_id,case when purpose_name='signup' then grant_id end,digest,purpose_name,case when purpose_name='signup' then username end,
   case when purpose_name='signup' then 'v1' end);
 return true;
end $$;
revoke all on function public.registration_attempt(text,uuid,uuid,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.registration_attempt(text,uuid,uuid,text,text,text,boolean) to anon;

-- Install as Supabase Before User Created hook BEFORE enabling public Auth signups.
-- Only the server knows the random grant. Metadata alone never grants a role.
create function public.authorize_registration(event jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare addr text:=lower(event#>>'{user,email}'); proof text:=event#>>'{user,user_metadata,registration}';
begin
 perform water_admin.lock_engagement('enrollment');
 perform water_admin.lock_engagement('signup');
 if exists(select from water_admin.denied_signup where address=sha256(convert_to(addr,'UTF8'))) then
   return '{"error":{"http_code":403,"message":"Register through ARWater."}}'::jsonb; end if;
 if proof is null and exists(select from water_admin.applications a
   where email=addr and state='sending' and sent>clock_timestamp()-interval '5 minutes'
     and water_admin.valid_sender(a)) then return '{}'::jsonb; end if;
 update water_admin.signup_requests set proof_id=null,member=(event#>>'{user,id}')::uuid
 where proof_id::text=proof and purpose='signup' and member is null and accepted_terms='v1'
   and address=sha256(convert_to(addr,'UTF8')) and issued>clock_timestamp()-interval '120 seconds'
   and event#>>'{user,id}' is not null;
 if found then return '{}'::jsonb; end if;
 return '{"error":{"http_code":403,"message":"Register through ARWater."}}'::jsonb;
end $$;
revoke all on function public.authorize_registration(jsonb) from public,anon,authenticated,service_role;
do $$begin
 if exists(select from pg_roles where rolname='supabase_auth_admin') then
   grant usage on schema public to supabase_auth_admin;
   grant execute on function public.authorize_registration(jsonb) to supabase_auth_admin;
 end if;
end $$;

create function public.registration_orientation() returns text language sql stable security definer set search_path='' as $$
 select g.handle from water_admin.signup_requests g join auth.users u on u.id=g.member
 where g.member=auth.uid() and g.joined is null and g.accepted_terms='v1'
   and water_admin.active_portal_session() and u.deleted_at is null and coalesce(u.encrypted_password,'')<>''
   and sha256(convert_to(lower(u.email),'UTF8'))=g.address
   and not exists(select from public.portal_roles where user_id=g.member)
$$;

create function water_admin.initial_qualification() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.role='volunteer' then new.provisional:=true; end if;
 return new;
end $$;
create trigger initial_qualification before insert on public.portal_roles
 for each row execute function water_admin.initial_qualification();

alter table water_admin.training add constraint open_v1_training check(
 (version in ('legacy','open-v1') and application is null) or (version='v1' and application is not null));
alter table water_admin.training drop constraint training_check;
create function public.finish_registration(answers text[],ack boolean,username text) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 perform water_admin.lock_engagement('enrollment');
 perform water_admin.lock_engagement('signup');
 perform water_admin.lock_engagement('handles');
 if public.registration_orientation() is null or ack is not true
   or answers is distinct from array['permission','measured','private','report']
 then raise exception 'Incomplete registration' using errcode='42501'; end if;
 insert into water_admin.training(member,version,original_address)
 select actor,'open-v1',address from water_admin.signup_requests where member=actor and joined is null;
 update water_admin.signup_requests set joined=clock_timestamp(),handle=null where member=actor and joined is null;
 insert into public.portal_roles(user_id,role) values(actor,'volunteer');
 perform public.save_profile(username,'initials',false);
 insert into water_admin.staff_events(actor,subject,action) values(actor,actor,'registered v1');
end $$;

-- A write lock serializes insertions and makes concurrent snapshot isolation fail closed.
-- The partial unique index independently covers batches and overlapping requests.
create function water_admin.first_observation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.submitted_by is distinct from water_admin.member_id() then raise exception 'Invalid actor'; end if;
 update public.portal_roles set submission_revision=submission_revision+1
 where user_id=new.submitted_by and revoked_at is null returning provisional into new.first_review;
 if not found or not water_admin.active_portal_session() then raise exception 'Inactive account' using errcode='42501';end if;
 if new.first_review and (
   exists(select from public.submissions where submitted_by=new.submitted_by and status='pending' and id<>new.id)
   or (select count(*) from public.submissions where submitted_by=new.submitted_by and created_at>now()-interval '24 hours' and id<>new.id)>=4
 ) then raise exception 'First review limit' using errcode='PT429'; end if;
 return new;
end $$;
create trigger first_observation before insert on public.submissions for each row execute function water_admin.first_observation();

create function water_admin.qualify_member() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.first_review and new.status='accepted' and old.status='pending' and new.location_id is not null
   and new.reviewed_by=water_admin.require_admin() and new.reviewed_by<>new.submitted_by then
   update public.portal_roles set provisional=false where user_id=new.submitted_by
     and provisional and role='volunteer' and revoked_at is null and not is_test;
   if found then insert into water_admin.staff_events(actor,subject,action,note)
    values(new.reviewed_by,new.submitted_by,'verified',new.id::text); end if;
 end if;
 return new;
end $$;
create trigger qualify_member after update of status on public.submissions for each row execute function water_admin.qualify_member();

create function public.my_qualification() returns text language sql stable security definer set search_path='' as $$
 select case when not provisional then 'verified'
 when exists(select from public.submissions where submitted_by=r.user_id and status='pending') then 'pending'
 else 'provisional' end from public.portal_roles r where user_id=water_admin.member_id() and revoked_at is null
$$;
revoke all on function water_admin.initial_qualification(),water_admin.first_observation(),water_admin.qualify_member(),
 public.registration_orientation(),public.finish_registration(text[],boolean,text),public.my_qualification()
 from public,anon,authenticated,service_role;
grant execute on function public.registration_orientation(),public.finish_registration(text[],boolean,text),public.my_qualification() to authenticated;
notify pgrst,'reload schema';
commit;
