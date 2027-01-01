import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { install } from "./field-fixture.mjs";
import { upgrade, intakeToken } from "./volunteer-fixture.mjs";
import { applyPhase, firstInsert } from "./phase9-fixture.mjs";
test("9A signup proof, confirmed training, provisional replacement and promotion", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const id = () => crypto.randomUUID(),
    v = id(),
    a = id(),
    sid = id(),
    as = id(),
    old = id();
  await install(db, v, a, sid);
  const exec = (q) => db.exec(q);
  const one = async (q, args = []) =>
    Object.values((await db.query(q, args)).rows[0])[0];
  await exec(
    `insert into auth.users(id) values ('${old}');insert into public.portal_roles(user_id,role) values ('${old}','volunteer'),('${a}','admin');insert into auth.sessions values ('${as}','${a}',null)`,
  );
  await upgrade(db);
  await applyPhase(db);
  assert.equal(
    await one("select provisional from public.portal_roles where user_id=$1", [
      old,
    ]),
    false,
  );
  const proof = id(),
    email = "fixture@example.invalid";
  const event = {
    user: { id: v, email, user_metadata: { registration: proof } },
  };
  const user = (admin) =>
    exec(
      `reset role;set test.uid='${admin ? a : v}';set test.sid='${admin ? as : sid}';set role authenticated`,
    );
  await exec(
    `update auth.users set email='${email}',email_confirmed_at=null,encrypted_password='fixture' where id='${v}';set role anon`,
  );
  const signup = (key, purpose = "signup") =>
    one("select public.registration_attempt($1,$2,$3,$4,$5,'Walker',true)", [
      key,
      id(),
      proof,
      email,
      purpose,
    ]);
  await assert.rejects(signup("bad"));
  assert.equal(await signup(intakeToken), true);
  assert.equal(await signup(intakeToken, "resend"), false);
  const hook = () =>
    one("select public.authorize_registration($1)", [JSON.stringify(event)]);
  await assert.rejects(hook());
  await exec("reset role");
  assert.deepEqual(await hook(), {});
  assert.ok((await hook()).error);
  assert.equal(
    await one(
      "select proof_id from water_admin.signup_requests where member=$1",
      [v],
    ),
    null,
  );
  await exec(
    "update water_admin.signup_requests set issued=now()-interval '2 hours';select water_admin.prune_registration()",
  );
  assert.equal(
    await one("select count(*)::int from water_admin.signup_requests"),
    1,
  );
  await user(false);
  await assert.rejects(one("select water_admin.prune_registration()"));
  const enroll = () =>
    one(
      "select public.finish_registration(array['permission','measured','private','report'],true,'Walker')",
    );
  await assert.rejects(enroll());
  await exec(
    "reset role;update auth.users set email_confirmed_at=now() where email is not null;set role authenticated",
  );
  await assert.rejects(
    one(
      "select public.finish_registration(array['permission','measured','private','report'],true,'A_d_m_i_n')",
    ),
  );
  await enroll();
  await assert.rejects(enroll());
  const state = () => one("select public.my_qualification()");
  assert.equal(await state(), "provisional");
  await assert.rejects(
    exec(
      "update public.portal_roles set provisional=false where user_id=auth.uid()",
    ),
  );
  let inspection = await one(firstInsert);
  assert.equal(await state(), "pending");
  await assert.rejects(one(firstInsert));
  const review = (decision) =>
    one("select public.admin_review($1,$2,$3)", [
      inspection,
      decision,
      JSON.stringify({
        notes: "Test only",
        feedback: "Try again",
        geography: "Test only",
        latitude: 0,
        longitude: 0,
        confirmed: true,
        operational_status: "working",
        potable: true,
        free: true,
        participation: true,
      }),
    ]);
  await assert.rejects(review("approve"));
  await user(true);
  await review("reject");
  await user(false);
  inspection = await one(firstInsert);
  await user(true);
  // Rejected records remain immutable. Only four attempts fit in a rolling day.
  for (let n = 0; n < 2; n++) {
    await review("reject");
    await user(false);
    inspection = await one(firstInsert);
    await user(true);
  }
  await exec("begin");
  await review("reject");
  await user(false);
  await assert.rejects(one(firstInsert), /First review limit/);
  await exec("rollback");
  await user(true);
  await review("approve");
  await user(false);
  assert.equal(await state(), "verified");
  await one(firstInsert);
  await one(firstInsert);
  await exec("reset role");
  assert.equal(await one("select count(*)::int from water_admin.awards"), 1);
  await exec("select water_admin.prune_registration()");
  assert.equal(
    await one("select count(*)::int from water_admin.signup_requests"),
    0,
  );
  await exec("set role anon");
  await signup(intakeToken, "resend");
  const unused = id();
  await one(
    "select public.registration_attempt($1,$2,$3,'abandoned@example.invalid','signup','UnusedHandle',true)",
    [intakeToken, id(), unused],
  );
  await exec(
    "reset role;update water_admin.signup_requests set issued=now()-interval '3 minutes' where proof_id is not null;select water_admin.prune_registration()",
  );
  assert.equal(
    await one(
      "select count(*)::int from water_admin.signup_requests where proof_id is null and handle is null",
    ),
    2,
  );
  const expired = await one("select public.authorize_registration($1)", [
    JSON.stringify({
      user: {
        id: id(),
        email: "abandoned@example.invalid",
        user_metadata: { registration: unused },
      },
    }),
  ]);
  assert.equal(expired.error.http_code, 403);
  await exec(
    "reset role;update water_admin.signup_requests set issued=now()-interval '61 minutes';select water_admin.prune_registration()",
  );
  assert.equal(
    await one("select count(*)::int from water_admin.signup_requests"),
    0,
  );
  await exec(
    "update auth.users set email='changed@example.invalid' where email is not null",
  );
  await user(true);
  await one("select public.manage_member($1,'ban','fixture',true)", [v]);
  await exec("set role anon");
  await assert.rejects(signup(intakeToken, "resend"), /denied/);
  await exec("reset role");
  assert.equal(
    await one(
      "select count(*)::int from water_admin.denied_signup where subject=$1",
      [v],
    ),
    2,
  );
});
