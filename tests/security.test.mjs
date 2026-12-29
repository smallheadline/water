import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { csvCell, csvRow } from "../lib/csv.ts";
import { issueForm, verifyForm } from "../lib/application-ticket.ts";
test("CSV treats hostile names, activities, descriptions and comments as text", () => {
  assert.equal(csvCell("x;=1"), '"x;=1"');
  for (const start of [
    "=",
    "+",
    "-",
    "@",
    "\t",
    "\r",
    "\n",
    " \ufeff\u200b=",
    "\u0000+",
    "＝",
    "＠",
    "－",
    "＋",
  ]) {
    assert.ok(csvCell(start + "test").startsWith("'"));
  }
  assert.equal(
    csvRow(['=A1,"x"', "Outreach", "ok\r\n=2", 'a",+1', null, 30]),
    `"'=A1,""x""",Outreach,ok  =2,"a"",+1",,30`,
  );
  assert.equal(csvRow(["José", 0, "Approved"]), "José,0,Approved");
});
test("application tickets reject early, expired, altered or cross-key requests", () => {
  const key = randomBytes(32).toString("hex"),
    now = Date.now(),
    token = issueForm(key, now);
  assert.equal(verifyForm(key, token, now + 1800), token.split(".")[0]);
  for (const elapsed of [-5, 1000, 3600001])
    assert.equal(verifyForm(key, token, now + elapsed), null);
  assert.equal(verifyForm("other", token, now + 2000), null);
  assert.equal(
    verifyForm(key, token.replace(String(now), String(now - 2000)), now + 2000),
    null,
  );
  assert.equal(verifyForm(key, null), null);
});
