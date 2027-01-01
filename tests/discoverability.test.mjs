import test from "node:test";
import assert from "node:assert/strict";
import { listingCopy } from "../lib/listing.ts";
import { changedUrls, notify, verificationKey } from "../lib/indexnow.ts";
import { languageUrls } from "../lib/urls.ts";
const base = "https://arwater.org";

test("canonical language pairs share stable paths and exclude the empty Spanish slash", () => {
  assert.deepEqual(languageUrls(base, "/"), {
    en: base + "/",
    es: base + "/es",
    "x-default": base + "/",
  });
  const path = "/location/" + crypto.randomUUID();
  assert.equal(languageUrls(base, path).es, base + "/es" + path);
});

test("safety language stays in public metadata even with stale or conflicting observations", () => {
  const now = Date.now();
  const site = {
    kind: "fountain",
    fieldVerified: true,
    verifiedAt: new Date(now - 1).toISOString(),
    dueAt: new Date(now + 1000).toISOString(),
    potableWaterConfirmed: true,
    nonpotable: false,
    operationalStatus: "working",
    freeWithoutPurchase: true,
    classification: "available",
    name: "Fixture",
    address: "Test only",
  };
  for (const [props, en, es] of [
    [{}, "Available", "Disponible"],
    [{ nonpotable: true }, "Do not drink", "No beber"],
    [{ operationalStatus: "broken" }, "Out of service", "Fuera de servicio"],
    [
      { operationalStatus: "seasonal_unavailable", seasonalConfirmed: true },
      "Seasonally unavailable",
      "No disponible por temporada",
    ],
    [
      { operationalStatus: "seasonal_unavailable", seasonalConfirmed: false },
      "Suspected seasonal closure",
      "Posible cierre estacional",
    ],
    [{ potableWaterConfirmed: false }, "Unconfirmed", "Sin confirmar"],
    [{ needsReinspection: true }, "Reinspection due", "Reinspección pendiente"],
    [{ classification: "unconfirmed" }, "Unconfirmed", "Sin confirmar"],
  ]) {
    for (const spanish of [false, true]) {
      const { title, description } = listingCopy(
        { ...site, ...props },
        spanish,
        now,
      );
      for (const text of [title, description]) {
        assert.ok(text.includes(spanish ? es : en), text);
        if (en !== "Available")
          assert.doesNotMatch(text, /^Available|^Disponible/);
      }
    }
  }
  assert.match(
    listingCopy(site, false, now + 1000).description,
    /Unconfirmed.*Reinspection due/,
  );
});

test("IndexNow accepts only explicit public changes, in both languages, using a dedicated verification value", async () => {
  const path = "/location/" + crypto.randomUUID();
  const urls = changedUrls(base, [path, path, "/directory"]);
  assert.deepEqual(urls, [
    base + path,
    base + "/es" + path,
    base + "/directory",
    base + "/es/directory",
  ]);
  for (const invalid of [
    "/admin",
    "/api/locations",
    "/volunteer",
    "/login",
    "/directory?q=x",
    path + "#pin",
    "//example.invalid",
    "/location/test",
  ])
    assert.throws(() => changedUrls(base, [invalid]));
  assert.throws(() => changedUrls("https://preview.invalid", ["/"]));
  assert.equal(verificationKey("sb_secret_fixture"), undefined);
  const key = "12".repeat(16);
  assert.equal(
    await notify(base, [path, "/directory"], key, async (endpoint, opts) => {
      assert.equal(endpoint, "https://api.indexnow.org/indexnow");
      assert.equal(opts.redirect, "error");
      assert.deepEqual(JSON.parse(opts.body), {
        urlList: urls,
        host: "arwater.org",
        key,
        keyLocation: base + "/indexnow.txt",
      });
      return new Response(null, { status: 202 });
    }),
    202,
  );
});
