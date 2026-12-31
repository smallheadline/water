import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { install } from "./field-fixture.mjs";
import { upgrade, application, intakeToken } from "./volunteer-fixture.mjs";
test("private recruitment, onboarding, service and competitions", async (t) => {
  const id = () => crypto.randomUUID(),
    a = id(),
    b = id(),
    s = id(),
    sb = id(),
    v = id(),
    sv = id();
  const db = new PGlite();
  t.after(() => db.close());
  const exec = (q) => db.exec(q);
  const get = async (q, ...args) =>
    Object.values((await db.query("select " + q, args)).rows[0])[0];
  const as = (user, sid) =>
    exec(
      `reset role;set test.uid='${user}';set test.sid='${sid}';set role authenticated`,
    );
  await install(db, a, b, s);
  await exec(
    `insert into portal_roles(user_id,role)values('${a}','volunteer'),('${b}','admin');insert into auth.sessions values('${sb}','${b}',null)`,
  );
  await upgrade(db);
  await exec("set role anon");
  const apply = (p) =>
    get("apply_volunteer($1,$2,$3)", JSON.stringify(p), intakeToken, id());
  await assert.rejects(
    get(
      "apply_volunteer($1,$2,$3)",
      JSON.stringify(application),
      "wrong",
      id(),
    ),
    { code: "42501" },
  );
  await assert.rejects(get("* from water_admin.intake_config"));
  await assert.rejects(apply({ ...application, website: "bot" }));
  await assert.rejects(apply({ ...application, agree: false }));
  await apply(application);
  await apply({ ...application, email: application.email.toUpperCase() });
  await assert.rejects(get("recruitment()"));
  await assert.rejects(get("* from water_admin.applications"));
  await as(a, s);
  await assert.rejects(get("recruitment()"));
  await assert.rejects(get("service_records(true)"));
  await as(b, sb);
  let apps = (await get("recruitment()")).applications;
  assert.equal(apps.length, 1);
  let target = apps[0].id;
  const decide = (decision, key = target) =>
    get("staff_decision($1,$2,'Test reason')", key, decision);
  await decide("clarification");
  await decide("approve");
  await assert.rejects(decide("approve"));
  await exec(
    "reset role;update water_admin.applications set approval_until=now()-interval '1 minute';set role authenticated",
  );
  await assert.rejects(decide("invite"));
  await decide("renew");
  await assert.rejects(decide("renew"));
  const claim = await decide("invite");
  await assert.rejects(decide("invite"));
  const finish = (ticket, ok) =>
    get("invitation_result($1,$2)", ticket, ok ? v : null);
  await assert.rejects(finish(claim.attempt, true));
  await exec("reset role;set role service_role");
  await finish(claim.attempt, false);
  await assert.rejects(finish(claim.attempt, true));
  await exec(
    `reset role;update water_admin.applications set sent=now()-interval '10 minutes';insert into auth.users(id,email,encrypted_password) values('${v}','${application.email}','test');set role authenticated`,
  );
  const resend = await decide("invite");
  assert.equal(resend.existing, true);
  await exec("set role service_role");
  assert.equal(await get("invitation_ready($1)", resend.attempt), true);
  assert.equal(await finish(resend.attempt, true), true);
  await assert.rejects(finish(resend.attempt, true));
  await exec(
    "reset role;update water_admin.applications set sent=now()-interval '2 hours', approval_until=now()-interval '1 hour';set role authenticated",
  );
  const deadline = (await get("recruitment()")).applications[0]
    .onboarding_until;
  assert.ok(Date.parse(deadline) > Date.now() + 6.99 * 86400000);
  const retry = await decide("invite");
  await exec("set role service_role");
  assert.equal(await get("invitation_result($1,$2)", retry.attempt, a), false);
  await exec(
    "reset role;update water_admin.applications set sent=now()-interval '10 minutes';set role authenticated",
  );
  const bound = await decide("invite");
  await exec("set role service_role");
  assert.equal(await finish(bound.attempt, true), true);
  await exec("set role authenticated");
  assert.equal(
    (await get("recruitment()")).applications[0].onboarding_until,
    deadline,
  );
  await exec(
    `reset role;insert into auth.sessions(id,user_id) values('${sv}','${v}')`,
  );
  await as(v, sv);
  const train = () =>
    get(
      "complete_training(array['permission','measured','private','report'],true)",
    );
  await assert.rejects(get("volunteer_summary()"));
  await assert.rejects(get("begin_field_photo()"));
  await assert.rejects(
    exec(`insert into portal_roles(user_id,role)values('${v}','admin')`),
  );
  await assert.rejects(get("complete_training(array['bad'],true)"));
  await exec(
    "reset role;update water_admin.applications set onboarding_until=now()-interval '1 minute';set role authenticated",
  );
  await assert.rejects(train());
  await exec(
    "reset role;update water_admin.applications set onboarding_until=now()+interval '15 minutes';set role authenticated",
  );
  await exec(
    "reset role;update auth.sessions set created_at=now()-interval '1 day' where id='" +
      sv +
      "';set role authenticated",
  );
  await assert.rejects(train());
  await exec(
    "reset role;update auth.sessions set created_at=now() where id='" +
      sv +
      "';update auth.users set email_confirmed_at=null where id='" +
      v +
      "';set role authenticated",
  );
  await assert.rejects(train());
  await exec(
    "reset role;update auth.users set email_confirmed_at=now() where id='" +
      v +
      "';set role authenticated",
  );
  await train();
  await assert.rejects(train());
  assert.equal(await get("role from portal_roles"), "volunteer");
  const log = (time = "yesterday 10:00", minutes = 60) =>
    get("log_service($1,$2,'Training','Test hours',null)", time, minutes);
  await log();
  await assert.rejects(log());
  await assert.rejects(log("yesterday 09:30"));
  await assert.rejects(log("tomorrow"));
  await assert.rejects(log("yesterday 12:00", 490));
  const rid = (await get("service_records()"))[0].id;
  const review = (id, d) =>
    get("review_service($1,$2,45,'Test reason')", id, d);
  await assert.rejects(review(rid, "approve"));
  await assert.rejects(decide("suspend", a));
  await as(a, s);
  assert.deepEqual(await get("service_records()"), []);
  await as(b, sb);
  await review(rid, "correct");
  await assert.rejects(review(rid, "approve"));
  assert.equal((await get("service_records(true)"))[0].credited, 45);
  await log();
  await assert.rejects(
    review((await get("service_records()"))[0].id, "approve"),
  );
  await decide("suspend", v);
  await as(v, sv);
  await assert.rejects(get("service_records()"));
  await as(b, sb);
  await decide("resume", v);
  await as(v, sv);
  await log("yesterday 13:00");
  await log("yesterday 15:00");
  let [r1, r2] = await get("service_records()");
  await as(b, sb);
  await review(r1.id, "approve");
  await review(r2.id, "reject");
  await decide("revoke", v);
  await assert.rejects(decide("resume", v));
  assert.equal(await get("routine_days()"), 21);
  await get("manage_program('target',null,'24','Test update')");
  assert.equal(await get("routine_days()"), 24);
  assert.equal((await get("month_results('2024-02-01')")).end, "2024-02-29");
  await get("manage_program('finalize','2024-02-01',null,'Test results')");
  await assert.rejects(
    get("manage_program('finalize','2024-02-01',null,'Test results')"),
  );
  await as(v, sv);
  await assert.rejects(get("volunteer_summary()"));
  await exec("set role anon");
  const ticket = id();
  const byTicket = (email) =>
    get(
      "apply_volunteer($1,$2,$3)",
      JSON.stringify({ ...application, email }),
      intakeToken,
      ticket,
    );
  await byTicket("another@test.invalid");
  await byTicket("replay@test.invalid");
  await apply({
    ...application,
    email: "alias+1@test.invalid",
    reason: "Different text",
  });
  await apply({
    ...application,
    email: "alias+2@test.invalid",
    reason: "More different text",
  });
  await assert.rejects(
    apply({
      ...application,
      email: "alias+3@test.invalid",
      reason: "More different text",
    }),
    { code: "PT429" },
  );
  await apply({ ...application, email: "bulk@test.invalid" });
  await assert.rejects(
    apply({
      ...application,
      email: "more@test.invalid",
      reason: "Another request",
    }),
    { code: "PT429" },
  );
  await exec(
    "reset role;update water_admin.applications set created=now()-interval '10 minutes';set role anon",
  );
  await assert.rejects(apply({ ...application, email: "more@test.invalid" }), {
    code: "PT429",
  });
  for (let i = 5; i < 20; i++) {
    if (i % 5 === 0)
      await exec(
        "reset role;update water_admin.applications set created=now()-interval '10 minutes';set role anon",
      );
    await apply({
      ...application,
      email: i + "@test.invalid",
      reason: "Sample application " + i,
    });
  }
  await exec(
    "reset role;update water_admin.applications set created=now()-interval '10 minutes';set role anon",
  );
  await assert.rejects(
    apply({
      ...application,
      email: "more@test.invalid",
      reason: "Separate example",
    }),
    { code: "PT429" },
  );
  await as(b, sb);
  await decide(
    "reject",
    (await get("recruitment()")).applications.find((x) => x.state === "pending")
      .id,
  );
  await exec(
    "reset role;update water_admin.applications set changed=now()-interval '91 days'",
  );
  assert.equal(await get("water_admin.purge_applications()"), 20);
});

