import { chromium, expect } from "@playwright/test";
import sharp from "sharp";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    permissions: ["geolocation"],
    geolocation: { latitude: 35.38, longitude: -94.41 },
  });
  const errors = [],
    levels = new Set();
  if (process.env.ISOLATED_MAP === "1") {
    await page.route("**/api/impact", (r) =>
      r.fulfill({
        json: {
          sources: 0,
          available: 0,
          working: 0,
          broken: 0,
          seasonal: 0,
          unknown: 0,
          overdue: 0,
          fountains: 0,
          businesses: 0,
          visits: 0,
          contributors: 0,
        },
      }),
    );
    const tile = await sharp({
      create: { width: 256, height: 256, channels: 3, background: "white" },
    })
      .png()
      .toBuffer();
    await page.route("https://tile.openstreetmap.org/**", (r) =>
      r.fulfill({ contentType: "image/png", body: tile }),
    );
  }
  page.on("response", (r) => {
    const url = new URL(r.url());
    if (url.hostname === "tile.openstreetmap.org" && r.ok())
      levels.add(url.pathname.split("/")[1]);
    if (r.status() >= 400) errors.push(r.status());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 90));
  });
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v2/locations", async (route) => {
    await pending;
    await route.fulfill({ json: { error: "unavailable" } });
  });
  await page.goto(process.env.BASE_URL || "http://localhost:3000");
  await expect(page.getByText("Loading locations…")).toBeVisible();
  await expect(page.locator(".skeleton")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".water-loading svg").first()).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(page.locator(".skeleton span").first()).toHaveCSS(
    "animation-name",
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  release();
  await expect(page.getByText("Locations unavailable")).toBeVisible();
  await page.route("**/api/v2/locations", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.getByRole("button", { name: "Try again" }).click();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 4000 });
  const level = async (z) =>
    expect.poll(() => levels.has(String(z)), { timeout: 8000 }).toBe(true);
  await level(13);
  if (process.env.ISOLATED_MAP === "1") {
    await page.locator(".impact summary").click();
    await expect(page.locator(".impact")).toContainText("0 available");
    await expect(page.locator(".impact")).toContainText(
      "0 out of service · 0 seasonally unavailable · 0 unconfirmed",
    );
    await page.locator(".impact summary").click();
  }
  for (const width of [1280, 800, 768, 320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator(".brand strong")).toHaveText("ARWater");
    await expect(page.locator("aside > .results + footer")).toContainText(
      "FSSP",
    );
    await expect(
      page.locator(
        ".maplibregl-ctrl-attrib a[href='https://www.openstreetmap.org/copyright']",
      ),
    ).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const box = (s) => document.querySelector(s).getBoundingClientRect();
          return (
            box("header>div").right <= box(".about").left &&
            box("canvas").height === box(".map").height &&
            document.documentElement.scrollWidth <= innerWidth
          );
        }),
      )
      .toBe(true);
  }
  await page.getByLabel("Language / Idioma").selectOption("es");
  await expect(
    page.getByRole("heading", { name: "Buscar agua potable" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Acercar" })).toBeVisible();
  await page.locator(".installation summary").click();
  await expect(page.locator(".installation")).toContainText("Agregar a inicio");
  await page.locator(".installation summary").click();
  await page.getByLabel("Language / Idioma").selectOption("en");
  await click("About");
  await click("Close");
  let searches = 0;
  await page.route("**/api/place", (r) => {
    searches++;
    expect(r.request().postData()).toBe("Isolated landmark");
    return r.fulfill({
      json: [{ point: [-94.42, 35.37], label: "Local fixture" }],
    });
  });
  await page.getByLabel("Search water listings").fill("Isolated landmark");
  expect(searches).toBe(0);
  await click("Search");
  await click("Near Local fixture");
  await expect(page.getByText(/distance from Local fixture/)).toBeVisible();
  await click("Near me");
  await expect(page.getByText(/distance from your position/)).toBeVisible();
  expect(searches).toBe(1);
  await click("Clear search and distance");
  await click("Return to Fort Smith");
  await page.waitForTimeout(600);
  for (const name of ["Fountains", "Businesses"]) {
    await click(name);
    await expect(page.getByRole("button", { name })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  }
  await expect(page.getByText("Choose a location type")).toBeVisible();
  await click("Fountains");
  await click("Businesses");
  await expect(page.getByText("No locations listed")).toBeVisible();
  await click("Zoom in");
  await level(14);
  await page.waitForTimeout(500);
  await click("Zoom out");
  await page.waitForTimeout(500);
  await click("Zoom out");
  await level(12);
  await page.waitForTimeout(500);
  await click("My location");
  await expect(page.locator(".dot")).toBeVisible();
  await level(16);
  await page.waitForTimeout(600);
  await click("Return to Fort Smith");
  await expect(page.locator(".dot")).toHaveCount(0);
  await expect(page.locator(".notice")).toHaveCount(0);
  await page.context().clearPermissions();
  await click("My location");
  await expect(page.locator(".notice")).toContainText("denied");
  if (process.env.ISOLATED_MAP === "1") {
    const fixtures = [
      "working",
      "seasonal_unavailable",
      "broken",
      "seasonal_unavailable",
      "working",
    ].map((operationalStatus, i) => ({
      id: crypto.randomUUID(),
      name: "Test " + i,
      address: "Isolated",
      directions: "Fixture",
      kind: "fountain",
      coordinates: [-94.42 + i * 0.001, 35.375],
      fieldVerified: true,
      freeWithoutPurchase: true,
      operationalStatus,
      classification: [
        "available",
        "seasonal",
        "broken",
        "unconfirmed",
        "unconfirmed",
      ][i],
      seasonalConfirmed: i === 1,
      nonpotable: i === 4,
      potableWaterConfirmed: i === 0,
      verifiedAt: new Date().toISOString(),
      dueAt: new Date(Date.now() + 86400000).toISOString(),
      hours: null,
      accessibility: null,
    }));
    await page.route("**/api/v2/locations", (r) =>
      r.fulfill({ json: fixtures }),
    );
    await page.reload();
    await expect(page.locator(".pin")).toHaveCount(5);
    await expect(
      page.locator(".pin[data-water=seasonal] svg path"),
    ).toHaveCount(1);
    await expect(
      page.locator(".water-filter [data-water=seasonal] svg path"),
    ).toHaveCount(1);
    const filter = page.getByLabel("Water availability");
    for (const [status, label] of Object.entries({
      available: "Available",
      seasonal: "Seasonally unavailable",
      broken: "Out of service",
      unconfirmed: "Unconfirmed",
    })) {
      await filter.selectOption(status);
      await expect(page.locator(".pin")).toHaveCount(
        status === "unconfirmed" ? 2 : 1,
      );
      await expect(page.locator(".pin").first()).toHaveAttribute(
        "aria-label",
        new RegExp(label),
      );
      await expect(page.locator(".site-row").first()).toContainText(label);
    }
    await expect(page.locator(".site-row").first()).toContainText(
      "Suspected seasonal closure",
    );
    await expect(page.locator(".site-row").last()).toContainText(
      "Do not drink",
    );
    await page.getByLabel("Language / Idioma").selectOption("es");
    await expect(page.locator(".pin").first()).toHaveAttribute(
      "aria-label",
      /Sin confirmar.*Posible cierre estacional/,
    );
    await expect(page.locator(".pin").last()).toHaveAttribute(
      "aria-label",
      /Sin confirmar.*No beber/,
    );
    await page.getByLabel("Language / Idioma").selectOption("en");
  }
  expect(errors).toEqual([]);
  console.log(
    "Passed responsive layout, attribution, About, filters, zoom, simulated GPS, home and permission denial",
    levels,
  );
} finally {
  await browser.close();
}
