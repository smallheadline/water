import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import sharp from "sharp";
export async function registration(page, origin, email, sample, id) {
  const submit = async (name) => {
    await page.waitForTimeout(1600);
    await page.getByRole("button", { name, exact: true }).click();
  };
  await page.goto("/login/register");
  const picker = page.getByLabel("Language / Idioma");
  await page.getByLabel("Language / Idioma").selectOption("es");
  await expect(page.getByText("Crear cuenta")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  for (const language of ["en", "es"]) {
    await page.goto("/login/register");
    await picker.selectOption(language);
    await page.locator("input[name=email]").fill(email);
    await page.locator("input[name=password]").fill("local-test-only");
    await page.locator("input[name=username]").fill("Walker");
    await page.getByRole("checkbox").check();
    await submit(language === "es" ? "Registrarme" : "Register");
    await expect(page).toHaveURL(origin + "/login/register?step=sent");
  }
  // Switching the local UI cannot overwrite the addressee's language on resend.
  await picker.selectOption("en");
  for (const code of ["000000", "876543"]) {
    if (code === "876543") {
      await page.getByLabel("Email address").last().fill(email);
      await submit("Resend code");
      await expect(page).toHaveURL(origin + "/login/register?step=sent");
    }
    await page.getByLabel("Email address").first().fill(email);
    await page.getByLabel("Email code").fill(code);
    await submit("Verify and sign in");
    await expect(page).toHaveURL(
      origin +
        (code === "000000"
          ? "/login/register?step=expired"
          : "/login?status=verified"),
    );
  }
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("local-test-only");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(origin + "/volunteer/onboarding");
  await expect(page.locator("[name=username]")).toHaveValue("Walker");
  for (const value of ["permission", "measured", "private", "report"])
    await page.locator('input[value="' + value + '"]').check();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Complete orientation" }).click();
  await expect(page.getByText(/Provisional · Submit/)).toBeVisible();
  await page.goto("/volunteer/profile");
  const large = await sharp(randomBytes(1250 * 1200 * 3), {
    raw: { width: 1250, height: 1200, channels: 3 },
  })
    .png()
    .toBuffer();
  expect(large.length).toBeGreaterThan(4 * 1024 * 1024);
  await page.locator("input[type=file]").setInputFiles({
    name: "fixture.png",
    mimeType: "image/png",
    buffer: large,
  });
  const pending = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/profile/image") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Upload profile picture" }).click();
  const response = await pending;
  expect(response.status()).toBe(200);
  await expect(page).toHaveURL(origin + "/volunteer/profile?status=saved");
  const path = "/api/profile/image?id=" + id;
  const image = await page.request.get(path);
  expect(image.status()).toBe(200);
  expect(image.headers()["cache-control"]).toContain("no-store");
  const meta = await sharp(await image.body()).metadata();
  expect(meta.width).toBe(256);
  expect(meta.exif).toBeUndefined();
  await page.getByText("Remove picture", { exact: true }).click();
  await page.getByLabel(/Remove this picture/).check();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect
    .poll(async () => (await page.request.get(path)).status())
    .toBe(404);
  console.log(
    "Signup, expired OTP, resend, verification, orientation and private image lifecycle passed.",
  );
}
