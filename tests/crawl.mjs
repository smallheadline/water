// Run via tests/portal.mjs with the isolated public RPC fixture.
import { expect } from "@playwright/test";
import sharp from "sharp";

export async function crawl(browser, origin, id, listed) {
  const page = await browser.newPage({
    baseURL: origin,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 720 },
    userAgent: "Googlebot",
  });
  page.setDefaultTimeout(3000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, (r) => r.abort());
  const path = "/location/" + id;
  const sitemap = async () => (await page.request.get("/sitemap.xml")).text();
  listed(false);
  expect(await sitemap()).not.toContain(id);
  listed(true);
  const xml = await sitemap();
  expect(xml).not.toMatch(/PRIVATE|fixture|admin|login|api|volunteer/);
  const preview = await sharp(
    await (await page.request.get("/social.png")).body(),
  ).metadata();
  expect([preview.width, preview.height]).toEqual([1200, 630]);
  for (const url of [
    "/admin",
    "/admin/service/export",
    "/login/register",
    "/admin/manage",
    "/api/profile/image",
    "/login",
    "/volunteer/submissions",
    "/volunteer/apply",
    "/api/admin/evidence/" + id + "/1",
    "/offline.html",
  ]) {
    const r = await page.request.get(url, { maxRedirects: 0 });
    expect(r.headers()["x-robots-tag"], url).toContain("noindex");
  }
  const base = xml.match(/<loc>(https:\/\/[^/]+)/)?.[1];
  if (process.env.NEXT_PUBLIC_SITE_URL)
    expect(base).toBe(process.env.NEXT_PUBLIC_SITE_URL);
  if (base) expect(xml.match(/<loc>/g)).toHaveLength(8);
  const proof = await page.request.get("/indexnow.txt");
  if (base === "https://arwater.org") {
    expect(await proof.text()).toBe("a1".repeat(16));
    expect(proof.headers()["x-robots-tag"]).toContain("noindex");
  } else expect(proof.status()).toBe(404);
  for (const es of [false, true]) {
    const lang = es ? "es" : "en";
    const prefix = es ? "/es" : "";
    for (const route of ["/", "/about", "/directory", path]) {
      const spanish = route === "/" ? "/es" : "/es" + route;
      const url = es ? spanish : route;
      const res = await page.goto(url);
      expect(res.status(), url).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("h1")).toBeVisible();
      await expect(
        page.locator("meta[name=google-site-verification]"),
      ).toHaveCount(1);
      expect(await page.content()).not.toContain("PRIVATE FIXTURE");
      await expect(page.locator("noscript a[lang]")).toHaveAttribute(
        "href",
        es ? route : spanish,
      );
      if (base) {
        expect(xml).toContain("<loc>" + base + url + "</loc>");
        for (const [l, p] of [
          ["en", route],
          ["es", spanish],
          ["x-default", route],
        ]) {
          await expect(
            page.locator("head link[hreflang=" + l + "]"),
          ).toHaveAttribute("href", base + p);
          expect(xml).toContain('hreflang="' + l + '" href="' + base + p + '"');
        }
        await expect(page.locator("link[rel=canonical]")).toHaveAttribute(
          "href",
          base + url,
        );
        await expect(page.locator("meta[name=robots]")).toHaveAttribute(
          "content",
          "index, follow",
        );
        await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
          "content",
          base + "/social.png",
        );
        await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
          "content",
          "summary_large_image",
        );
      }
      const schema = () =>
        page
          .locator('script[type="application/ld+json"]')
          .textContent()
          .then(JSON.parse);
      if (route === "/") {
        await expect(page.locator(".map-guide")).toContainText(
          es ? "fuentes públicas" : "public drinking fountains",
        );
        await expect(page.locator(".text-mode")).toHaveAttribute(
          "href",
          prefix + "/directory",
        );
        if (base) {
          const [web, org] = (await schema())["@graph"];
          expect(web.name).toBe("ARWater");
          expect(org.name).toBe("Fort Smith Students for Progress");
          expect(org.areaServed.name).toBe("Fort Smith");
        }
      }
      if (route === "/directory") {
        await expect(page.locator("article a.saved-link")).toHaveAttribute(
          "href",
          prefix + path,
        );
        await expect(page.locator("article a.saved-link")).toHaveAccessibleName(
          /Isolated/,
        );
      }
      if (route === path) {
        const status = es ? "Fuera de servicio" : "Out of service";
        expect(await page.title()).toContain(status);
        await expect(page.locator("article")).toContainText(status);
        await expect(page.locator("meta[name=description]")).toHaveAttribute(
          "content",
          new RegExp(status),
        );
        const place = await schema();
        expect(place.description).toContain(status);
        expect(place.geo["@type"]).toBe("GeoCoordinates");
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        url,
      ).toBe(true);
    }
  }
  listed(false);
  expect(await sitemap()).not.toContain(id);
  for (const url of [path, "/es" + path]) {
    const response = await page.goto(url);
    expect(response.status()).toBe(404);
    expect(await page.content()).not.toContain("Fixture address");
    await expect(page.locator("link[rel=canonical]")).toHaveCount(0);
    await expect(
      page.locator("meta[name=robots][content*=noindex]").first(),
    ).toHaveCount(1);
  }
  listed(true);
  await page.close();
  console.log(
    "Passed bilingual HTML without JS, search metadata, social image, privacy headers and sitemap changes.",
  );
}
