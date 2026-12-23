import { expect, test } from "@playwright/test";

/**
 * Coupon form → product picker: cards, server search, published products only, and a product already on
 * the coupon that is no longer on sale is flagged so it can be removed (MLTD15 pointed at archived products).
 */
test("the coupon product picker lists published products as cards", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/sales/coupons/new");
  const picker = page.locator(".ma-pp");
  await expect(picker).toBeVisible();
  const results = picker.locator(".ma-pp__grid--results .ma-pp-card");
  await expect(results.first()).toBeVisible();
  await expect(picker.locator(".ma-pp__grid--results .ma-pp-card[data-off]")).toHaveCount(0);

  await picker.locator(".ma-pp__types").getByRole("button", { name: "بث مباشر", exact: true }).click();
  await expect(results.first()).toBeVisible();
  const liveTypes = await picker.locator(".ma-pp__grid--results .ma-pp-card__type").allInnerTexts();
  expect(liveTypes.every((label) => label.includes("بث مباشر"))).toBeTruthy();

  const first = results.first();
  const title = await first.locator(".ma-pp-card__title").innerText();
  await first.click();
  await expect(picker.locator(".ma-pp__selected .ma-pp-card")).toHaveCount(1);
  await expect(picker.locator(".ma-pp__selected .ma-pp-card__title")).toHaveText(title);
  await page.screenshot({ path: "test-results/coupon-product-picker.png", fullPage: false });

  await picker.locator(".ma-pp__selected .ma-pp-card").click();
  await expect(picker.locator(".ma-pp__selected")).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
