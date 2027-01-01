import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID as id } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { emailLanguage } from "../lib/email-language.ts";
import { install } from "./field-fixture.mjs";
import { applyPhase } from "./phase9-fixture.mjs";
import { application, intakeToken, upgrade } from "./volunteer-fixture.mjs";

test("only an exact Spanish preference selects Spanish", () => {
  assert.equal(emailLanguage("es"), "es");
  for (const value of [
    "en",
    undefined,
    null,
    ["es"],
    { role: "admin" },
    "ES",
    "fr",
    "es\r\nBcc:",
  ])
    assert.equal(emailLanguage(value), "en");
});

test("private invitation language survives review, retries and the upgrade from 01200", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const admin = id(),
    sid = id(),
    other = id(),
    otherSid = id();
  const one = async (sql, ...args) =>
    Object.values((await db.query("select " + sql, args)).rows[0])[0];
  await install(db, admin, other, sid);
  await db.exec(`insert into portal_roles(user_id,role) values ('${admin}','admin'),('${other}','volunteer');
    insert into auth.sessions values ('${otherSid}','${other}',null)`);
  await upgrade(db);
  await applyPhase(db, 12);
  const apply = (data, token = intakeToken) =>
    one("apply_volunteer($1,$2,$3)", JSON.stringify(data), token, id());
  await db.exec("set role anon");
  await apply(application);
  await db.exec("reset role");
  await db.exec(
    await readFile(
      "supabase/migrations/20261231001300_auth_email_language.sql",
      "utf8",
    ),
  );
  await db.exec("set role anon");
  const es = {
    ...application,
    email: "es@example.invalid",
    language: "es",
    reason: "Isolated Spanish applicant",
  };
  await assert.rejects(apply(es, "bad"), { code: "42501" });
  await assert.rejects(apply({ ...es, role: "admin" }));
  await assert.rejects(apply({ ...es, language: { role: "admin" } }));
  await apply(es);
  await apply({ ...es, language: "en" });
  await apply({ ...application, email: "en@example.invalid", language: "en" });
  await apply({
    ...application,
    email: "unknown@example.invalid",
    language: "unknown",
  });
  await assert.rejects(one("email_language from water_admin.applications"));
  await assert.rejects(one("public.recruitment()"));
  const act = (target, decision) =>
    one("staff_decision($1,$2,'Isolated')", target, decision);
  const login = (user, session) =>
    db.exec(
      `reset role;set test.uid='${user}';set test.sid='${session}';set role authenticated`,
    );
  await login(admin, sid);
  const { applications } = await one("recruitment()");
  assert.equal(applications.length, 4);
  for (const row of applications) {
    const expected = row.email === es.email ? "es" : "en";
    assert.equal(row.email_language, expected);
    await assert.rejects(act(row.id, "invite"));
    await act(row.id, "approve");
    const claim = await act(row.id, "invite");
    assert.equal(claim.language, expected);
    assert.equal(claim.email, row.email);
    assert.ok(claim.attempt);
    await assert.rejects(act(row.id, "invite"));
  }
  await assert.rejects(act(other, "suspend"));
  await login(other, otherSid);
  await assert.rejects(act(applications[0].id, "invite"), { code: "42501" });
  await assert.rejects(one("email_language from water_admin.applications"));
});