import { opportunities } from "../lib/water.ts";
test("targets prioritize routine checks without changing verification deadlines", () => {
  const now = Date.parse("2025-01-25T12:00:00Z");
  const site = (n) => ({
    verifiedAt: new Date(now - n * 86400000).toISOString(),
    dueAt: new Date(now + (90 - n) * 86400000).toISOString(),
    operationalStatus: "working",
    classification: "available",
    needsReinspection: false,
    kind: "business",
    freeWithoutPurchase: true,
    potableWaterConfirmed: true,
  });
  const list = opportunities([site(0), site(14), site(25)], now);
  assert.equal(list.length, 2);
  assert.equal(list[0].targetAt, new Date(now - 4 * 86400000).toISOString());
  assert.equal(list[0].needsReinspection, false);
  assert.equal(opportunities([site(14)], now, 40).length, 0);
});
test("21 days, Chicago month boundaries, tie ranks, corrections and test exclusions", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const id = () => crypto.randomUUID(),
    a = id(),
    b = id(),
    c = id(),
    sa = id(),
    sb = id(),
    sc = id();
  await install(db, a, b, sa);
  const exec = (q) => db.exec(q);
  const scalar = async (q, args = []) =>
    Object.values((await db.query("select " + q, args)).rows[0])[0];
  const as = (admin) =>
    exec(
      `reset role;set role authenticated;set test.uid='${admin ? b : a}';set test.sid='${admin ? sb : sa}'`,
    );
  await exec(
    `insert into auth.users(id) values('${c}');insert into auth.sessions values('${sb}','${b}',null),('${sc}','${c}',null); insert into portal_roles(user_id,role) values('${a}','volunteer'),('${b}','admin'),('${c}','volunteer')`,
  );
  await upgrade(db);
  await as(false);
  await scalar("save_profile('Alpha','drop',true)");
  await exec(`set test.uid='${c}';set test.sid='${sc}'`);
  await scalar("save_profile('Beta','drop',true)");
  const submit = async (site = null, condition = "working") => {
    if (site) await as(false);
    const key = id();
    await db.query(
      "insert into public.submissions(id,kind,name,address,latitude,longitude,measured_latitude,measured_longitude,measured_accuracy_m,gps_accuracy_m,measured_at,operational_status,access_instructions,operating_hours,accessibility,potable_water_confirmed,free_without_purchase,business_participation_confirmed,reinspection_of) values ($1,'business','TEST ONLY','TEST ONLY',0,0,0,0,1,1,now(),$2,'TEST','TEST','TEST',true,true,true,$3)",
      [key, condition, site],
    );
    await as(true);
    return key;
  };
  const review = (key, rev, extra = {}) =>
    scalar("admin_review($1,$2,$3)", [
      key,
      rev ? "reinspect" : "approve",
      JSON.stringify({
        confirmed: true,
        geography: "test",
        notes: "test",
        latitude: 0,
        longitude: 0,
        method: "test",
        revision: rev,
        operational_status: "working",
        free: true,
        potable: true,
        participation: true,
        ...extra,
      }),
    ]);
  const first = await submit();
  const site = await review(first);
  const age = async (days) =>
    exec(
      "reset role;update water_locations set position_confirmed_at=now()-interval '" +
        days +
        " days',verified_at=now()-interval '" +
        days +
        " days' where id='" +
        site +
        "';set role authenticated",
    );
  const ledger = async () => (await scalar("admin_engagement()")).ledger;
  await age(20);
  await review(await submit(site, "broken"), 1, {
    material: true,
    operational_status: "broken",
  });
  assert.equal((await ledger()).length, 1);
  await age(21);
  const visit = await submit(site);
  await review(visit, 2);
  assert.equal((await ledger()).length, 2);
  await age(22);
  await review(await submit(site), 3);
  assert.equal((await ledger()).length, 2);
  await exec(
    "reset role;update water_admin.awards set awarded=now()-interval '21 days' where category='visit'",
  );
  await age(22);
  await review(await submit(site), 4);
  assert.equal((await ledger()).length, 3);
  await exec(
    "reset role;update water_admin.awards set awarded=case when category='visit' then '2024-04-01T04:59:59Z'::timestamptz else '2024-03-01T06:00:00Z'::timestamptz end;set role authenticated",
  );
  const results = () => scalar("month_results('2024-03-01')");
  assert.deepEqual(
    (await results()).board.map((r) => r.rank),
    [1, 1],
  );
  await scalar(
    "manage_program('finalize','2024-03-01',null,'Checked results')",
  );
  await scalar("moderate($1,'reverse','Fixture reversal')", [visit]);
  assert.equal((await results()).changed, true);
  assert.deepEqual(
    (await results()).final_board.map((r) => r.units),
    [2, 2],
  );
  await exec("reset role");
  assert.equal(
    await scalar(
      "count(*)::int from water_admin.staff_events where action like 'monthly reversal%'",
    ),
    1,
  );
  for (const excluded of ["role='admin'", "is_test=true", "revoked_at=now()"]) {
    await exec(
      "update portal_roles set " +
        excluded +
        " where user_id='" +
        c +
        "';set role authenticated",
    );
    const view = await results();
    for (const board of [view.board, view.final_board])
      assert.deepEqual(
        board.map((r) => r.handle),
        ["Alpha"],
      );
    await exec(
      "reset role;update portal_roles set role='volunteer',is_test=false,revoked_at=null where user_id='" +
        c +
        "'",
    );
  }
  await exec(
    "update water_admin.profiles set listed=false where member='" +
      c +
      "';set role authenticated",
  );
  assert.ok(!JSON.stringify(await results()).includes("Beta"));
  await exec(
    "reset role;update water_admin.profiles set listed=true where member='" +
      c +
      "';set role authenticated",
  );
  assert.deepEqual(
    (await results()).board.map((r) => r.units),
    [2, 1],
  );
  await exec(
    "reset role;update water_admin.awards set awarded='2024-04-01T05:00:00Z' where category='visit';set role authenticated",
  );
  assert.equal((await results()).board.length, 1);
  await exec(
    "reset role;update portal_roles set is_test=true where user_id='" +
      c +
      "';set role authenticated",
  );
  assert.equal((await results()).board.length, 0);
});
