import { readFile } from "node:fs/promises";
export async function install(db, a, b, sid) {
  await db.exec(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),is_anonymous boolean default false,banned_until timestamptz);
 create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('test.sid'))$$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text,owner_id text,metadata jsonb,primary key(bucket_id,name));
 alter table storage.objects enable row level security;
 grant usage on schema auth,storage to anon,authenticated;
 grant all on storage.objects to anon,authenticated;
 create policy unrelated_broad_policy on storage.objects for all using (true) with check (true);
 insert into auth.users(id) values ('${a}'),('${b}');
 insert into auth.sessions values ('${sid}','${a}',null);
 set test.uid='${a}'; set test.sid='${sid}';`);
  for (const file of [
    "20261228000100_water_access",
    "20261228000200_portal_access",
    "20261228000300_field_collection",
    "20261228000400_admin_review",
    "20261228000500_evidence_budget_fix",
    "20261228000600_engagement",
  ])
    await db.exec(
      await readFile("supabase/migrations/" + file + ".sql", "utf8"),
    );
}
