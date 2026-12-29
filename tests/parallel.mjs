// Optional real PostgreSQL multi-session checks. Never connect to a provided DB.
import EmbeddedPostgres from "../.next/pg-test/node_modules/embedded-postgres/dist/index.js";
import assert from "node:assert/strict";
import { install } from "./field-fixture.mjs";
import { resolve } from "node:path";
const db = new EmbeddedPostgres({
  databaseDir: resolve(".next/pg-test/" + crypto.randomUUID()),
  port: 39431,
  password: crypto.randomUUID(),
  postgresFlags: ["-h", "127.0.0.1"],
  onLog: () => {},
  onError: () => {},
});
const clients = [];
await db.initialise();
await db.start();
try {
  const a = crypto.randomUUID(),
    b = crypto.randomUUID(),
    sid = crypto.randomUUID();
  for (let i = 0; i < 12; i++) {
    const c = db.getPgClient("postgres", "127.0.0.1");
    await c.connect();
    clients.push(c);
  }
  const admin = clients[0];
  await install({ exec: (q) => admin.query(q) }, a, b, sid);
  await admin.query(`insert into public.portal_roles(user_id,role) values ('${a}','volunteer');
 update water_admin.evidence_budget set daily_bytes=300;`);
  await Promise.all(
    clients.map((c) =>
      c.query(
        `set test.uid='${a}';set test.sid='${sid}';set role authenticated`,
      ),
    ),
  );
  function winners(results, n) {
    const accepted = results.filter((r) => r.status === "fulfilled");
    for (const r of results)
      if (r.status === "rejected") assert.equal(r.reason.code, "PT429");
    assert.equal(accepted.length, n);
    return accepted.map((r) => r.value.rows[0].id);
  }
  const ids = winners(
    await Promise.allSettled(
      clients.map((c) => c.query("select public.begin_field_photo() id")),
    ),
    6,
  );
  await Promise.all(clients.map((c) => c.query("set role service_role")));
  const paths = winners(
    await Promise.allSettled(
      ids.map((id, i) =>
        clients[i].query("select public.reserve_field_photo($1,$2,100) id", [
          id,
          a,
        ]),
      ),
    ),
    3,
  );
  await admin.query("reset role");
  assert.equal(
    (
      await admin.query(
        "select sum(bytes)::int as used from water_admin.evidence",
      )
    ).rows[0].used,
    300,
  );
  // Keep one real attachment transaction open while cleanup runs, then reverse the order.
  await admin.query(`create table bindings(id uuid default gen_random_uuid(),submitted_by uuid default auth.uid(),photo_paths text[]);
 create trigger bind before insert on bindings for each row execute function water_admin.check_evidence();
 update water_admin.evidence set phase='ready',reserved=now()-interval '3 days' where phase='reserved';
 insert into storage.objects(bucket_id,name,metadata) select 'field-evidence',path,'{"size":100}' from water_admin.evidence where phase='ready';
 `);
  await admin.query("begin");
  await admin.query("insert into bindings(photo_paths) values (array[$1])", [
    paths[0],
  ]);
  const cleanup = clients[1];
  await cleanup.query("begin");
  const claimed = await cleanup.query(
    "select * from public.field_photo_cleanup(true)",
  );
  assert.equal(claimed.rows.length, 2);
  assert.ok(!claimed.rows.some((r) => r.object_path === paths[0]));
  await admin.query("commit");
  const blocked = assert.rejects(
    admin.query("insert into bindings(photo_paths) values (array[$1])", [
      paths[1],
    ]),
    { code: "23514" },
  );
  await cleanup.query("commit");
  await blocked;
  const inspection = crypto.randomUUID();
  await admin.query(
    `insert into public.submissions(id,kind,name,address,latitude,longitude,measured_latitude,measured_longitude,measured_accuracy_m,gps_accuracy_m,measured_at,operational_status,access_instructions,operating_hours,accessibility,potable_water_confirmed,free_without_purchase,business_participation_confirmed)
    values ($1,'business','TEST ONLY','TEST ONLY',0,0,0,0,1,1,now(),'unknown','TEST','TEST','TEST',true,true,true)`,
    [inspection],
  );
  await admin.query(`insert into public.portal_roles(user_id,role) values ('${b}','admin');
    update auth.sessions set user_id='${b}' where id='${sid}'`);
  await Promise.all(clients.map((c) => c.query(`set test.uid='${b}'`)));
  await Promise.all(clients.map((c) => c.query("set role authenticated")));
  const decisions = await Promise.allSettled(
    clients.map((c) =>
      c.query("select public.admin_review($1,'approve',$2)", [
        inspection,
        JSON.stringify({
          notes: "TEST",
          geography: "Isolated test",
          confirmed: true,
          latitude: 0,
          longitude: 0,
        }),
      ]),
    ),
  );
  assert.equal(decisions.filter((r) => r.status === "fulfilled").length, 1);
  for (const result of decisions)
    if (result.status === "rejected") assert.equal(result.reason.code, "PT409");
  await admin.query("reset role");
  assert.equal(
    (await admin.query("select count(*)::int as n from public.water_locations"))
      .rows[0].n,
    1,
  );
  assert.equal(
    (await admin.query("select units from water_admin.awards")).rows[0].units,
    2,
  );
  console.log(
    "12 simultaneous decisions: one publication, one award, 11 conflicts.",
  );
  console.log(
    "12 connections: 6 attempts, 3 reservations, exact byte ceiling, both attachment/cleanup orders passed.",
  );
  const site = (await admin.query("select id from public.water_locations"))
    .rows[0].id;
  await Promise.all(clients.map((c) => c.query("set role anon")));
  winners(
    await Promise.allSettled(
      clients.map((c) =>
        c.query("select public.report_problem($1,'Water unavailable') id", [
          site,
        ]),
      ),
    ),
    1,
  );
  console.log("12 simultaneous identical reports: one saved, 11 throttled.");
  const member = clients[1],
    observer = clients[2],
    memberSession = crypto.randomUUID();
  await admin.query(
    `reset role;insert into auth.sessions values ('${memberSession}','${a}',null);set role authenticated`,
  );
  await member.query(
    `set test.uid='${a}';set test.sid='${memberSession}';set role authenticated`,
  );
  await observer.query("reset role");
  const choose = (client, name) =>
    client.query("select public.save_profile($1,'drop',true)", [name]);
  const assignment = async () =>
    (
      await observer.query(
        "select assignment from water_admin.profiles where member=$1",
        [a],
      )
    ).rows[0].assignment;
  const reset = (token) =>
    admin.query("select public.moderate($1,'reset','Policy violation')", [
      token,
    ]);
  // Verify actual lock contention before releasing the leading transaction.
  async function waitForGate(waiter, holder) {
    for (let i = 0; i < 100; i++) {
      const { rows } = await observer.query(
        "select $1=any(pg_blocking_pids($2)) blocked",
        [holder.processID, waiter.processID],
      );
      if (rows[0].blocked) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw Error("Expected concurrent username operation to wait");
  }
  await choose(member, "OriginalName");
  const stale = await assignment();
  await member.query("begin");
  await choose(member, "Replacement");
  const staleReset = assert.rejects(reset(stale), { code: "PT409" });
  await waitForGate(admin, member);
  await member.query("commit");
  await staleReset;
  await choose(admin, "OriginalName");
  await assert.rejects(reset(stale), { code: "PT409" });
  const current = await assignment();
  await admin.query("begin");
  await reset(current);
  const reselect = assert.rejects(choose(member, "REPLACEMENT"), {
    code: "22023",
  });
  await waitForGate(member, admin);
  await admin.query("commit");
  await reselect;
  await assert.rejects(choose(admin, "Replacement"), { code: "22023" });
  const competing = await Promise.allSettled([
    choose(admin, "SharedName"),
    choose(member, "SHAREDNAME"),
  ]);
  assert.equal(competing.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    competing.find((r) => r.status === "rejected").reason.code,
    "23505",
  );
  console.log(
    "Concurrent rename/reset, blocked handle reclaim and case-insensitive selection passed.",
  );
} finally {
  await Promise.all(clients.map((c) => c.end()));
  await db.stop();
}
