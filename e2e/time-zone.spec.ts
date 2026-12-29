import { test, expect } from "@playwright/test";

/** The API sends UTC without a zone; people read it in their own. The API is answered here. */
const VIEWS = [
  { zone: "Asia/Riyadh", order: "Dec 29, 2026, 1:15 AM" },
  { zone: "Africa/Cairo", order: "Dec 29, 2026, 12:15 AM" },
  { zone: "America/New_York", order: "Dec 28, 2026, 5:15 PM" },
];

for (const { zone, order } of VIEWS) {
  test.describe(zone, () => {
    test.use({ storageState: { cookies: [], origins: [] }, timezoneId: zone });

    test("orders show the browser's time, and a voucher keeps its last day", async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("admin.lang", "en"));
      await page.route("**/api/v1/**", (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith("admin/me")) {
          return route.fulfill({ json: { admin_user_id: "00000000-0000-0000-0000-000000000002", email: "admin@example.test", full_name: "Test Admin", status: "active", scopes: ["*"] } });
        }
        const list = (item: object) => route.fulfill({ json: { items: [item], total: 1, offset: 0, limit: 25 } });
        if (path.endsWith("admin/orders")) {
          return list({ ref: "b2c:00000000-0000-0000-0000-000000000001", source: "b2c", status: "cancelled", payment_status: "cancelled", payment_provider: "stripe",
            customer_email: "buyer@example.test", amount_minor: 41600, currency_code: "USD", created_at: "2026-12-28T22:15:22.214152", follow_up_status: "new", invoice_count: 0 });
        }
        if (path.endsWith("admin/vouchers")) {
          return list({ voucher_id: "00000000-0000-0000-0000-000000000003", code: "GIFT-1", source: "manual", status: "active", initial_amount_minor: 1000, used_minor: 0, balance_minor: 1000,
            currency_code: "USD", created_at: "2026-12-28T22:15:22", expires_at: "2026-12-31T23:59:59" });
        }
        return route.fulfill({ json: path.endsWith("specialists") ? [] : { items: [], total: 0 } });
      });
      await page.goto("/sales/orders");
      await expect(page.locator("tbody").getByText(order)).toBeVisible();
      await page.goto("/sales/vouchers");
      await expect(page.locator("tbody").getByText("Dec 31, 2026")).toBeVisible();
    });
  });
}
