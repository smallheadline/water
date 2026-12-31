import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { install } from "./field-fixture.mjs";
import { progression } from "../lib/progress.ts";
import { miles, searchSites } from "../lib/search.ts";
import { geocoder } from "../lib/geocode.ts";
test("search stays local, distances use straight lines and external lookup is bounded and cached", async () => {
  const near = {
    coordinates: [0, 1],
    kind: "business",
    operationalStatus: "working",
    classification: "available",
    freeWithoutPurchase: true,
    potableWaterConfirmed: true,
    verifiedAt: new Date().toISOString(),
    dueAt: new Date(Date.now() + 86400000).toISOString(),
    name: "A",
    address: "One Street",
    directions: "by bridge",
  };
  const far = { ...near, coordinates: [0, 2], name: "Other" };
  assert.deepEqual(searchSites([far, near], "street Bridge", [0, 0]), [
    near,
    far,
  ]);
  assert.deepEqual(searchSites([far, near], "Other one"), [far]);
  assert.deepEqual(searchSites([near], "absent"), []);
  assert.ok(Math.abs(miles([0, 0], near.coordinates) - 69.1) < 0.1);
  const lookup = geocoder();
  let count = 0;
  const run = (q) =>
    lookup(q, "https://example.invalid/api/", async (url, options) => {
      count++;
      assert.ok(url.searchParams.get("q").includes("Fort Smith"));
      assert.deepEqual(Object.keys(options.headers), ["User-Agent"]);
      return Response.json({
        features: [
          {
            properties: { name: "Mock" },
            geometry: { coordinates: [-94.42, 35.37] },
          },
        ],
      });
    });
  assert.equal((await run("35.3781,-94.1112 gps")).status, 400);
  assert.equal((await run("Bridge")).places[0].label, "Mock");
  assert.equal((await run(" bridge ")).status, 200);
  assert.equal((await run("Something else")).status, 429);
  assert.equal(count, 1);
});
test("all levels, badges, half points and loss of eligibility", () => {
  for (const [index, n] of [0, 5, 15, 30, 50, 100].entries())
    assert.equal(progression(Array(n).fill("business")).level, index + 1);
  const credits = [
    "fountain",
    ...Array(97).fill("business"),
    ...Array(5).fill("visit"),
  ];
  assert.equal(progression(credits).badges.length, 7);
  assert.equal(progression(credits).points, 100.5);
  assert.equal(progression(credits.slice(1)).badges.length, 5);
});
test("membership, privacy, registration, due vs early visits, reports and audited reversals", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const id = () => crypto.randomUUID(),
    a = id(),
    b = id(),
    sa = id(),
    sb = id();
  await install(db, a, b, sa);
  const exec = (q) => db.exec(q);
  const scalar = async (q, args = []) =>
    Object.values((await db.query("select " + q, args)).rows[0])[0];
  const as = (admin) =>
    exec(
      "reset role;set role authenticated;set test.uid='" +
        (admin ? b : a) +
        "';set test.sid='" +
        (admin ? sb : sa) +
        "'",
    );
  const forbidden = (p) => assert.rejects(p, { code: "42501" });
  await exec(
    "insert into auth.sessions values ('" +
      sb +
      "','" +
      b +
      "',null);insert into portal_roles(user_id,role) values ('" +
      a +
      "','volunteer'),('" +
      b +
      "','admin'); set role anon",
  );
  const summary = (period = "all") => scalar("volunteer_summary($1)", [period]);
  const profile = (h, listed = true) =>
    scalar("save_profile($1,'drop',$2)", [h, listed]);
  const admin = () => scalar("admin_engagement()");
  const designate = (name, flag, reason = "Confirmed by SQL operator") =>
    scalar("water_admin.designate_test_account($1,$2,$3,$4)", [
      a,
      name,
      flag,
      reason,
    ]);
  const moderate = (target, action) =>
    scalar("moderate($1,$2,'Documented reason')", [target, action]);
  await forbidden(summary());
  await forbidden(profile("Example"));
  await forbidden(admin());
  await as(false);
  await forbidden(admin());
  await forbidden(moderate(a, "reverse"));
  await forbidden(exec("select * from water_admin.awards"));
  await forbidden(
    exec("update portal_roles set is_test=true where user_id=auth.uid()"),
  );
  for (const bad of [
    "ab",
    "0user",
    "Name!",
    "Admin",
    "staff",
    "fssp",
    "a".repeat(21),
  ])
    await assert.rejects(profile(bad));
  await profile("Zephyr", false);
  assert.equal((await summary()).board.length, 0);
  await profile("Zephyr");
  await as(true);
  await forbidden(designate("Zephyr", true));
  await assert.rejects(profile("zEPHYR"), { code: "23505" });
  await profile("Alpha");
  assert.deepEqual(
    (await summary()).board.map((r) => r.username),
    ["Alpha", "Zephyr"],
  );
  const submit = async (site = null, condition = "working") => {
    await as(false);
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
  assert.equal((await admin()).ledger.length, 0);
  const site = await review(first);
  await assert.rejects(review(first), { code: "PT409" });
  const duplicate = await submit();
  const override = {
    distinct_site: true,
    distinct_reason: "Separate fixture with independent access",
  };
  await assert.rejects(review(duplicate), /duplicate location/);
  for (const reason of [null, {}, false, "  "])
    await assert.rejects(
      review(duplicate, null, { distinct_site: true, distinct_reason: reason }),
    );
  await assert.rejects(
    review(duplicate, null, { ...override, confirmed: false }),
    /Incomplete/,
  );
  await as(false);
  await forbidden(review(duplicate, null, override));
  await as(true);
  // Roll back the synthetic override so later credit checks remain independent.
  await exec("begin");
  const distinct = await review(duplicate, null, {
    ...override,
    latitude: 0.00001,
  });
  await exec("savepoint retry");
  await assert.rejects(review(duplicate, null, override), { code: "PT409" });
  await exec("rollback to retry");
  assert.equal((await admin()).ledger.length, 2);
  await exec("reset role");
  const audit = await scalar(
    "to_jsonb(o) from water_admin.duplicate_overrides o",
  );
  assert.deepEqual(audit.matches, [site]);
  assert.equal(audit.site, distinct);
  assert.equal(audit.inspection, duplicate);
  assert.equal(audit.reviewer, b);
  assert.equal(audit.justification, override.distinct_reason);
  await exec("rollback");
  await forbidden(exec("select * from water_admin.duplicate_overrides"));
  assert.equal((await admin()).ledger.length, 1);
  await review(await submit(site), 1, { material: true });
  assert.equal((await admin()).ledger.length, 1);
  await exec(
    "reset role;update water_locations set position_confirmed_at=now()-interval '91 days',verified_at=now()-interval '91 days' where id='" +
      site +
      "';set role anon",
  );
  assert.equal((await scalar("water_impact()")).sources, 0);
  assert.equal((await scalar("water_impact()")).overdue, 1);
  assert.equal(await scalar("count(*)::int from water_locations"), 1);
  const due = await submit(site);
  await review(due, 2);
  await review(await submit(site, "broken"), 3, {
    operational_status: "broken",
    material: true,
  });
  assert.equal((await admin()).ledger.length, 2);
  for (const range of ["all", "week", "month"]) {
    const board = (await summary(range)).board;
    assert.equal(board[0].username, "Zephyr");
    assert.equal(board[0].units, 3);
    assert.equal(board[0].visits, 1);
    assert.deepEqual(Object.keys(board[0]).sort(), [
      "avatar",
      "businesses",
      "fountains",
      "me",
      "rank",
      "units",
      "username",
      "visits",
    ]);
  }
  await exec(
    "reset role;update water_admin.awards set awarded=now()-interval '2 months' where category='business';set role authenticated",
  );
  assert.equal((await summary("week")).board[0].units, 1);
  assert.equal((await summary("month")).board[0].units, 1);
  assert.equal((await summary()).board[0].units, 3);
  await exec("reset role;set role anon");
  for (const [status, metric] of [
    ["working", "working"],
    ["seasonal_unavailable", "seasonal"],
    ["unknown", "unknown"],
    ["broken", "broken"],
  ]) {
    await exec(
      "reset role;update water_locations set operational_status='" +
        status +
        "' where id='" +
        site +
        "';set role anon",
    );
    const impact = await scalar("water_impact()");
    assert.equal(impact.sources, 1);
    assert.equal(impact.businesses, 1);
    assert.equal(impact[metric], 1);
    assert.equal(impact.working, status === "working" ? 1 : 0);
    assert.equal(
      impact.working + impact.broken + impact.seasonal + impact.unknown,
      1,
    );
  }
  const report = () => scalar("report_problem($1,'Water unavailable')", [site]);
  await report();
  await assert.rejects(report(), { code: "PT429" });
  await assert.rejects(scalar("report_problem($1,'Access changed')", [site]), {
    code: "PT429",
  });
  await exec(
    "reset role;update status_reports set created_at=now()-interval '2 hours' where location_id='" +
      site +
      "';set role anon",
  );
  await assert.rejects(report(), { code: "PT429" });
  await forbidden(exec("select * from status_reports"));
  assert.equal(
    await scalar("operational_status from water_locations"),
    "broken",
  );
  assert.equal((await scalar("water_impact()")).contributors, 1);
  await as(true);
  const reports = (await admin()).reports;
  await moderate(reports[0].id, "dismiss");
  assert.equal((await admin()).reports.length, 0);
  await moderate(first, "reverse");
  assert.equal(
    (await admin()).ledger.find((l) => l.inspection === first).reversed_by,
    "Alpha",
  );
  await assert.rejects(moderate(first, "reverse"));
  assert.equal((await summary()).board[0].units, 1);
  await moderate(
    (await admin()).members.find((m) => m.handle === "Zephyr").assignment,
    "reset",
  );
  assert.equal((await summary()).board.length, 1);
  await as(false);
  await assert.rejects(profile("zephyr"));
  await profile("Nimbus");
  assert.deepEqual((await summary()).milestones, ["visit"]);
  await exec("reset role");
  await assert.rejects(designate("Wrong", true));
  await assert.rejects(designate("Nimbus", true, " "));
  await designate("Nimbus", true);
  assert.equal(
    await scalar("count(*)::int from water_admin.test_designations"),
    1,
  );
  await exec("set role anon");
  assert.equal(await scalar("count(*)::int from water_locations"), 0);
  assert.equal((await scalar("water_impact()")).sources, 0);
  await assert.rejects(report(), { code: "22023" });
  await as(false);
  assert.equal((await summary()).rank, null);
  assert.deepEqual((await summary()).milestones, []);
  await as(true);
  await assert.rejects(
    review(duplicate, null, override),
    /Reject test inspections/,
  );
  await exec("reset role");
  await designate("Nimbus", false);
  await as(false);
  await exec(
    "reset role;update portal_roles set revoked_at=now() where role='volunteer';set role authenticated",
  );
  await forbidden(summary());
  await as(true);
  assert.equal((await summary()).board.length, 1);
});
