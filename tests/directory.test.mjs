import test from "node:test";
import assert from "node:assert/strict";
import { listSites } from "../lib/directory.ts";
import { filterSites } from "../lib/water.ts";
test("directory starts empty", async () =>
  assert.deepEqual(await listSites(mockClient(200)), []));
import { createClient } from "@supabase/supabase-js";
function mockClient(status) {
  return createClient("https://example.invalid", "test", {
    global: {
      fetch: async () =>
        Response.json(
          status === 200
            ? []
            : { code: "PGRST205", message: "Table not found" },
          { status },
        ),
    },
  });
}
test("missing table is an error, not an empty directory", async () =>
  assert.rejects(listSites(mockClient(404))));
const confirmed = { freeWithoutPurchase: true, potableWaterConfirmed: true };
const fountain = { ...confirmed, kind: "fountain", fieldVerified: true };
const business = { ...confirmed, kind: "business" };
import { needsReinspection, conditionLabel } from "../lib/water.ts";
test("reinspection becomes due without overriding operating condition", () => {
  const start = "2026-01-01T00:00:00Z";
  const due = Date.parse(start) + 86400000;
  assert.equal(needsReinspection(start, 1, due - 1), false);
  assert.equal(needsReinspection(start, 1, due), true);
  assert.match(
    conditionLabel({ operationalStatus: "working", needsReinspection: true }),
    /Reinspection due.*Working/,
  );
});
test("filter categories independently", () => {
  const records = [fountain, business];
  for (const record of records)
    assert.deepEqual(filterSites(records, [record.kind]), [record]);
  assert.deepEqual(filterSites(records, []), []);
  assert.deepEqual(filterSites(records, ["business", "fountain"]), records);
});
test("exclude missing or negative confirmations", () =>
  assert.deepEqual(
    filterSites(
      [{ kind: "fountain" }, { kind: "business", freeWithoutPurchase: false }],
      ["business", "fountain"],
    ),
    [],
  ));
