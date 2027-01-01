import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { PGlite } from "@electric-sql/pglite";
import { install } from "./field-fixture.mjs";
import { upgrade } from "./volunteer-fixture.mjs";
import { applyPhase, firstInsert } from "./phase9-fixture.mjs";
import { sanitizePortrait, maxPortrait } from "../lib/portrait.ts";

test("9C raster content, metadata stripping, pixel and size limits", async () => {
  const image = sharp({
    create: { width: 800, height: 440, channels: 3, background: "blue" },
  });
  for (const format of ["png", "webp", "jpeg"]) {
    const bytes = await image
      .clone()
      .withMetadata()
      .toFormat(format)
      .toBuffer();
    const out = await sanitizePortrait(bytes, "image/" + format);
    const info = await sharp(out).metadata();
    assert.equal(info.width, 256);
    assert.equal(info.height, 256);
    assert.equal(info.format, "webp");
    assert.ok(!info.exif && !info.icc && !info.xmp && out.length < 102400);
    await assert.rejects(
      sanitizePortrait(bytes.subarray(0, 30), "image/" + format),
    );
    await assert.rejects(sanitizePortrait(bytes, "image/svg+xml"));
  }
  for (const invalid of [
    Buffer.from("<svg onload='alert()'/>"),
    Buffer.from("MZ invalid executable"),
    Buffer.alloc(maxPortrait + 1),
    await sharp({
      create: { width: 11000, height: 2, channels: 3, background: "black" },
    })
      .png()
      .toBuffer(),
  ])
    await assert.rejects(sanitizePortrait(invalid, "image/png"));
});
test("9B and 9C moderation, publication, snapshots, privacy, storage isolation and revocation", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const id = () => crypto.randomUUID(),
    v = id(),
    a = id(),
    other = id(),
    vs = id(),
    as = id(),
    os = id();
  await install(db, v, a, vs);
  const exec = (q) => db.exec(q);
  const one = async (q, args = []) =>
    Object.values((await db.query(q, args)).rows[0])[0];
  await exec(`insert into auth.users(id) values ('${other}');
 insert into public.portal_roles(user_id,role) values ('${a}','admin'),('${v}','volunteer'),('${other}','volunteer');
 insert into auth.sessions values ('${as}','${a}',null),('${os}','${other}',null)`);
  await upgrade(db);
  await applyPhase(db);
  const user = (uid, sid) =>
    exec(
      `reset role;set test.uid='${uid}';set test.sid='${sid}';set role authenticated`,
    );
  const admin = () => user(a, as),
    volunteer = () => user(v, vs),
    viewer = () => user(other, os);
  const manage = (op, uid = v, confirm = true) =>
    one("select public.manage_member($1,$2,'Test audit only',$3)", [
      uid,
      op,
      confirm,
    ]);
  const name = (h, listed = true) =>
    one("select public.save_profile($1,'river',$2)", [h, listed]);
  assert.equal(
    await one("select water_admin.fold_handle('Ａ_0_1_2_3_4_5_6_7_8_9__Z')"),
    "aoi2eas6tbgz",
  );
  const read = () => one("select public.management_records()");
  await volunteer();
  await assert.rejects(manage("ban"));
  await assert.rejects(read());
  await assert.rejects(
    one("select public.management_records('history',1,'','','',$1)", [other]),
  );
  await assert.rejects(one("select public.picture_usage()"));
  await assert.rejects(
    one("select public.picture_capacity(4000,'fixture',true)"),
  );
  await assert.rejects(
    exec("update water_admin.picture_budget set capacity=4000"),
  );
  await assert.rejects(manage("provisional"));
  await assert.rejects(
    exec("select public.word_policy('bad','block','test',true)"),
  );
  for (const h of [
    "f__u__c__k",
    "F_u_C_k",
    "m13rd4",
    "p_e_n_d_3_j_0",
    "Team_c4br0n99",
    "Bull_5hit",
    "Fuuuuucker",
    "B_1_T_C_H",
    "A_R_W_A_T_E_R",
    "Rider_staff_team",
    "X_a_d_m_1_n_22",
    "O_ff1c1al",
    "F55P",
    "Ａｄｍｉｎ",
    "A_d_m_1_n",
    "Sh1t22",
    "aDm1n",
    "ＡＲＷａｔｅｒ",
    "f_s_s_p",
    "s_u_p_p_0_r_t",
    "user_b_itch",
  ])
    await assert.rejects(name(h), undefined, h);
  for (const h of [
    "Scunthorpe",
    "Dickinson",
    "Cockburn",
    "Classmate",
    "Passage",
    "Computadora",
    "Mariposa",
    "Walker",
  ])
    await name(h);
  await viewer();
  await assert.rejects(name("W4lk3r"));
  await name("Second");
  await admin();
  await assert.rejects(manage("ban", a));
  await assert.rejects(manage("ban", v, false));
  const policy = (mode) =>
    one("select public.word_policy('drift',$1,'fixture',true)", [mode]);
  await policy("block");
  await volunteer();
  await assert.rejects(name("Drift"));
  await admin();
  await policy("allow");
  await viewer();
  await assert.rejects(name("blue_drift"));
  await volunteer();
  await name("Drift");
  const inspection = await one(firstInsert);
  const review = (i, extra = {}) =>
    one("select public.admin_review($1,'approve',$2)", [
      i,
      JSON.stringify({
        notes: "Test only",
        geography: "Test only",
        latitude: 0,
        longitude: 0,
        confirmed: true,
        operational_status: "working",
        potable: true,
        free: true,
        participation: true,
        ...extra,
      }),
    ]);
  await admin();
  const site = await review(inspection);
  const action = (op, n, confirm = "confirm") =>
    one("select public.manage_site($1,$2,$3,'fixture reason',$4)", [
      site,
      n,
      op,
      confirm,
    ]);
  const published = async () => {
    await exec("reset role;set role anon");
    return one("select count(*)::int from public.water_infrastructure_v2()");
  };
  assert.equal(await published(), 1);
  await volunteer();
  await assert.rejects(action("remove", 1));
  await admin();
  await assert.rejects(action("remove", 1, ""));
  await action("unpublish", 1);
  assert.equal(await published(), 0);
  await admin();
  await action("block", 2);
  assert.equal((await read()).locations[0].status, "blocked");
  await volunteer();
  await assert.rejects(one(firstInsert), /Blocked/);
  await one(
    firstInsert.replace("'TEST ONLY','TEST ONLY'", "'DIFFERENT','TEST ONLY'"),
  );
  await admin();
  await volunteer();
  const nearby = await one(
    firstInsert.replace(
      "'TEST ONLY','TEST ONLY',0,0,0,0",
      "'NEIGHBOR','TEST ONLY',0.00014,0,0.00014,0",
    ),
  );
  await assert.rejects(one("select public.admin_detail($1,false)", [nearby]));
  await admin();
  const detail = await one("select public.admin_detail($1,false)", [nearby]);
  assert.equal(detail.nearby_blocks[0].id, site);
  assert.equal(detail.nearby_blocks[0].metres, 16);
  await exec("begin");
  await review(nearby, { latitude: 0.00014 });
  await exec("rollback");
  await action("recover", 3);
  assert.equal(await published(), 0);
  await admin();
  await assert.rejects(
    one(
      "select public.admin_manage($1,4,'restore',jsonb_build_object('notes','fixture','geography','test'))",
      [site],
    ),
  );
  await volunteer();
  const visit = await one(
    firstInsert
      .replace(
        "participation_confirmed)",
        "participation_confirmed,reinspection_of)",
      )
      .replace("true) returning", "true,$1) returning"),
    [site],
  );
  await admin();
  await one("select public.admin_review($1,'reinspect',$2)", [
    visit,
    JSON.stringify({
      notes: "Isolated",
      method: "Reviewed",
      geography: "Test",
      latitude: 0,
      longitude: 0,
      confirmed: true,
      free: true,
      potable: true,
      participation: true,
      operational_status: "working",
      revision: 4,
    }),
  ]);
  await one(
    "select public.admin_manage($1,5,'restore',jsonb_build_object('notes','fixture','geography','test'))",
    [site],
  );
  assert.equal(await published(), 1);
  await admin();
  await action("remove", 6);
  await assert.rejects(action("purge", 7, "DELETE " + site));
  await exec("reset role");
  const legacy = await one(
    "insert into public.water_locations(kind,name,address,access_instructions,latitude,longitude,gps_accuracy_m,status,removed_at) values('business','Isolated','TEST','TEST',0,0,5,'suspended',now()-interval '31 days') returning id",
  );
  await admin();
  const purge = (phrase) =>
    one("select public.manage_site($1,1,'purge','Test only',$2)", [
      legacy,
      phrase,
    ]);
  await assert.rejects(purge("confirm"));
  await purge("DELETE " + legacy);
  await exec("reset role");
  assert.equal(
    await one(
      "select count(*)::int from water_admin.retained_history where location_id=$1",
      [legacy],
    ),
    1,
  );
  assert.equal(
    await one("select count(*)::int from public.water_locations where id=$1", [
      legacy,
    ]),
    0,
  );
  await exec("reset role");
  const month =
    "date_trunc('month',now() at time zone 'America/Chicago')::date";
  const scores = () => one("select water_admin.month_scores(" + month + ")");
  assert.equal((await scores())[v], 2);
  await admin();
  await manage("exclude");
  await exec("reset role");
  assert.deepEqual(await scores(), {});
  await admin();
  await manage("include");
  await exec("reset role");
  assert.equal((await scores())[v], 2);
  await admin();
  await one("select public.moderate($1,'reverse','invalid test credit')", [
    inspection,
  ]);
  await assert.rejects(
    one("select public.moderate($1,'reverse','repeat')", [inspection]),
  );
  await exec("reset role");
  assert.deepEqual(await scores(), {});
  assert.equal(await one("select count(*)::int from water_admin.awards"), 1);

  const canSee = (ticket) => one("select public.picture_visible($1)", [ticket]);
  const picture = async () => {
    await volunteer();
    const ticket = await one("select public.reserve_picture()");
    await assert.rejects(
      exec(
        `insert into storage.objects(bucket_id,name)values('profile-images','${ticket}.webp')`,
      ),
    );
    const commit = () =>
      one("select public.commit_picture($1,$2,123,repeat('a',64))", [
        ticket,
        v,
      ]);
    await assert.rejects(commit());
    await exec(
      `reset role;insert into storage.objects(bucket_id,name,metadata) values ('profile-images','${ticket}.webp','{"size":123}');set role service_role`,
    );
    await commit();
    await volunteer();
    assert.equal(await canSee(ticket), true);
    return ticket;
  };
  const capacity = (n, ok = true) =>
    one("select public.picture_capacity($1,'fixture', $2)", [n, ok]);
  const usage = () => one("select public.picture_usage()");
  await admin();
  assert.equal((await usage()).capacity, 1024);
  for (const n of [null, 0, 4097]) await assert.rejects(capacity(n));
  await assert.rejects(capacity(2, false));
  await capacity(1);
  const first = await picture();
  await assert.rejects(one("select public.reserve_picture()"), {
    code: "PT429",
  });
  await admin();
  assert.equal((await usage()).bytes, 123);
  await capacity(2);
  const second = await picture();
  assert.equal(await canSee(first), false);
  await assert.rejects(one("select public.reserve_picture()"));
  await name("Drift", false);
  await viewer();
  assert.equal(await canSee(second), false);
  await volunteer();
  await name("Drift");
  await viewer();
  assert.equal(await canSee(second), true);
  const control = (op) =>
    one("select public.picture_action($1,$2,'fixture',true)", [second, op]);
  await assert.rejects(control("remove"));
  await control("report");
  await control("report");
  await exec("reset role;set role service_role");
  assert.deepEqual(
    (await db.query("select public.picture_cleanup() id")).rows,
    [{ id: first }],
  );
  await admin();
  assert.equal(
    (await one("select public.management_records('users')")).users.find(
      (u) => u.id === v,
    ).reports,
    1,
  );
  assert.equal((await usage()).backlog, 1);
  await control("remove");
  assert.equal((await usage()).backlog, 2);
  await capacity(10);
  await exec(
    "reset role;update water_admin.portraits set created=now()-interval '20 minutes'",
  );
  await volunteer();
  const replay = await one("select public.reserve_picture()");
  await exec("reset role");
  await one(
    "insert into storage.objects(bucket_id,name,metadata) values('profile-images',$1,jsonb_build_object('size',123)) returning name",
    [replay + ".webp"],
  );
  await exec("set role service_role");
  await assert.rejects(
    one("select public.commit_picture($1,$2,123,repeat('a',64))", [replay, v]),
    /Invalid picture/,
  );
  await admin();
  assert.equal(await canSee(second), false);
  await manage("reset");
  await volunteer();
  await assert.rejects(name("Drift"));
  await assert.rejects(name("D_r_1_f_t"));
  await assert.rejects(one("select public.reserve_picture()"), /username/);
  await assert.rejects(one(firstInsert), /new username/);
  await admin();
  await assert.rejects(
    one("select public.staff_decision($1,'suspend','legacy')", [v]),
  );
  await manage("suspend");
  await volunteer();
  await assert.rejects(name("Hidden"));
  await admin();
  await manage("resume");
  await volunteer();
  await assert.rejects(name("Hidden"));
  const again = async () => {
    const next = id();
    await exec(
      `reset role;insert into auth.sessions(id,user_id)values('${next}','${v}')`,
    );
    await user(v, next);
  };
  await again();
  await name("RoundTwo");
  const current = await one("select auth.jwt()->>'session_id'");
  await admin();
  await manage("sessions");
  await assert.rejects(manage("resume"));
  await user(v, current);
  await assert.rejects(name("Expired"));
  await again();
  await name("Returned");
  await admin();
  await manage("ban");
  await assert.rejects(
    one("select public.staff_decision($1,'resume','legacy')", [v]),
  );
  await assert.rejects(manage("reset"));
  await assert.rejects(manage("resume"));
  await again();
  await assert.rejects(name("Forbidden"));
  for (const query of [
    "select public.volunteer_summary()",
    "select public.service_records()",
    "select public.begin_field_photo()",
    "select public.my_qualification()",
    firstInsert,
  ])
    await assert.rejects(one(query), undefined, query);
  await admin();
  await manage("delete");
  await assert.rejects(manage("resume"));
  await assert.rejects(manage("provisional"));
  await assert.rejects(
    one("select public.staff_decision($1,'resume','legacy')", [v]),
  );
  await again();
  await assert.rejects(one("select public.reserve_picture()"));
});
