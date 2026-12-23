import { test, expect, type Page } from "@playwright/test";

/** The orders and payments date filter. The API is answered here, so nothing is read or written. */
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: "Asia/Riyadh" });

const NOW = new Date("2026-12-23T12:00:00Z");

async function open(page: Page, path: string, lang: "en" | "ar" = "en") {
  const requests: URL[] = [];
  await page.clock.setFixedTime(NOW);
  await page.addInitScript((value) => localStorage.setItem("admin.lang", value), lang);
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.replace("/api/v1/", "");
    if (name === "admin/me") {
      return route.fulfill({ json: { admin_user_id: "00000000-0000-0000-0000-000000000002", email: "admin@example.test", full_name: "Test Admin", status: "active", scopes: ["admin:orders:read", "admin:payments:read"] } });
    }
    if (name.startsWith("admin/orders") || name.startsWith("admin/payments")) requests.push(url);
    const offset = Number(url.searchParams.get("offset") ?? 0), limit = Number(url.searchParams.get("limit") ?? 25);
    const total = name === "admin/payments" ? 60 : 0;
    const items = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({
      ref: `b2c:${offset + i}`, order_ref: null, source: "b2c", provider: "stripe", status: "succeeded", order_status: "paid",
      customer_email: `buyer${offset + i}@example.test`, amount_minor: 12900, currency_code: "USD", created_at: "2026-12-20T10:00:00Z",
    }));
    return route.fulfill({ json: { items, total, offset, limit } });
  });
  await page.goto(path);
  const last = (suffix: string) => {
    const url = requests.filter((item) => item.pathname.endsWith(suffix)).at(-1);
    return url ? [url.searchParams.get("start"), url.searchParams.get("end"), Number(url.searchParams.get("offset"))] : null;
  };
  return { last };
}

const trigger = (page: Page) => page.getByRole("button", { name: /^(Period|الفترة):/ });
const day = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("orders: quick picks, last N days, and clearing", async ({ page }) => {
  const api = await open(page, "/sales/orders");
  await expect(trigger(page)).toHaveText("All dates");
  for (const [name, start] of [["Last 3 days", "2026-12-21"], ["Last week", "2026-12-17"], ["Today", "2026-12-23"], ["This month", "2026-12-01"]]) {
    await trigger(page).click();
    await page.getByRole("button", { name, exact: true }).click();
    await expect(trigger(page)).toHaveText(name);
    await expect.poll(() => api.last("/admin/orders")).toEqual([start, "2026-12-23", 0]);
  }
  await trigger(page).click();
  const days = page.getByRole("spinbutton", { name: "Number of days" });
  await days.fill("0");
  await expect(page.getByRole("button", { name: "Apply" })).toBeDisabled();
  await days.fill("12");
  await days.press("Enter");
  await expect.poll(() => api.last("/admin/orders")).toEqual(["2026-12-12", "2026-12-23", 0]);
  await trigger(page).click();
  await page.getByRole("button", { name: "All dates", exact: true }).click();
  await expect(trigger(page)).toHaveText("All dates");
  // Back to no dates: that answer may come from the cache, so the table view asks again.
  await page.reload();
  await expect.poll(() => api.last("/admin/orders")).toEqual([null, null, 0]);
});

test("payments: a range by clicks, in either order, goes back to page 1 and stays across tabs", async ({ page }) => {
  const api = await open(page, "/sales/payments");
  await expect.poll(() => api.last("/admin/payments")).toEqual([null, null, 0]);
  await page.getByRole("button", { name: /next|التالي/i }).first().click();
  await expect.poll(() => api.last("/admin/payments")).toEqual([null, null, 25]);

  await trigger(page).click();
  await expect(day(page, "Thursday, December 24, 2026")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled();
  await page.getByRole("button", { name: "Previous month" }).click();
  await day(page, "Friday, November 20, 2026").click();
  await expect(page.getByText("Pick the other day")).toBeVisible();
  await day(page, "Tuesday, November 10, 2026").click();
  await expect.poll(() => api.last("/admin/payments")).toEqual(["2026-11-10", "2026-11-20", 0]);
  await expect(trigger(page)).toHaveText(/Nov 10\s*–\s*20, 2026/);

  await page.getByRole("tab", { name: "Failed payments" }).click();
  await expect.poll(() => api.last("/payments/failures")).toEqual(["2026-11-10", "2026-11-20", 0]);
  await page.getByRole("tab", { name: "Refunds" }).click();
  await expect.poll(() => api.last("/payments/refunds")).toEqual(["2026-11-10", "2026-11-20", 0]);
});

test("a range by dragging, by keyboard, and a single day", async ({ page }) => {
  const api = await open(page, "/sales/payments");
  await trigger(page).click();
  await day(page, "Wednesday, December 2, 2026").hover();
  await page.mouse.down();
  await day(page, "Tuesday, December 8, 2026").hover();
  await day(page, "Tuesday, December 15, 2026").hover();
  await page.mouse.up();
  await expect.poll(() => api.last("/admin/payments")).toEqual(["2026-12-02", "2026-12-15", 0]);

  await trigger(page).click();
  await day(page, "Tuesday, December 15, 2026").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(() => api.last("/admin/payments")).toEqual(["2026-12-15", "2026-12-23", 0]);

  await trigger(page).click();
  await day(page, "Sunday, December 6, 2026").click();
  await day(page, "Sunday, December 6, 2026").click();
  await expect.poll(() => api.last("/admin/payments")).toEqual(["2026-12-06", "2026-12-06", 0]);
});

test("Arabic: weeks run right to left, on desktop and on a phone", async ({ page }) => {
  const api = await open(page, "/sales/payments", "ar");
  await trigger(page).click();
  const box = async (n: number) => (await page.locator("[data-day]").nth(n - 1).boundingBox())!;
  // 6 December 2026 is a Sunday, the first day of the week: right of the 7th.
  expect((await box(6)).x).toBeGreaterThan((await box(7)).x);
  await page.locator("[data-day]").nth(6).click();
  await page.locator("[data-day]").nth(14).hover();
  await page.waitForTimeout(450);
  await page.screenshot({ path: test.info().outputPath("ar-desktop.png") });
  await page.locator("[data-day]").nth(14).click();
  await expect.poll(() => api.last("/admin/payments")).toEqual(["2026-12-07", "2026-12-15", 0]);

  await page.setViewportSize({ width: 375, height: 800 });
  await trigger(page).click();
  await page.waitForTimeout(450);
  const popover = (await page.locator(".ma-daterange").boundingBox())!;
  expect(popover.x).toBeGreaterThanOrEqual(0);
  expect(popover.x + popover.width).toBeLessThanOrEqual(375);
  await page.screenshot({ path: test.info().outputPath("ar-phone.png") });
});
