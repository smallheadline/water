import test from "node:test";
import assert from "node:assert/strict";
import { productionOrigin, locationPath } from "../lib/urls.ts";
import { listSites } from "../lib/directory.ts";
import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
test("canonical origin configuration and stable public paths", () => {
  assert.equal(productionOrigin(""), undefined);
  assert.equal(
    productionOrigin("https://EXAMPLE.invalid/"),
    "https://example.invalid",
  );
  for (const value of [
    "https://localhost",
    "http://example.invalid",
    "https://example.invalid/a",
    "https://x@y.invalid",
    "https://example.invalid?token=a",
  ])
    assert.throws(() => productionOrigin(value));
  assert.equal(locationPath("x?y"), "/location/x%3Fy");
});
test("direct lookup narrows the existing public query and rejects other records", async () => {
  const id = crypto.randomUUID();
  let requested;
  const client = createClient("https://example.invalid", "fixture", {
    global: {
      fetch: async (url) => {
        requested = new URL(url);
        return Response.json([
          {
            id: crypto.randomUUID(),
            kind: "business",
            potable_water_confirmed: true,
            nonpotable: false,
            seasonal_confirmed: false,
            classification: "available",
            overdue: false,
            free_without_purchase: true,
            latitude: 0,
            longitude: 0,
            verified_at: new Date().toISOString(),
            reinspection_interval_days: 90,
          },
        ]);
      },
    },
  });
  assert.deepEqual(await listSites(client, id), []);
  assert.equal(requested.searchParams.get("id"), "eq." + id);
  assert.doesNotMatch(
    requested.searchParams.get("select"),
    /photo|inspection_notes|admin|submitted_by|reviewer/,
  );
});
test("worker passes private requests, writes and external tiles through untouched", async () => {
  const handlers = {};
  const origin = "https://example.invalid";
  vm.runInNewContext(await readFile("public/sw.js", "utf8"), {
    URL,
    self: {
      location: { origin },
      addEventListener: (event, fn) => (handlers[event] = fn),
    },
  });
  for (const [path, method] of [
    ["/admin", "GET"],
    ["/volunteer", "GET"],
    ["/api/locations", "GET"],
    ["/api/v2/locations", "GET"],
    ["/api/admin/evidence/a/1", "GET"],
    ["/", "POST"],
    ["/api/field", "POST"],
    ["/api/field/photo", "POST"],
    ["https://tile.openstreetmap.org/1/0/1.png", "GET"],
  ]) {
    handlers.fetch({
      request: {
        url: new URL(path, origin).href,
        method,
        mode: "navigate",
        headers: new Headers(),
      },
      respondWith() {
        assert.fail("worker interception");
      },
    });
  }
  assert.equal(handlers.sync, undefined);
});
