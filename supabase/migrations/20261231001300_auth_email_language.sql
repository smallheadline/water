begin;

-- A new invite has no Auth user yet. Retain the applicant's language through
-- the private queue. Existing requests keep the English fallback.
alter table water_admin.applications
  add column email_language text not null default 'en' check(email_language in ('en','es'));

-- Same intake contract and controls as 00700, with one optional string.
-- A replay or duplicate address must never change the original preference.
create or replace function public.apply_volunteer(p jsonb, intake_token text, ticket uuid) returns void
language plpgsql security definer set search_path='' as $$
declare addr text:=lower(btrim(p->>'email'));
begin
 if ticket is null or length(intake_token) is distinct from 64 or not exists(
   select from water_admin.intake_config where token_digest=sha256(convert_to(intake_token,'UTF8'))
 ) then raise exception 'Intake unavailable' using errcode='42501'; end if;
 if p->'agree' is distinct from 'true'::jsonb or p->>'area' is distinct from 'Fort Smith'
   or coalesce(p->>'website','')<>'' or length(p::text)>4000
   or addr is null or length(addr)>254 or addr !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
   or addr like '%..%' or addr ~ '[[:cntrl:]]' or length(split_part(addr,'@',1))>64
   or p - array['preferred','email','area','membership','affiliation','reason','agree','website','language'] <> '{}'::jsonb
   or length(btrim(coalesce(p->>'preferred',''))) not between 1 and 70
   or length(btrim(coalesce(p->>'reason',''))) not between 10 and 600
   or length(coalesce(p->>'affiliation',''))>100
   or coalesce(p->>'membership','') not in ('','yes','no')
   or exists(select from jsonb_each(p) v where v.key<>'agree' and jsonb_typeof(v.value)<>'string')
   then raise exception 'Invalid application'; end if;
 perform water_admin.lock_engagement('applications');
 -- Global pressure always returns the same response, even for a known address.
 if (select count(*) from water_admin.applications where created>now()-interval '5 minutes')>=5
    or (select count(*) from water_admin.applications where created>now()-interval '1 hour')>=20
    or (select count(*) from water_admin.applications where created>now()-interval '1 day')>=80
    then raise exception 'Please try later' using errcode='PT429'; end if;
 if exists(select from water_admin.applications where form_id=ticket or
    (email=addr and (state<>'rejected' or changed>now()-interval '7 days'))) then return; end if;
 -- Slow alias bursts and repeated boilerplate without retaining network identifiers.
 if (select count(*) from water_admin.applications where created>now()-interval '1 hour'
    and regexp_replace(email,'[+][^@]*@','@')=regexp_replace(addr,'[+][^@]*@','@'))>=2
    or (select count(*) from water_admin.applications where created>now()-interval '1 hour'
    and lower(regexp_replace(reason,'[[:space:]]','','g'))=lower(regexp_replace(p->>'reason','[[:space:]]','','g')))>=3
    then raise exception 'Please try later' using errcode='PT429'; end if;
 insert into water_admin.applications(form_id,preferred,email,area,membership,affiliation,reason,email_language)
 values(ticket,btrim(p->>'preferred'),addr,p->>'area',case p->>'membership' when 'yes' then true when 'no' then false end,
 nullif(btrim(p->>'affiliation'),''),btrim(p->>'reason'),
 case when p->>'language'='es' then 'es' else 'en' end);
end $$;

-- Preserve the 01100 role restrictions and invitation lease. Language
-- affects only the mail sent for a newly invited user.
create or replace function public.staff_decision(target uuid,decision text,reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; preference text;
begin
 perform water_admin.require_admin();
 if decision in ('suspend','resume','revoke') then raise exception 'Use confirmed account management';end if;
 result:=water_admin.staff_decision(target,decision,reason);
 if decision='invite' then
   select email_language into strict preference from water_admin.applications
   where id=target and state='sending' and attempt=(result->>'attempt')::uuid;
   result:=result||jsonb_build_object('language',preference);
 end if;
 return result;
end $$;

revoke all on function public.apply_volunteer(jsonb,text,uuid),public.staff_decision(uuid,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.apply_volunteer(jsonb,text,uuid) to anon;
grant execute on function public.staff_decision(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
