// Run through test:isolated only. All records are local browser fixtures.
import { chromium, expect } from "@playwright/test";
import sharp from "sharp";
const origin = process.env.BASE_URL;
if (origin !== "http://127.0.0.1:32781" || process.env.ISOLATED_MAP !== "1")
  throw Error("Use npm run test:isolated");
// Chrome disables installation in incognito. Use a disposable empty profile.
const context = await chromium.launchPersistentContext("", {
  channel: "chrome",
  viewport: { width: 320, height: 700 },
  baseURL: origin,
});
try {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const manifest = await (
    await page.request.get("/manifest.webmanifest")
  ).json();
  expect(manifest.name).toBe("ARWater");
  expect(manifest.short_name).toBe("ARWater");
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/");
  expect(manifest.icons.filter((i) => i.purpose === "maskable")).toHaveLength(
    2,
  );
  for (const icon of manifest.icons) {
    const response = await page.request.get(icon.src);
    const { width, height } = await sharp(await response.body()).metadata();
    expect(width + "x" + height).toBe(icon.sizes);
  }
  const tile = await sharp({
    create: { width: 256, height: 256, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  await page.route("https://tile.openstreetmap.org/**", (r) =>
    r.fulfill({ body: tile, contentType: "image/png" }),
  );
  const sync = "2025-01-02T12:34:00.000Z";
  const site = {
    id: crypto.randomUUID(),
    kind: "fountain",
    fieldVerified: true,
    potableWaterConfirmed: false,
    nonpotable: true,
    seasonalConfirmed: false,
    freeWithoutPurchase: true,
    name: "TEST ONLY <img src=x>",
    address: "Isolated test",
    hours: "Test hours",
    accessibility: "Test access",
    directions: "Test route",
    operationalStatus: "seasonal_unavailable",
    classification: "unconfirmed",
    verifiedAt: "2024-12-01T00:00:00Z",
    dueAt: "2024-12-31T00:00:00Z",
    coordinates: [0, 0],
    privateNote: "never save this",
  };
  let mode = "full";
  await context.addCookies([
    { url: origin, name: "fixture", value: "private-marker", httpOnly: true },
  ]);
  let sentCookie = false;
  await page.route("**/api/v2/locations", async (r) => {
    if (await r.request().headerValue("cookie")) sentCookie = true;
    await r.fulfill({
      status: mode === "error" ? 503 : 200,
      headers: {
        "X-FSSP-Public-Sync":
          mode === "empty" ? new Date().toISOString() : sync,
      },
      json: mode === "full" ? [site] : [],
    });
  });
  await page.goto("/robots.txt");
  await page.evaluate(async () => {
    const old = await caches.open("fs-water-directory-v1");
    await old.put(
      "/offline-directory.json",
      Response.json({ items: [{ operationalStatus: "working" }] }),
    );
    await caches.open("fs-water-shell-obsolete");
    await caches.open("unrelated");
  });
  await page.goto("/");
  await expect(page.locator("link[rel=manifest]")).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  await expect(page.locator("link[rel=apple-touch-icon]")).toHaveCount(3);
  await page.locator(".installation summary").click();
  await expect(page.locator(".installation")).toContainText(
    "Public directory saved for offline use.",
    { timeout: 12000 },
  );
  expect(sentCookie).toBe(false);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const names = await page.evaluate(() => caches.keys());
  expect(names).not.toContain("fs-water-shell-obsolete");
  expect(names).not.toContain("fs-water-directory-v1");
  expect(
    await page.evaluate(
      async () => !!(await caches.match("/offline-directory.json")),
    ),
  ).toBe(false);
  expect(names).toContain("unrelated");
  const chrome = await context.newCDPSession(page);
  expect((await chrome.send("Page.getAppManifest")).errors).toEqual([]);
  expect(
    (await chrome.send("Page.getInstallabilityErrors")).installabilityErrors,
  ).toEqual([]);
  await chrome.detach();
  const snapshot = () =>
    page.evaluate(async () =>
      (await caches.match("/offline-directory-v2.json")).json(),
    );
  const data = await snapshot();
  expect(data.syncedAt).toBe(sync);
  expect(Object.keys(data.items[0]).sort()).toEqual([
    "accessibility",
    "address",
    "directions",
    "dueAt",
    "hours",
    "kind",
    "name",
    "nonpotable",
    "operationalStatus",
    "potableWaterConfirmed",
    "seasonalConfirmed",
    "verifiedAt",
  ]);
  expect(JSON.stringify(data)).not.toContain("private-marker");
  mode = "error";
  await page.reload();
  await expect(page.getByText("Locations unavailable")).toBeVisible();
  expect(await snapshot()).toEqual(data);
  await context.setOffline(true);
  await expect(page.locator(".offline-alert")).toBeVisible();
  await page.goto("/es/directory");
  await expect(page.locator("#refresh")).toHaveAttribute(
    "href",
    "/es/directory",
  );
  await expect(page.locator("#sync")).toContainText("Última actualización");
  await page.goto("/directory");
  await expect(page.locator("#refresh")).toHaveAttribute("href", "/directory");
  await expect(page.locator("#sync")).toContainText("Last synced");
  await page.goto("/");
  await expect(page.locator("#sync")).toContainText("Last synced");
  await expect(page.locator("article h2")).toHaveText(site.name);
  await expect(page.locator("article img")).toHaveCount(0);
  await expect(page.locator("article")).toContainText("Last reported");
  await expect(page.locator("article")).toContainText("Do not drink");
  await expect(page.locator("article")).toContainText(
    "Suspected seasonal closure",
  );
  await expect(page.locator("article")).toContainText("Reinspection overdue");
  await expect(page.locator("#connection")).toContainText("Offline");
  await page.locator("#language").selectOption("es");
  await expect(page.locator("#sync")).toContainText("Última actualización");
  await expect(page.locator("article")).toContainText("Reinspección pendiente");
  await expect(page.locator("article")).toContainText(
    "Posible cierre estacional",
  );
  await page.locator("#language").selectOption("en");
  await expect(page.locator("#sync")).toContainText("Last synced");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("searchbox").fill("absent");
  await expect(page.locator("#count")).toContainText("No matches");
  await page.getByRole("searchbox").fill("route");
  await expect(page.locator("article")).toHaveCount(1);
  for (const path of [
    "/login",
    "/volunteer",
    "/admin",
    "/api/admin/evidence/private/1",
    "/api/field",
    "/api/profile/image",
    "/login/register",
    "/api/locations",
    "/api/v2/locations",
  ]) {
    const response = await page.evaluate(async (path) => {
      try {
        return (await fetch(path)).ok;
      } catch {
        return false;
      }
    }, path);
    expect(response).toBe(false);
  }
  mode = "empty";
  await context.setOffline(false);
  await expect(page).toHaveURL(origin + "/directory");
  await expect(page.getByText("No locations listed")).toBeVisible();
  await expect.poll(async () => (await snapshot()).items.length).toBe(0);
  await context.setOffline(true);
  await page.goto("/offline.html");
  await expect(page.locator("#count")).toContainText(
    "No locations were published",
  );
  await page.evaluate(() => caches.delete("fs-water-directory-v2"));
  await page.evaluate(async () => {
    const old = await caches.open("fs-water-directory-v1");
    await old.put(
      "/offline-directory.json",
      Response.json({
        items: [{ operationalStatus: "working" }],
        syncedAt: new Date().toISOString(),
      }),
    );
  });
  await page.reload();
  await expect(page.locator("#sync")).toContainText(
    "No saved directory available",
  );
  console.log(
    "Manifest, icon sizes, offline launch, stale warnings, search, safe snapshot, reconnect and missing storage passed.",
  );
} finally {
  await context.close();
}
