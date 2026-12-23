import { expect, test } from "@playwright/test";

import { fingerprint } from "./support";

/** The Studio's instructor picker (list on focus, forgiving search) and its storefront preview. Nothing is saved. */
// A B2C-only course (ids from 1000000000 up) has no LMS page behind it, but previews as its real page too.
for (const linked of [true, false]) test(`studio: pick an instructor and see the preview (${linked ? "LMS" : "B2C-only"} course)`, async ({ page }) => {
  const products = await page.request.get("/api/v1/admin/catalog/products", {
    params: { product_type: "course", source: "b2c", limit: 100 },
    headers: fingerprint,
  });
  expect(products.ok(), await products.text()).toBeTruthy();
  const items = (await products.json()).items as { ref: string; slug: string | null }[];
  const ref = items.find((item) => /^course-\d{1,9}$/.test(item.slug ?? "") === linked)?.ref ?? "";
  test.skip(!ref, "No such course in this database");

  page.setDefaultTimeout(15_000);
  // The Studio autosaves: keep the draft untouched.
  await page.route("**/api/v1/admin/**", (route) =>
    ["PUT", "PATCH", "DELETE"].includes(route.request().method()) ? route.abort() : route.fallback(),
  );
  await page.goto(`/learning/catalog/${encodeURIComponent(ref)}/studio`);
  await page.getByRole("tab", { name: /بيانات الصفحة|Page Details/ }).click();

  const box = page.getByRole("combobox", { name: /إضافة مدرب|Add an instructor/ });
  await box.click();
  const options = page.getByRole("option");
  await expect(options.first()).toBeVisible();
  expect(await options.count()).toBeGreaterThan(20);
  await page.screenshot({ path: test.info().outputPath("open.png") });

  // Spelling variants and word order do not matter.
  await box.fill("العيسي احمد");
  await expect(options.first()).toContainText("أحمد العيسى");
  await box.press("ArrowDown");
  await box.press("Enter");
  await expect(page.locator(".ma-studio-list")).toContainText("أحمد العيسى");
  await expect(box).toHaveValue("");

  await box.fill("هيام طلال");
  await expect(page.getByText(/لا يوجد مدرب مفعّل باسم|No active instructor matches/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("empty.png") });
  await box.press("Escape");

  const frame = page.frameLocator(".ma-studio-preview__frame");
  await expect(page.locator(".ma-studio-preview__state")).toHaveCount(0, { timeout: 40_000 });
  await expect(frame.locator("body")).toContainText("أحمد العيسى", { timeout: 15_000 });
  await page.screenshot({ path: test.info().outputPath("preview.png") });
});
