import { expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
export async function distribution(browser, origin, id, unpublish) {
  const page = await browser.newPage({
    baseURL: origin,
    viewport: { width: 320, height: 720 },
    permissions: ["geolocation"],
    geolocation: { latitude: 0, longitude: 0 },
  });
  page.setDefaultTimeout(6500);
  const tiles = [];
  await page.route("https://tile.openstreetmap.org/**", (r) => {
    tiles.push(r.request().url());
    return r.abort();
  });
  await page.goto("/directory");
  await expect(page.locator("article")).toContainText("Original text");
  await page.locator(".installation summary").click();
  await expect(page.locator(".installation")).toContainText(
    "Public directory saved for offline use.",
  );
  await page.context().setOffline(true);
  await expect(page.locator("article")).toContainText("Last known status");
  await page.context().setOffline(false);
  await page.getByRole("searchbox").fill("nothing");
  await expect(page.locator("article")).toHaveCount(0);
  await page.getByRole("button", { name: "Near me" }).click();
  await expect(page.getByLabel("Water availability")).toHaveValue("available");
  await expect(page.locator("article")).toHaveCount(0);
  await page.getByLabel("Water availability").selectOption("broken");
  await expect(page.locator("article")).toContainText("Out of service");
  await expect(page.locator(".directions")).toHaveCount(0);
  await page.getByLabel("Language / Idioma").selectOption("es");
  await expect(page.locator("article")).toContainText("Fuera de servicio");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const path = "/es/location/" + id;
  await expect(page).toHaveURL(origin + "/es/directory");
  await expect(page.locator("article a.saved-link")).toHaveAttribute(
    "href",
    path,
  );
  await page.goto(path + "?secret=ignored");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.locator("article")).toContainText("Original text");
  const schema = JSON.parse(
    await page.locator("script[type='application/ld+json']").textContent(),
  );
  expect(schema.name).toBe("Isolated <Test>");
  expect(JSON.stringify(schema)).not.toContain("PRIVATE FIXTURE");
  expect(await page.content()).not.toContain("PRIVATE FIXTURE");
  const canonical = await page
    .locator("link[rel=canonical]")
    .getAttribute("href", { timeout: 1000 })
    .catch(() => null);
  const url = canonical || origin + path;
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  const robots = await (await page.request.get("/robots.txt")).text();
  if (canonical) {
    expect(robots).toContain(new URL(canonical).origin + "/sitemap.xml");
    expect(sitemap).toContain(canonical);
    expect(schema.url).toBe(canonical);
    await expect(page.locator("meta[property='og:url']")).toHaveAttribute(
      "content",
      canonical,
    );
  } else {
    expect(robots).toContain("Disallow: /");
    await expect(page.locator("meta[name=robots]")).toHaveAttribute(
      "content",
      /noindex/,
    );
  }
  expect(sitemap).not.toMatch(/localhost|\/admin|\/login|\/volunteer|\/api\//);
  expect(new URL(url).pathname).toBe(path);
  expect(new URL(url).search).toBe("");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data) => {
        window.shared = data;
      },
    }),
  );
  await page.getByRole("button", { name: "Compartir" }).click();
  expect(await page.evaluate(() => window.shared)).toEqual({ url });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value) => {
          window.copied = value;
        },
      },
    });
  });
  await page.getByRole("button", { name: "Compartir" }).click();
  await expect(page.getByText("Enlace copiado.")).toBeVisible();
  expect(await page.evaluate(() => window.copied)).toBe(url);
  const filePromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar QR" }).click();
  const file = await filePromise;
  expect(file.suggestedFilename()).toBe("fs-water-" + id + ".svg");
  const svg = await readFile(await file.path(), "utf8");
  expect(svg).toContain("<svg");
  expect(svg).not.toContain("secret");
  await page.locator(".problem summary").click();
  await page.getByRole("button", { name: "Enviar informe" }).click();
  await expect(page.locator(".problem")).toContainText("pendiente de revisión");
  await page.goto("/es/about");
  await expect(page.locator("article")).toContainText("Negocios participantes");
  unpublish();
  expect(await (await page.request.get("/sitemap.xml")).text()).not.toContain(
    path,
  );
  await page.goto(path);
  await expect(page.getByText("Ficha no disponible")).toBeVisible();
  await expect(page.locator("script[type='application/ld+json']")).toHaveCount(
    0,
  );
  expect(await page.content()).not.toContain("Fixture address");
  expect(tiles).toEqual([]);
  await page.close();
  console.log(
    "Passed low-data navigation, Spanish, destination-only QR/sharing, reports and unpublished link checks.",
  );
}
