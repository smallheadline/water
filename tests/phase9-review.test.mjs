import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID as id } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { install } from "./field-fixture.mjs";
import { upgrade } from "./volunteer-fixture.mjs";
import { applyPhase, firstInsert } from "./phase9-fixture.mjs";

async function fixture(t) {
  const db = new PGlite();
  t.after(() => db.close());
  const v = id(),
    a = id(),
    vs = id(),
    as = id();
  const exec = (q) => db.exec(q);
  const one = async (q, args = []) =>
    Object.values((await db.query(q, args)).rows[0])[0];
  await install(db, v, a, vs);
  await exec(`insert into public.portal_roles(user_id,role) values ('${v}','volunteer'),('${a}','admin');
    insert into auth.sessions values ('${as}','${a}',null)`);
  await upgrade(db);
  await applyPhase(db);
  const user = (uid, sid) =>
    exec(
      `reset role;set test.uid='${uid}';set test.sid='${sid}';set role authenticated`,
    );
  return {
    v,
    a,
    exec,
    one,
    admin: () => user(a, as),
    member: () => user(v, vs),
  };
}

test("bounded admin inventories, deferred histories, global tied ranks and private snapshots", async (t) => {
  const { v, a, exec, one, admin, member } = await fixture(t);
  await exec(`insert into auth.users(id) select gen_random_uuid() from generate_series(1,23);
    insert into public.portal_roles(user_id,role) select id,'volunteer' from auth.users
      where id not in (select user_id from public.portal_roles);
    update water_admin.profiles p set chosen=true,listed=true,handle='Tester'||left(replace(member::text,'-',''),12)
      where member<>'${a}';
    insert into public.water_locations(kind,name,address,access_instructions,latitude,longitude,gps_accuracy_m,status)
     select 'business','Fixture '||n,'TEST','TEST',0,0,5,'suspended' from generate_series(1,24) n;
    insert into water_admin.months(month,finalized,reviewer,standings)
     select '2024-03-01',now(),'${a}',jsonb_object_agg(member,case when member='${v}' then 1 else 2 end)
     from water_admin.profiles where listed`);
  await member();
  for (let n = 0; n < 23; n++) await one(firstInsert);
  const board = (p) => one("select public.volunteer_summary('all',$1)", [p]);
  const first = await board(1),
    second = await board(2);
  const rows = first.board.concat(second.board);
  assert.equal(first.board.length, 20);
  assert.equal(new Set(rows.map((r) => r.username)).size, 24);
  assert.ok(rows.every((r) => r.rank === 1));
  assert.equal(second.rank, 1);
  assert.equal(
    (await one("select public.volunteer_summary('month')")).total,
    0,
  );
  const results = () => one("select public.month_results('2024-03-01',1,2)");
  assert.equal((await results()).final_board.at(-1).rank, 24);
  await exec(
    "reset role;update water_admin.profiles set listed=false where member=(select member from water_admin.profiles where listed and member<>auth.uid() limit 1)",
  );
  await member();
  const page = await results();
  assert.deepEqual(
    page.final_board.map((x) => x.rank),
    [1, 1, 24],
  );
  assert.equal(page.final_total, 23);
  await admin();
  const list = (tab, p, search = "", status = "", kind = "", who = null) =>
    one("select public.management_records($1,$2,$3,$4,$5,$6)", [
      tab,
      p,
      search,
      status,
      kind,
      who,
    ]);
  assert.equal((await list("users", 1)).users.length, 20);
  assert.equal((await list("users", 2)).users.length, 5);
  assert.equal((await list("users", 1, "TESTER", "provisional")).total, 23);
  assert.equal((await list("users", 1, v)).users[0].inspections, undefined);
  assert.equal((await list("history", 2, "", "", "", v)).inspections.length, 3);
  assert.equal((await list("history", 1, "", "", "", a)).total, 0);
  assert.equal(
    (await list("locations", 2, "fixture", "suspended", "business")).locations
      .length,
    4,
  );
  assert.equal((await list("locations", 1, "%")).total, 0);
  assert.equal(
    (await list("locations", 1, "fixture", "", "fountain")).total,
    0,
  );
  await assert.rejects(list("users", 0));
  await assert.rejects(list("users", 1, "x".repeat(101)));
  const operations = await one("select public.admin_engagement(2)");
  assert.equal(operations.members.length, 5);
  assert.equal(operations.counts.volunteers, 24);
  assert.equal((await one("select public.recruitment()")).members, undefined);
});

test("fraud reset keeps pending history, only fresh first reviews can requalify", async (t) => {
  const { v, a, exec, one, admin, member } = await fixture(t);
  await member();
  const pending = await one(firstInsert),
    other = await one(firstInsert);
  const state = () => one("select public.my_qualification()");
  const reset = (target = v, confirm = true) =>
    one("select public.manage_member($1,'provisional','Fraud review',$2)", [
      target,
      confirm,
    ]);
  const review = (submission, action) =>
    one("select public.admin_review($1,$2,$3)", [
      submission,
      action,
      JSON.stringify({
        notes: "Fixture",
        feedback: "Fixture",
        geography: "Isolated",
        latitude: 0,
        longitude: 0,
        confirmed: true,
        operational_status: "working",
        potable: true,
        free: true,
        participation: true,
        distinct_site: true,
        distinct_reason: "Isolated test",
      }),
    ]);
  await assert.rejects(reset());
  await admin();
  await assert.rejects(reset(a));
  await assert.rejects(reset(v, false));
  await reset();
  await assert.rejects(reset());
  await member();
  assert.equal(await state(), "pending");
  await assert.rejects(one(firstInsert), { code: "PT429" });
  await admin();
  await review(pending, "approve");
  await member();
  assert.equal(await state(), "pending");
  await admin();
  await review(other, "reject");
  await member();
  assert.equal(await state(), "provisional");
  const fresh = await one(firstInsert);
  await admin();
  await review(fresh, "approve");
  await member();
  assert.equal(await state(), "verified");
  await exec("reset role");
  assert.equal(
    await one(
      "select count(*)::int from water_admin.staff_events where actor=$1 and subject=$2 and action='provisional' and note='Fraud review'",
      [a, v],
    ),
    1,
  );
  assert.equal(await one("select count(*)::int from public.submissions"), 3);
});
