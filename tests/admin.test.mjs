import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { install } from "./field-fixture.mjs";

// Disposable PGlite only. Synthetic coordinates deliberately outside the service area.
test("administrator review, access isolation, immutable evidence and publication lifecycle", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const volunteer = crypto.randomUUID(),
    admin = crypto.randomUUID(),
    session = crypto.randomUUID(),
    adminSession = crypto.randomUUID();
  await install(db, volunteer, admin, session);
  const sql = async (q, args = []) => (await db.query(q, args)).rows;
  const scalar = async (q, args = []) =>
    Object.values((await sql(q, args))[0])[0];
  const photo = crypto.randomUUID(),
    path = volunteer + "/" + photo + ".jpg";
  const source = crypto.randomUUID(),
    denied = crypto.randomUUID(),
    business = crypto.randomUUID();
  const as = async (uid, sid) =>
    db.exec(
      `reset role;set test.uid='${uid}';set test.sid='${sid}';set role authenticated`,
    );
  const detail = (id = source, managed = false) =>
    scalar("select public.admin_detail($1,$2)", [id, managed]);
  const stats = (filter = "pending") =>
    scalar("select public.admin_dashboard($1,0)", [filter]);
  const evidence = () => scalar("select public.admin_photo($1,1)", [source]);
  const good = {
    latitude: 0.0001,
    longitude: 0.0002,
    notes: "Isolated test",
    geography: "Test screen only",
    method: "Test measurement",
    confirmed: true,
  };
  const review = (id = source, action = "approve", input = good) =>
    scalar("select public.admin_review($1,$2,$3)", [
      id,
      action,
      JSON.stringify(input),
    ]);
  const manage = (id, revision, action, input = good) =>
    scalar("select public.admin_manage($1,$2,$3,$4)", [
      id,
      revision,
      action,
      JSON.stringify(input),
    ]);
  const forbidden = (promise) => assert.rejects(promise, { code: "42501" });
  await db.exec(`insert into public.portal_roles(user_id,role) values ('${volunteer}','volunteer'),('${admin}','admin');
 insert into auth.sessions values ('${adminSession}','${admin}',null);
 insert into storage.objects(bucket_id,name,metadata) values ('field-evidence','${path}','{"size":100}');
 insert into water_admin.evidence(id,actor,session_id,reserved,bytes,phase) values ('${photo}','${volunteer}','${session}',now(),100,'reserved');
 select public.seal_inspection_photo('${photo}','${volunteer}',repeat('a',64));
 set role anon`);
  await forbidden(detail());
  await forbidden(evidence());
  await forbidden(stats());
  await forbidden(review());
  await as(volunteer, session);
  const submit = (
    id,
    kind,
    potable,
    target = null,
    photos = [path],
    name = "TEST ONLY",
  ) =>
    sql(
      `insert into public.submissions(id,kind,name,address,latitude,longitude,measured_latitude,measured_longitude,
 measured_at,measured_accuracy_m,gps_accuracy_m,photo_paths,access_instructions,operating_hours,accessibility,
 operational_status,potable_water_confirmed,free_without_purchase,business_participation_confirmed,reinspection_of)
 values ($1,$2,$7,'TEST ONLY',0.001,0.002,0,0,now(),7.12345,7.123,$3,'test','unknown','unknown','working',$4,true,$5,$6)`,
      [
        id,
        kind,
        kind === "fountain" ? photos : [],
        potable,
        kind === "business",
        target,
        name,
      ],
    );
  await submit(source, "fountain", true);
  await submit(denied, "business", false);
  await submit(business, "business", true);
  await db.exec("reset role");
  await sql("update public.submissions set measured_at=now()-interval '2 hours' where id=$1",[source]);
  await assert.rejects(sql("update public.submissions set measured_at=now()+interval '6 minutes' where id=$1",[business]),{code:"23514"});
  await sql("update public.submissions set measured_at=now()+interval '2 minutes' where id=$1",[business]);
  await db.exec("set role authenticated");
  await forbidden(detail());
  await forbidden(evidence());
  await forbidden(stats());
  await forbidden(review());
  await forbidden(manage(source, 1, "suspend"));
  await forbidden(
    sql("select public.seal_inspection_photo($1,$2,$3)", [
      photo,
      volunteer,
      "a".repeat(64),
    ]),
  );
  await forbidden(sql("update public.portal_roles set role='admin'"));
  await as(admin, adminSession);
  await forbidden(sql("update public.submissions set status='accepted'"));
  await forbidden(sql("insert into public.water_locations default values"));
  assert.equal((await stats()).counts.pending, 3);
  assert.equal((await stats()).items.length, 3);
  const original = await detail();
  assert.equal(original.photo_count, 1);
  assert.equal(JSON.stringify(original).includes(path), false);
  assert.equal(await evidence(), path);
  assert.equal(await scalar("select public.admin_photo($1,2)", [source]), null);
  assert.deepEqual(await sql("select name from storage.objects"), []);
  await assert.rejects(review(denied), /Incomplete/);
  await assert.rejects(review(denied, "reject", { notes: " " }), /explanation/);
  await review(denied, "reject", { notes: "Not confirmed" });
  assert.equal((await detail(denied)).reviewed_by, admin);
  assert.equal((await detail(denied)).status, "rejected");
  await assert.rejects(review(denied), { code: "PT409" });
  for (const change of [
    { geography: " " },
    { confirmed: false },
    { method: "" },
    { latitude: 91 },
    { latitude: null },
    { longitude: null },
    { confirmed: null },
    { notes: null },
    { geography: null },
  ])
    await assert.rejects(review(source, "approve", { ...good, ...change }));
  assert.equal((await detail()).status, "pending");
  assert.equal((await stats()).counts.published, 0);
  // Force an error after the location INSERT to verify that both writes and logs roll back.
  await db.exec(
    "reset role;alter table public.submissions add constraint test_rollback check(status<>'accepted');set role authenticated",
  );
  await assert.rejects(review(), /test_rollback/);
  assert.equal((await stats()).counts.published, 0);
  await db.exec(
    "reset role;alter table public.submissions drop constraint test_rollback;set role authenticated",
  );
  const site = await review();
  const after = await detail();
  for (const k of [
    "latitude",
    "longitude",
    "measured_latitude",
    "measured_longitude",
    "measured_accuracy_m",
    "submitted_by",
    "measured_at",
  ])
    assert.equal(after[k], original[k]);
  assert.equal(after.location_id, site);
  assert.equal(after.status, "accepted");
  assert.equal(after.reviewed_by, admin);
  await assert.rejects(review(), { code: "PT409" });
  const item = () => detail(site, true);
  const first = await item();
  assert.equal(first.verified_at, original.measured_at);
  assert.equal(first.position_confirmed_at, original.measured_at);
  assert.ok(Date.parse(after.reviewed_at)>Date.parse(first.verified_at));
  assert.equal(Date.parse(first.due)-Date.parse(first.verified_at),90*86400000);
  assert.equal(first.latitude, good.latitude);
  assert.equal(first.gps_accuracy_m, 7.123);
  assert.equal(first.history.length, 1);
  assert.equal(first.history[0].actor, admin);
  assert.equal(first.overdue, false);
  await db.exec("set role anon");
  assert.equal(await scalar("select id from public.water_locations"), site);
  await forbidden(sql("select admin_notes from public.water_locations"));
  await db.exec("set role authenticated");
  const edit = {
    ...first,
    days: 10,
    notes: "Status report",
    operational_status: "broken",
  };
  await db.exec("reset role");
  for (const value of [
    "reinspection_interval_days=91",
    "reinspection_interval_days=null",
    "gps_accuracy_m=null",
    "latitude=null",
    "longitude=null",
    "photo_paths=null",
    "photo_paths=array[null]::text[]",
  ]) {
    await assert.rejects(
      sql("update public.water_locations set " + value + " where id=$1", [
        site,
      ]),
    );
  }
  await db.exec("set role authenticated");
  for (const change of [
    { days: null },
    { days: 0 },
    { days: 91 },
    { days: 3650 },
    { name: "Different source" },
    { address: "Another street" },
    { operational_status: null },
  ]) {
    await assert.rejects(manage(site, 1, "edit", { ...edit, ...change }));
  }
  edit.name = "Test  Only";
  await manage(site, 1, "edit", edit);
  assert.equal((await item()).verified_at, first.verified_at);
  assert.equal((await stats("broken")).counts.broken, 1);
  await assert.rejects(manage(site, 1, "suspend"), { code: "PT409" });
  await manage(site, 2, "suspend");
  await db.exec("set role anon");
  assert.deepEqual(await sql("select id from public.water_locations"), []);
  await db.exec("set role authenticated");
  await assert.rejects(
    manage(site, 3, "restore", { notes: "missing geography" }),
  );
  await assert.rejects(manage(site, 3, "restore"), { code: "PT412" });
  await assert.rejects(manage(site, 3, "verify"), /Invalid management/);
  await db.exec(
    "reset role; update public.water_locations set verified_at=now()-interval '11 days',position_confirmed_at=now()-interval '11 days';set role authenticated",
  );
  assert.equal((await stats("overdue")).items.length, 1);
  assert.equal((await item()).overdue, true);
  const fresh = async (digest, age = "0 days") => {
    const id = crypto.randomUUID(),
      file = crypto.randomUUID(),
      object = volunteer + "/" + file + ".jpg";
    await db.exec("reset role");
    await sql(
      "insert into storage.objects(bucket_id,name,metadata) values ('field-evidence',$1,'{\"size\":100}')",
      [object],
    );
    await sql(
      "insert into water_admin.evidence(id,actor,session_id,reserved,bytes,phase) values ($1,$2,$3,now(),100,'reserved')",
      [file, volunteer, session],
    );
    await scalar("select public.seal_inspection_photo($1,$2,$3)", [
      file,
      volunteer,
      digest.repeat(64),
    ]);
    await sql(
      "update water_admin.evidence set reserved=reserved-$1::interval where id=$2",
      [age, file],
    );
    await as(volunteer, session);
    await submit(id, "fountain", true, site, [object], "RENEWED TEST");
    await as(admin, adminSession);
    return id;
  };
  const renewal = {
    ...good,
    latitude: 0.0003,
    revision: 3,
    potable: true,
    free: true,
    operational_status: "working",
    fresh_photo: true,
  };
  await as(volunteer, session);
  for (const photos of [[], [null], [path]])
    await assert.rejects(
      submit(crypto.randomUUID(), "fountain", true, site, photos),
    );
  await assert.rejects(
    review(await fresh("a"), "reinspect", renewal),
    /Fresh fountain/,
  );
  await assert.rejects(
    review(await fresh("b", "2 days"), "reinspect", renewal),
    /Fresh fountain/,
  );
  const visit = await fresh("c");
  await assert.rejects(review(visit, "approve", renewal));
  for (const key of [
    "confirmed",
    "potable",
    "free",
    "operational_status",
    "fresh_photo",
    "method",
    "revision",
    "latitude",
    "longitude",
  ]) {
    await assert.rejects(
      review(visit, "reinspect", { ...renewal, [key]: null }),
    );
  }
  await assert.rejects(
    review(visit, "reinspect", { ...renewal, operational_status: "broken" }),
  );
  assert.equal(await review(visit, "reinspect", renewal), site);
  const verified = await item();
  assert.equal(verified.verified_at,(await detail(visit)).measured_at);
  assert.equal(verified.position_confirmed_at,verified.verified_at);
  assert.equal(verified.latitude, 0.0003);
  assert.equal(verified.gps_accuracy_m, first.gps_accuracy_m);
  assert.equal(verified.overdue, false);
  assert.equal(verified.history[0].action, "reinspect");
  assert.equal(verified.name, "RENEWED TEST");
  assert.equal(verified.latest_inspection, visit);
  assert.equal(verified.source_inspection, source);
  assert.equal(verified.is_public, false);
  assert.notEqual(
    await scalar("select public.admin_photo($1,1)", [visit]),
    path,
  );
  await db.exec(
    "reset role;update public.water_locations set suspended_at=now()-interval '12 days',verified_at=now()-interval '11 days',position_confirmed_at=now()-interval '11 days';set role authenticated",
  );
  await assert.rejects(manage(site, 4, "restore"), { code: "PT412" });
  await db.exec(
    "reset role;update public.water_locations set verified_at=now(),position_confirmed_at=now(),operational_status='broken';set role authenticated",
  );
  await assert.rejects(manage(site, 4, "restore"), { code: "PT412" });
  await db.exec(
    "reset role;update public.water_locations set operational_status='working';update storage.objects set metadata='{}';set role authenticated",
  );
  await assert.rejects(manage(site, 4, "restore"), /Missing verified evidence/);
  await db.exec(
    `reset role;update storage.objects set metadata='{"size":100}';set role authenticated`,
  );
  await manage(site, 4, "restore");
  assert.equal((await item()).is_public, true);
  assert.equal(verified.history[0].notes, good.notes);
  const shop = await review(business, "approve", { ...good, method: "" });
  assert.equal((await detail(shop,true)).verified_at,(await detail(business)).reviewed_at);
  const next = crypto.randomUUID();
  await as(volunteer, session);
  await submit(next, "business", true, shop);
  await as(admin, adminSession);
  await assert.rejects(
    review(next, "reinspect", { ...renewal, revision: 1 }),
    /explicit confirmations/,
  );
  await review(next, "reinspect", {
    ...renewal,
    revision: 1,
    participation: true,
  });
  assert.equal((await stats()).counts.published, 2);
  await db.exec(
    "reset role;update public.portal_roles set revoked_at=now() where role='admin';set role authenticated",
  );
  await forbidden(evidence());
  await forbidden(item());
  await forbidden(stats());
  await forbidden(manage(site, 5, "suspend"));
});
