import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { install } from "./field-fixture.mjs";
import { upgrade } from "./volunteer-fixture.mjs";
import { listSites } from "../lib/directory.ts";
import { classification } from "../lib/water.ts";
import { searchSites } from "../lib/search.ts";
import { createClient } from "@supabase/supabase-js";

test("upgrade in place, review physical infrastructure and recommend only current drinking water", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const id = () => crypto.randomUUID(),
    volunteer = id(),
    admin = id(),
    vs = id(),
    as = id();
  await install(db, volunteer, admin, vs);
  const exec = (q) => db.exec(q);
  const rows = async (q, args = []) => (await db.query(q, args)).rows;
  const one = async (q, args = []) =>
    Object.values((await rows("select " + q, args))[0])[0];
  await exec(`insert into public.portal_roles(user_id,role) values ('${volunteer}','volunteer'),('${admin}','admin');
insert into auth.sessions values ('${as}','${admin}',null)`);
  await upgrade(db);
  const user = async (isAdmin) =>
    exec(
      `reset role;set test.uid='${isAdmin ? admin : volunteer}';set test.sid='${isAdmin ? as : vs}';set role authenticated`,
    );
  let migrated = false,
    seq = 0;
  const submit = async (
    status,
    potable,
    {
      business = false,
      target = null,
      unsafe = false,
      free = true,
      photo = true,
      basis,
    } = {},
  ) => {
    const inspection = id(),
      token = id(),
      path = volunteer + "/" + token + ".jpg",
      number = ++seq;
    const kind = business ? "business" : "fountain";
    const lat = number / 100;
    if (!business && photo) {
      await exec(`reset role;
 insert into storage.objects(bucket_id,name,metadata) values ('field-evidence','${path}','{"size":100}');
 insert into water_admin.evidence(id,actor,session_id,reserved,bytes,phase) values ('${token}','${volunteer}','${vs}',now(),100,'reserved');
 select public.seal_inspection_photo('${token}','${volunteer}',repeat(md5('${token}'),2))`);
    }
    await user(false);
    await rows(
      `insert into public.submissions(id,kind,name,address,latitude,longitude,measured_latitude,measured_longitude,
 measured_at,measured_accuracy_m,gps_accuracy_m,photo_paths,access_instructions,operating_hours,accessibility,
 operational_status,potable_water_confirmed,free_without_purchase,business_participation_confirmed,reinspection_of${migrated ? ",nonpotable" : ""}${basis ? ",seasonal_basis,inspection_notes" : ""})
 values ($1,$2,$3,'TEST ONLY',$4::numeric,0,$4::numeric,0,now(),7,7,$5,'test','unknown','unknown',$6,$7,$8,$9,$10${migrated ? ",$11" : ""}${basis ? ",$12,'Isolated observation'" : ""})`,
      [
        inspection,
        kind,
        "TEST ONLY " + number,
        lat,
        business || !photo ? [] : [path],
        status,
        potable,
        free,
        business,
        target,
        ...(migrated ? [unsafe] : []),
        ...(basis ? [basis] : []),
      ],
    );
    return {
      inspection,
      action: target ? "reinspect" : "approve",
      input: {
        latitude: lat,
        longitude: 0,
        geography: "Isolated fixture",
        method: "Test",
        notes: "Test only",
        confirmed: true,
        operational_status: status,
        potable,
        potability: potable ? undefined : unsafe ? "nonpotable" : "unknown",
        free: true,
        fresh_photo: true,
        revision: 1,
        participation: true,
      },
    };
  };
  const review = (v, overrides = {}) =>
    one("public.admin_review($1,$2,$3)", [
      v.inspection,
      v.action,
      JSON.stringify({ ...v.input, ...overrides }),
    ]);
  const manage = (site, revision, action, input = {}) =>
    one("public.admin_manage($1,$2,$3,$4)", [
      site,
      revision,
      action,
      JSON.stringify({ notes: "Isolated test", geography: "Test", ...input }),
    ]);
  const impact = () => one("public.water_impact()");
  const legacy = await submit("unknown", false, { free: false });
  const access = {
    public_access: true,
    access_evidence: "Reviewed free entry evidence",
  };
  const before = await submit("working", true);
  await user(true);
  const existing = await review(before);
  await exec("reset role");
  await exec(
    await readFile(
      "supabase/migrations/20261230000800_infrastructure_classification.sql",
      "utf8",
    ),
  );
  migrated = true;
  await user(false);
  await assert.rejects(review(legacy), { code: "42501" });
  await assert.rejects(one("public_access_review from submissions"), {
    code: "42501",
  });
  await assert.rejects(one("count(*) from public.water_infrastructure_v2()"), {
    code: "42501",
  });
  await assert.rejects(
    one("water_admin.admin_review($1,'approve','{}')", [legacy.inspection]),
    { code: "42501" },
  );
  await assert.rejects(submit("unknown", false, { photo: false }));
  await assert.rejects(submit("working", true, { unsafe: true }), {
    code: "23514",
  });
  const business = await submit("working", false, { business: true });
  const paidBusiness = await submit("working", true, {
    business: true,
    free: false,
  });
  const paid = await submit("working", false, { free: false });
  const dry = await submit("broken", false);
  const winter = await submit("seasonal_unavailable", false);
  const suspected = await submit("seasonal_unavailable", true);
  const unsafe = await submit("working", false, { unsafe: true });
  const working = await submit("working", true);
  const uncertain = await submit("working", false);
  const duplicate = await submit("unknown", false);
  const missing = await submit("unknown", false);
  await exec("reset role");
  await rows(
    "update storage.objects set metadata='{}' where name in (select path from water_admin.evidence where submission_id=$1)",
    [missing.inspection],
  );
  await user(true);
  assert.equal(
    await one("public.admin_detail($1,false)->>'status'", [legacy.inspection]),
    "pending",
  );
  await assert.rejects(review(business), { code: "22023" });
  await assert.rejects(review(paidBusiness, access), { code: "22023" });
  await assert.rejects(review(paid), { code: "22023" });
  for (const evidence of [
    {},
    { public_access: true },
    { access_evidence: "text" },
    { ...access, access_evidence: "   " },
    { ...access, public_access: "true" },
  ]) {
    await assert.rejects(review(legacy, evidence), { code: "22023" });
  }
  await assert.rejects(review(legacy, { ...access, method: "" }), {
    code: "22023",
  });
  await assert.rejects(review(legacy, { ...access, geography: null }), {
    code: "22023",
  });
  await assert.rejects(review(legacy, { ...access, potability: "confirmed" }), {
    code: "22023",
  });
  await assert.rejects(review(unsafe, { potability: "unknown" }), {
    code: "22023",
  });
  const target = await review(legacy, access);
  const original = await one("public.admin_detail($1,false)", [
    legacy.inspection,
  ]);
  assert.equal(original.free_without_purchase, false);
  assert.equal(original.public_access_review, access.access_evidence);
  assert.equal(original.reviewed_by, admin);
  const approved = await one("public.admin_detail($1,true)", [target]);
  assert.equal(approved.free_without_purchase, true);
  assert.equal(approved.potable_water_confirmed, false);
  await assert.rejects(review(missing), { code: "22023" });
  await assert.rejects(review(duplicate, { latitude: legacy.input.latitude }), {
    code: "PT422",
  });
  await assert.rejects(review(legacy), { code: "PT409" });
  await review(dry);
  await review(winter, { seasonal_confirmed: true });
  await review(suspected);
  const danger = await review(unsafe);
  const water = await review(working);
  await review(uncertain);
  assert.equal(
    (await one("public.admin_dashboard('seasonal',0)")).counts.seasonal,
    1,
  );
  await exec("reset role");
  assert.equal(await one("sum(units)::int from water_admin.awards"), 16);
  await exec("set role anon");
  await assert.rejects(one("photo_paths from water_locations"), {
    code: "42501",
  });
  await assert.rejects(one("nonpotable from submissions"), { code: "42501" });
  await assert.rejects(review(working), { code: "42501" });
  // Exact Phase 8B PostgREST projection. Old clients sort every returned site.
  const legacyRows = () =>
    rows(
      "select id,kind,name,address,access_instructions,operating_hours,accessibility,latitude,longitude,gps_accuracy_m,field_verified,free_without_purchase,verified_at,operational_status,potable_water_confirmed,reinspection_interval_days from public.water_locations order by latitude",
    );
  assert.deepEqual(
    (await legacyRows()).map((s) => s.id),
    [existing, water],
  );
  assert.equal(
    await one("count(*)::int from public.water_infrastructure_v2()"),
    8,
  );
  await assert.rejects(
    one("public_access_review from public.water_infrastructure_v2()"),
    { code: "42703" },
  );
  await assert.rejects(
    one("photo_paths from public.water_infrastructure_v2()"),
    { code: "42703" },
  );
  const initial = await impact();
  assert.deepEqual(
    [
      initial.sources,
      initial.available,
      initial.working,
      initial.broken,
      initial.seasonal,
      initial.unknown,
      initial.overdue,
    ],
    [8, 2, 2, 1, 1, 4, 0],
  );
  // Exercise the real public projection with PostgreSQL column privileges and RLS.
  const directory = () =>
    listSites(
      createClient("https://example.invalid", "fixture", {
        global: {
          fetch: async (url) => {
            assert.equal(
              new URL(url).pathname,
              "/rest/v1/rpc/water_infrastructure_v2",
            );
            const params = new URL(url).searchParams;
            if (params.has("id")) return Response.json([]);
            const data = await rows(
              "select " +
                params.get("select") +
                " from public.water_infrastructure_v2() order by id",
            );
            return Response.json(
              data.map((r) => ({
                ...r,
                latitude: Number(r.latitude),
                longitude: Number(r.longitude),
                gps_accuracy_m: Number(r.gps_accuracy_m),
              })),
            );
          },
        },
      }),
    );
  const sites = await directory();
  assert.equal(sites.length, 8);
  assert.equal(sites.find((s) => s.id === danger).nonpotable, true);
  assert.deepEqual(
    searchSites(sites, "", [0, 0]).map((s) => s.id),
    [existing, water],
  );
  for (const [status, count] of Object.entries({
    available: 2,
    unconfirmed: 4,
    seasonal: 1,
    broken: 1,
  })) {
    assert.equal(searchSites(sites, "", undefined, status).length, count);
  }
  assert.equal(
    classification(
      sites.find((s) => s.id === water),
      Date.now() + 91 * 86400000,
    ),
    "unconfirmed",
  );
  await exec(
    `reset role;update public.water_locations set verified_at=now()-interval '91 days', position_confirmed_at=now()-interval '91 days' where id='${existing}'; set role anon`,
  );
  assert.equal((await impact()).overdue, 1);
  assert.deepEqual(
    (await legacyRows()).map((s) => s.id),
    [water],
  );
  assert.equal((await impact()).unknown, 5);
  assert.deepEqual(
    searchSites(await directory(), "", [0, 0]).map((s) => s.id),
    [water],
  );

  const adminImpact = () => one("public.admin_engagement()->'impact'");
  const inconclusive = await submit("working", false, { target: danger });
  await user(true);
  await review(inconclusive);
  const warning = await one("public.admin_detail($1,true)", [danger]);
  assert.equal(warning.nonpotable, true);
  assert.equal(warning.history[0].nonpotable, true);
  assert.equal((await adminImpact()).available, 1);
  const repeat = await submit("working", true, { target });
  await user(true);
  await assert.rejects(review(repeat, { fresh_photo: false }), {
    code: "22023",
  });
  assert.equal(await review(repeat), target);
  assert.equal((await adminImpact()).available, 2);
  await manage(target, 2, "suspend");
  assert.equal((await adminImpact()).sources, 7);
  await assert.rejects(manage(target, 3, "restore"), { code: "PT412" });
  const followup = await submit("unknown", false, { target, free: false });
  await user(true);
  await assert.rejects(
    review(followup, { ...access, revision: 3, potability: null }),
    {
      code: "22023",
    },
  );
  await assert.rejects(
    review(followup, { ...access, revision: 3, free: false }),
    { code: "22023" },
  );
  assert.equal(await review(followup, { ...access, revision: 3 }), target);
  await manage(target, 4, "restore");
  assert.equal((await adminImpact()).sources, 8);
  assert.equal((await adminImpact()).available, 1);
  await assert.rejects(
    manage(target, 5, "edit", { days: 90, operational_status: "working" }),
    { code: "PT412" },
  );
  await exec("reset role");
  assert.equal(await one("sum(units)::int from water_admin.awards"), 16);
  assert.equal(
    await one(
      "count(*)::int from public.submissions where location_id=$1 and status='accepted'",
      [target],
    ),
    3,
  );
  // A complete business can publish. An unknown reinspection still cannot renew it.
  const partner = await submit("working", true, { business: true });
  await user(true);
  const businessId = await review(partner);
  const unknownBusiness = await submit("unknown", true, {
    business: true,
    target: businessId,
  });
  await user(true);
  await assert.rejects(review(unknownBusiness), { code: "22023" });
  assert.equal((await adminImpact()).available, 2);
  const edit = async (site, operational_status, days) => {
    const w = await one("public.admin_detail($1,true)", [site]);
    return manage(site, w.revision, "edit", { ...w, operational_status, days });
  };
  await edit(businessId, "broken", 90);
  await assert.rejects(edit(businessId, "working", 90), { code: "PT412" });
  await edit(water, "working", 1);
  await exec("reset role");
  await rows(
    "update public.water_locations set verified_at=now()-interval '2 days',position_confirmed_at=now()-interval '2 days' where id=$1",
    [water],
  );
  await user(true);
  await assert.rejects(edit(water, "working", 90), { code: "PT412" });
  assert.equal((await adminImpact()).available, 0);
  await exec("reset role;set role anon");
  assert.deepEqual(await legacyRows(), []);
  // Exercise 00900 in place, including outstanding inspections and old ACLs.
  const oldPending = await submit("unknown", false);
  await exec("reset role");
  await exec(
    await readFile(
      "supabase/migrations/20261230000900_field_review.sql",
      "utf8",
    ),
  );
  await assert.rejects(submit("working", false, { basis: "suspected" }), {
    code: "23514",
  });
  await assert.rejects(
    submit("seasonal_unavailable", true, {
      basis: "suspected",
      business: true,
    }),
    { code: "23514" },
  );
  const cold = await submit("seasonal_unavailable", false, {
    basis: "suspected",
  });
  const notice = await submit("seasonal_unavailable", false, {
    basis: "confirmed",
  });
  await assert.rejects(review(cold), { code: "42501" });
  await assert.rejects(
    one("water_admin.review_inspection_00800($1,'reject','{}')", [
      cold.inspection,
    ]),
    { code: "42501" },
  );
  await assert.rejects(
    rows(
      "update public.submissions set volunteer_feedback='test' where id=$1",
      [cold.inspection],
    ),
    { code: "42501" },
  );
  await user(true);
  const pending = await one("public.admin_dashboard('suspected',0)");
  assert.equal(pending.counts.suspected, 1);
  assert.equal(pending.items[0].id, cold.inspection);
  assert.ok(
    (await one("public.admin_dashboard('revisits',0)")).items.every(
      (i) => i.revisit,
    ),
  );
  const reject = { ...oldPending, action: "reject" };
  await assert.rejects(review(reject), { code: "22023" });
  await review(reject, {
    feedback: "Repeat the GPS reading.",
    notes: "Private review fixture",
  });
  assert.equal(
    await one("count(*)::int from submissions where id=$1", [
      oldPending.inspection,
    ]),
    0,
  );
  await user(false);
  assert.equal(
    await one("volunteer_feedback from submissions where id=$1", [
      oldPending.inspection,
    ]),
    "Repeat the GPS reading.",
  );
  await assert.rejects(one("review_notes from submissions"), { code: "42501" });
  await user(true);
  await assert.rejects(review(cold, { seasonal_confirmed: true }), {
    code: "22023",
  });
  const inferred = await review(cold);
  const confirmed = await review(notice, {
    seasonal_confirmed: true,
    seasonal_evidence: "Fixture notice",
  });
  const details = await one("public.admin_detail($1,true)", [inferred]);
  await assert.rejects(
    manage(inferred, 1, "edit", {
      ...details,
      days: 90,
      seasonal_confirmed: true,
    }),
    { code: "22023" },
  );
  await assert.rejects(review(cold), { code: "PT409" });
  await exec("reset role;set role anon");
  await assert.rejects(one("volunteer_feedback from submissions"), {
    code: "42501",
  });
  const after = await directory();
  assert.equal(
    classification(after.find((s) => s.id === inferred)),
    "unconfirmed",
  );
  assert.equal(
    classification(after.find((s) => s.id === confirmed)),
    "seasonal",
  );
  assert.deepEqual(await legacyRows(), []);
  assert.deepEqual(searchSites(after, "", [0, 0]), []);
  await user(false);
  await assert.rejects(manage(inferred, 1, "suspend"), { code: "42501" });
  await assert.rejects(
    one("water_admin.admin_manage($1,1,'suspend','{}')", [inferred]),
    { code: "42501" },
  );
  await user(true);
  await manage(inferred, 1, "edit", {
    ...details,
    days: 90,
    seasonal_confirmed: true,
    seasonal_evidence: "Fixture operator notice",
  });
  const changed = await one("public.admin_detail($1,true)", [inferred]);
  assert.equal(changed.seasonal_confirmed, true);
  assert.equal(changed.verified_at, details.verified_at);
  assert.match(changed.history[0].notes, /Fixture operator notice/);
  await exec("reset role");
  assert.equal(
    await one("sum(units)::int from water_admin.awards where site=$1", [
      inferred,
    ]),
    2,
  );
});
