// Optional real PostgreSQL multi-session checks. Never connect to a provided DB.
import EmbeddedPostgres from "../.next/pg-test/node_modules/embedded-postgres/dist/index.js";
import assert from "node:assert/strict";
import { install } from "./field-fixture.mjs";
import { upgrade, application, intakeToken } from "./volunteer-fixture.mjs";
import { resolve } from "node:path";
const db = new EmbeddedPostgres({
  databaseDir: resolve(".next/pg-test/" + crypto.randomUUID()),
  port: 39431,
  password: crypto.randomUUID(),
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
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
    throw Error("Expected concurrent operation to wait");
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
  await upgrade({ exec: (q) => observer.query(q) });
  await Promise.all(clients.map((c) => c.query("set role anon")));
  await Promise.all(
    clients.map((c) =>
      c.query("select apply_volunteer($1,$2,gen_random_uuid())", [
        application,
        intakeToken,
      ]),
    ),
  );
  await Promise.all(
    clients.map((c) =>
      c.query(
        `set test.uid='${b}';set test.sid='${sid}';set role authenticated`,
      ),
    ),
  );
  const apps = (await admin.query("select recruitment() data")).rows[0].data
    .applications;
  assert.equal(apps.length, 1);
  for (const decision of ["approve", "invite"]) {
    const attempts = await Promise.allSettled(
      clients.map((c) =>
        c.query("select staff_decision($1,$2,'Isolated race')", [
          apps[0].id,
          decision,
        ]),
      ),
    );
    assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 1);
    for (const x of attempts)
      if (x.status === "rejected")
        assert.match(x.reason.message, /Invalid state/);
  }
  console.log(
    "12 simultaneous applications, approvals and invitation claims produced one of each.",
  );
  // Hold real transactions open in both orders. The same gate covers role
  // changes, delivery completion, rejection and claiming the volunteer grant.
  await observer.query("reset role");
  const delivery = clients[3];
  await delivery.query("set role service_role");
  const setApplicant = async (key, email) => {
    const user = crypto.randomUUID(),
      session = crypto.randomUUID();
    await observer.query(
      "insert into auth.users(id,email,encrypted_password) values ($1,$2,'fixture')",
      [user, email],
    );
    await observer.query(
      "insert into auth.sessions(id,user_id) values ($1,$2)",
      [session, user],
    );
    await member.query(`set test.uid='${user}';set test.sid='${session}'`);
    return {
      user,
      key,
      ticket: (
        await observer.query(
          "select attempt from water_admin.applications where id=$1",
          [key],
        )
      ).rows[0].attempt,
    };
  };
  const decision = (db, key, op) =>
    db.query("select staff_decision($1,$2,'Race review')", [key, op]);
  const setup = async (n) => {
    const email = "race" + n + "@example.invalid";
    await observer.query("select apply_volunteer($1,$2,gen_random_uuid())", [
      { ...application, email, reason: "Fixture reason " + n },
      intakeToken,
    ]);
    const key = (
      await observer.query(
        "select id from water_admin.applications where email=$1",
        [email],
      )
    ).rows[0].id;
    await decision(admin, key, "approve");
    await decision(admin, key, "invite");
    return setApplicant(key, email);
  };
  const finish = ({ ticket, user }) =>
    delivery.query("select invitation_result($1,$2) ok", [ticket, user]);
  const complete = () =>
    member.query(
      "select complete_training(array['permission','measured','private','report'],true)",
    );
  const race = async (holder, first, waiter, second, denied) => {
    await holder.query("begin");
    await first();
    const pending = denied ? assert.rejects(second(), denied) : second();
    await waitForGate(waiter, holder);
    await holder.query("commit");
    await pending;
  };
  const one = await setApplicant(apps[0].id, application.email);
  await race(
    admin,
    () => decision(admin, one.key, "reject"),
    delivery,
    () => finish(one),
    /no rows/,
  );
  const two = await setup(2);
  await race(
    delivery,
    () => finish(two),
    admin,
    () => decision(admin, two.key, "reject"),
  );
  await assert.rejects(complete(), /no rows/);
  const three = await setup(3);
  assert.equal((await finish(three)).rows[0].ok, true);
  await race(
    admin,
    () => decision(admin, three.key, "reject"),
    member,
    complete,
    /no rows/,
  );
  const four = await setup(4);
  assert.equal((await finish(four)).rows[0].ok, true);
  await race(
    member,
    complete,
    admin,
    () => decision(admin, four.key, "reject"),
    /Invalid state/,
  );
  await assert.rejects(complete(), /no rows/);
  const otherAdmin = clients[5];
  await race(
    admin,
    () => decision(admin, four.user, "suspend"),
    otherAdmin,
    () => decision(otherAdmin, four.user, "revoke"),
  );
  await assert.rejects(decision(admin, four.user, "resume"), /Invalid access/);
  await assert.rejects(member.query("select service_records()"), {
    code: "42501",
  });
  const joining = await setup(5);
  assert.equal((await finish(joining)).rows[0].ok, true);
  await race(member, complete, admin, () =>
    decision(admin, joining.user, "revoke"),
  );
  await assert.rejects(member.query("select service_records()"), {
    code: "42501",
  });
  await assert.rejects(complete(), /no rows/);
  await observer.query(
    "update water_admin.applications set created=now()-interval '10 minutes'",
  );
  const five = await setup(6);
  await race(
    observer,
    () =>
      observer.query(
        "update portal_roles set revoked_at=now() where user_id=$1",
        [b],
      ),
    delivery,
    () => finish(five),
  );
  assert.equal(
    (
      await observer.query(
        "select state from water_admin.applications where id=$1",
        [five.key],
      )
    ).rows[0].state,
    "failed",
  );
  assert.equal(
    (
      await observer.query(
        "select count(*)::int n from water_admin.training where version='v1'",
      )
    ).rows[0].n,
    2,
  );
  console.log(
    "Rejection vs delivery and completion, suspension vs revocation, revoked sender and replay passed.",
  );
  // Phase 9 starts with a clean provisional account. Use independent PostgreSQL connections.
  const { applyPhase, firstInsert } = await import("./phase9-fixture.mjs");
  await observer.query("reset role");
  await applyPhase({ exec: (q) => observer.query(q) });
  const novice = crypto.randomUUID(),
    fresh = crypto.randomUUID();
  await observer.query(`insert into auth.users(id) values ('${novice}');insert into auth.sessions(id,user_id) values ('${fresh}','${novice}');
  insert into public.portal_roles(user_id,role) values ('${novice}','volunteer')`);
  await Promise.all(
    clients.map((c) =>
      c.query(
        `reset role;set test.uid='${novice}';set test.sid='${fresh}';set role authenticated`,
      ),
    ),
  );
  const [pendingId] = winners(
    await Promise.allSettled(clients.map((c) => c.query(firstInsert))),
    1,
  );
  console.log("12 simultaneous provisional submissions, one winner.");
  const [portrait] = winners(
    await Promise.allSettled(
      clients.map((c) => c.query("select public.reserve_picture() id")),
    ),
    2,
  );
  await Promise.all(clients.map((c) => c.query("set role anon")));
  const email = "rate@example.invalid";
  const throttled = await Promise.all(
    clients.map((c) =>
      c.query(
        "select public.registration_attempt($1,$2,$3,$4,'resend',null,false) ok",
        [intakeToken, crypto.randomUUID(), crypto.randomUUID(), email],
      ),
    ),
  );
  assert.equal(throttled.filter((result) => result.rows[0].ok).length, 1);
  console.log(
    "12 concurrent upload reservations and resends, two picture slots and one resend.",
  );
  await observer.query("reset role");
  await observer.query(
    "update portal_roles set revoked_at=null where user_id=$1",
    [b],
  );
  const adminSid = crypto.randomUUID();
  await observer.query("insert into auth.sessions(id,user_id) values ($1,$2)", [
    adminSid,
    b,
  ]);
  await observer.query(
    "update auth.users set email='novice@example.invalid' where id=$1",
    [novice],
  );
  for (const c of [admin, otherAdmin])
    await c.query(
      `set test.uid='${b}';set test.sid='${adminSid}';set role authenticated`,
    );
  await member.query("set role authenticated");
  await delivery.query("set role service_role");
  const manage = (op) =>
    admin.query("select manage_member($1,$2,'Race fixture',true)", [
      novice,
      op,
    ]);
  const put = (ticket) =>
    observer.query(
      "insert into storage.objects(bucket_id,name,metadata) values('profile-images',$1,'{\"size\":100}')",
      [ticket + ".webp"],
    );
  const seal = (ticket) =>
    delivery.query("select commit_picture($1,$2,100,repeat($3::text,64))", [
      ticket,
      novice,
      ticket === portrait ? "a" : "b",
    ]);
  await choose(member, "NewWalker");
  await put(portrait);
  await seal(portrait);
  await observer.query(
    "update water_admin.portraits set created=now()-interval '20 minutes'",
  );
  await race(
    admin,
    () => admin.query("select picture_capacity(2,'Test budget',true)"),
    member,
    () => member.query("select reserve_picture()"),
    { code: "PT429" },
  );
  await admin.query("select picture_capacity(1024,'Restore test budget',true)");
  const replacement = (await member.query("select reserve_picture() id"))
    .rows[0].id;
  await put(replacement);
  await race(
    admin,
    () =>
      admin.query("select picture_action($1,'remove','Race fixture',true)", [
        portrait,
      ]),
    delivery,
    () => seal(replacement),
    /Stale upload/,
  );
  assert.equal(
    (await member.query("select picture_visible($1) ok", [portrait])).rows[0]
      .ok,
    false,
  );
  const approvePending = () =>
    otherAdmin.query("select admin_review($1,'approve',$2)", [
      pendingId,
      {
        notes: "Fixture",
        geography: "Isolated",
        latitude: 0,
        longitude: 0,
        confirmed: true,
        free: true,
        potable: true,
        participation: true,
        operational_status: "working",
        distinct_site: true,
        distinct_reason: "Test",
      },
    ]);
  await race(
    admin,
    () =>
      admin.query("select manage_site($1,1,'block','Race fixture','confirm')", [
        site,
      ]),
    otherAdmin,
    approvePending,
    /Blocked location/,
  );
  await race(
    admin,
    () => manage("sessions"),
    member,
    () => member.query("select begin_field_photo()"),
    { code: "42501" },
  );
  const reauth = crypto.randomUUID();
  await observer.query("insert into auth.sessions(id,user_id) values ($1,$2)", [
    reauth,
    novice,
  ]);
  await member.query("set test.sid='" + reauth + "'");
  await race(
    admin,
    () => manage("suspend"),
    member,
    () => member.query("select reserve_picture()"),
    /Inactive/,
  );
  await assert.rejects(approvePending(), /Inactive author/);
  await manage("resume");
  await assert.rejects(choose(member, "Stale"), { code: "42501" });
  const newSid = crypto.randomUUID();
  await observer.query("insert into auth.sessions(id,user_id) values ($1,$2)", [
    newSid,
    novice,
  ]);
  await member.query(`set test.sid='${newSid}'`);
  await race(
    member,
    () => choose(member, "NewProfile"),
    admin,
    () => manage("reset"),
  );
  await assert.rejects(choose(member, "New_Pr0file"), { code: "22023" });
  await choose(member, "NextWalker");
  await race(
    admin,
    () => manage("delete"),
    clients[7],
    () =>
      clients[7].query(
        "select registration_attempt($1,$2,$3,'novice@example.invalid','signup','Example',true)",
        [intakeToken, crypto.randomUUID(), crypto.randomUUID()],
      ),
    /Registration denied/,
  );
  await assert.rejects(choose(member, "Closed"));
  await assert.rejects(decision(admin, novice, "resume"));
  console.log(
    "Concurrent removal vs seal, block vs publication, suspension vs reservation, rename vs reset and deletion vs registration passed.",
  );
} finally {
  await Promise.all(clients.map((c) => c.end()));
  await db.stop();
}
