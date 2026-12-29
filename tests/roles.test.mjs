import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
test("portal RLS isolates users and checks revocation and live sessions", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const a = crypto.randomUUID(),
    b = crypto.randomUUID(),
    s = crypto.randomUUID();
  await db.exec(`
 create role anon;create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz,is_anonymous boolean default false,banned_until timestamptz);
 create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('test.sid'))$$;
 grant usage on schema auth to authenticated;
 insert into auth.users(id,email_confirmed_at) values ('${a}',now()),('${b}',now());
 insert into auth.sessions values ('${s}','${a}',null);
 set test.uid='${a}'; set test.sid='${s}';
 alter default privileges grant all on tables to anon, authenticated;`);
  for (const file of [
    "20261228000100_water_access",
    "20261228000200_portal_access",
  ])
    await db.exec(
      await readFile("supabase/migrations/" + file + ".sql", "utf8"),
    );
  const denied = (sql) => assert.rejects(db.exec(sql), { code: "42501" });
  const roles = async () =>
    (await db.query("select role from public.portal_roles")).rows;
  await db.exec("set role anon");
  await denied("select role from public.portal_roles");
  await db.exec("set role authenticated");
  assert.deepEqual(await roles(), []);
  await denied(
    `insert into public.portal_roles(user_id,role) values ('${a}','admin')`,
  );
  await db.exec(
    `reset role;insert into public.portal_roles(user_id,role) values ('${a}','volunteer'),('${b}','admin');set role authenticated`,
  );
  assert.deepEqual(await roles(), [{ role: "volunteer" }]);
  await denied("update public.portal_roles set role='admin'");
  await denied("delete from public.portal_roles");
  await denied("truncate public.portal_roles");
  await denied("select id from public.water_locations");
  await db.exec(
    `reset role;update public.portal_roles set revoked_at=now() where user_id='${a}';set role authenticated`,
  );
  assert.deepEqual(await roles(), []);
  await denied("update public.portal_roles set revoked_at=null");
  await db.exec(
    `reset role;update public.portal_roles set role='admin',revoked_at=null;set role authenticated`,
  );
  assert.deepEqual(await roles(), [{ role: "admin" }]);
  await denied("update public.portal_roles set role='volunteer'");
  await denied("select id from public.submissions");
  await db.exec("reset role;delete from auth.sessions;set role authenticated");
  assert.deepEqual(await roles(), []);
});
