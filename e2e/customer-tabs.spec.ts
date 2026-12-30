import ExcelJS from "exceljs";
import { test, expect, type Page } from "@playwright/test";

/** The customer profile's tabs. The API is answered here, so nothing is read or written. */
test.use({ storageState: { cookies: [], origins: [] } });

const ID = "00000000-0000-0000-0000-000000000009";
const COUPON = { coupon_code: "LAUNCH35", coupon_name: "Launch offer", subtotal_minor: 20000, discount_minor: 6100, voucher_minor: 1000 };
const ALL = ["customers", "subscribers", "affiliates", "emails", "orders", "payments", "entitlements", "security", "ai-points"].map((name) => `admin:${name}:read`);

async function open(page: Page, path: string, { scopes = ALL, legacy = false, lang = "en" } = {}) {
  const calls: string[] = [];
  await page.addInitScript((value) => localStorage.setItem("admin.lang", value), lang);
  const customer = {
    ref: legacy ? "legacy:user:7" : `b2c:${ID}`, source: legacy ? "legacy" : "b2c", customer_id: legacy ? null : ID, legacy_user_id: legacy ? 7 : null,
    email: "sara@example.test", full_name: "Sara Ali", status: "active", created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z",
  };
  const order = (n: number, status: string, provider: string | null, product_titles: string[], extra: Record<string, unknown> = {}) => ({
    ref: `b2c:${n}`, order_id: `${n}0000000-0000`, source: "b2c", status, payment_status: "succeeded", payment_provider: provider, product_titles,
    amount_minor: 12900, currency_code: "USD", created_at: "2026-12-20T10:00:00Z", placed_at: null, invoice_count: 0, follow_up_status: "new", subtotal_minor: 12900, discount_minor: 0, voucher_minor: 0, tax_minor: 0, coupon_code: null, coupon_name: null, ...extra,
  });
  await page.route("**/api/v1/**", (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname.replace("/api/v1/", ""));
    calls.push(path);
    if (path === "admin/me") return route.fulfill({ json: { admin_user_id: ID, email: "admin@example.test", full_name: "Test Admin", status: "active", scopes } });
    if (path.endsWith("/360")) {
      return route.fulfill({ json: {
        customer, orders_count: 4, paid_orders_count: 2, lifetime_paid_minor: 25800, currency_code: "USD", invoice_count: 2, reward_points_balance: 0, entitlements: [],
        recent_orders: [order(1, "paid", "stripe", ["Sales course"], COUPON), order(2, "refunded", "tamara", ["HR diploma", "Excel", "Power BI", "SQL"]), order(3, "paid", "free", ["Free lab"]), order(4, "cancelled", null, [])],
      } });
    }
    if (path === "admin/orders/transactions") {
      // Two pages, to check that the export walks all of them.
      const offset = Number(new URL(route.request().url()).searchParams.get("offset"));
      const at = "2026-12-20T10:00:00Z";
      const line = { product_ref: null, product_type: "course", title: "=Sales course", quantity: 1, unit_amount_minor: 20000, total_amount_minor: 20000, currency_code: "USD", discount_minor: 7100 };
      const attempt = (id: string, status: string, failure_message: string | null) => ({ payment_attempt_id: id, provider: "stripe", payment_method: null, provider_session_id: `cs_${id}`, provider_payment_id: `pi_${id}`, amount_minor: 12900, currency_code: "USD", status, failure_code: failure_message ? "card_declined" : null, failure_message, created_at: at, updated_at: at });
      const payment = { ref: "b2c:p", source: "b2c", status: "partially_refunded", amount_minor: 12900, currency_code: "USD", provider: "stripe", created_at: at, updated_at: at, refunded_minor: 2900,
        attempts: [attempt("2", "succeeded", null), attempt("1", "failed", "Card declined")],
        refunds: [{ refund_id: ID, order_id: ID, payment_intent_id: ID, payment_attempt_id: null, provider: "stripe", provider_refund_id: "re_1", amount_minor: 2900, currency_code: "USD", reason: "Duplicate", status: "succeeded", processed_by: null, created_at: at }] };
      const legacy = { ref: "legacy:order:77", source: "legacy", status: "succeeded", amount_minor: 5000, currency_code: "USD", provider: "tamara", created_at: at, updated_at: at, provider_reference: "tamara-1", attempts: [], refunds: [], refunded_minor: 0 };
      const all = [
        { order: order(1, "partially_refunded", "stripe", ["=Sales course"], COUPON), lines: [line], payment, invoices: [{ invoice_number: "INV-1" }] },
        ...Array.from({ length: 100 }, () => ({ order: order(3, "paid", "free", ["Free lab"]), lines: [], payment: null, invoices: [] })),
        { order: { ...order(2, "paid", "tamara", ["Old course"]), source: "legacy", legacy_order_id: 77, discount_minor: null }, lines: [], payment: legacy, invoices: [] },
      ];
      return route.fulfill({ json: { items: all.slice(offset, offset + 100), total: all.length, limit: 100, offset } });
    }
    if (path === `admin/customers/${customer.ref}`) return route.fulfill({ json: customer });
    if (path.endsWith("/notes") || path.endsWith("/grants") || path.endsWith("/history")) return route.fulfill({ json: [] });
    return route.fulfill({ status: 404, json: { detail: "not in this test" } });
  });
  await page.goto(path.replace(":ref", encodeURIComponent(customer.ref)));
  await expect(page.getByRole("tab").first()).toBeVisible();
  return { calls };
}

const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });

test("one section at a time, loaded when opened and kept afterwards", async ({ page }) => {
  const { calls } = await open(page, "/customers/:ref", { scopes: [...ALL, "admin:customers:write"] });
  await expect(tab(page, "Diagnose a problem")).toHaveAttribute("aria-selected", "true");
  await expect(heading(page, "Profile")).toHaveCount(0);
  expect(calls.some((path) => path.endsWith("/notes"))).toBe(false);

  await tab(page, "Customer info").click();
  await expect(heading(page, "Profile")).toBeVisible();
  await expect(heading(page, "Internal notes")).toBeVisible();
  await expect(heading(page, "Diagnose the customer's problem")).toBeHidden();
  await page.getByRole("textbox", { name: "New note" }).fill("half-written note");

  await tab(page, "Product access").click();
  await expect(heading(page, "Access given by admins")).toBeVisible();
  await expect(heading(page, "Profile")).toBeHidden();
  await tab(page, "Customer info").click();
  await expect(page.getByRole("textbox", { name: "New note" })).toHaveValue("half-written note");
});

test("recent orders show the products and the payment method", async ({ page }) => {
  await open(page, "/customers/:ref");
  await tab(page, "Recent orders").click();
  await expect(page).toHaveURL(/\?tab=orders$/);
  const rows = page.getByRole("tabpanel").locator("tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("Sales course");
  await expect(rows.nth(0)).toContainText("Stripe");
  await expect(rows.nth(1)).toContainText("HR diploma");
  await expect(rows.nth(1)).toContainText("+ 2 more");
  await expect(rows.nth(1)).toContainText("Tamara");
  await expect(rows.nth(2)).toContainText("Free");
  await expect(rows.nth(0)).toContainText(/LAUNCH35.*Launch offer.*Off.*61\.00.*Voucher.*10\.00/s);
  await expect(rows.nth(1)).toContainText("No coupon");

  await page.reload();
  await expect(tab(page, "Recent orders")).toHaveAttribute("aria-selected", "true");
  await page.getByPlaceholder("Search order id, product or coupon").fill("power bi");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("HR diploma");
  await page.getByPlaceholder("Search order id, product or coupon").fill("launch");
  await expect(rows).toHaveCount(1);
  await page.getByPlaceholder("Search order id, product or coupon").fill("");
  await page.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "Cancelled" }).click();
  await expect(rows).toHaveCount(1);
});

test("the export holds every order with its coupon, payment attempts and refunds", async ({ page }) => {
  await open(page, "/customers/:ref?tab=orders");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export all orders with details" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^customer-orders-00000000-\d{4}-\d\d-\d\d\.xlsx$/);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(await file.path());
  expect(book.worksheets.map((sheet) => sheet.name)).toEqual(["Orders", "Products", "Payments", "Refunds"]);
  // Each sheet: title, two lines about the export, a blank row, the headers, then the rows.
  const read = (name: string) => {
    const [headers, ...rows] = book.getWorksheet(name)!.getSheetValues().slice(5).map((row) => (row as unknown[]).slice(1));
    return rows.map((row) => Object.fromEntries((headers as string[]).map((header, index) => [header, row[index] ?? null])));
  };
  const orders = read("Orders");
  expect(orders).toHaveLength(102);
  expect(orders[0]).toMatchObject({ "Coupon used?": "Yes", "Coupon code": "LAUNCH35", "Coupon name": "Launch offer", "Before discount": 200, "Coupon discount": 61, "Paid by voucher": 10, Total: 129, Refunded: 29, "Payment method": "Stripe", "Invoice numbers": "INV-1", Products: "=Sales course" });
  expect(orders[1]).toMatchObject({ "Coupon used?": "No", "Coupon code": null });
  expect(orders[101]).toMatchObject({ "Order ID": "77", "Coupon discount": null, System: "Legacy" });
  expect(read("Products")).toMatchObject([{ Product: "=Sales course", "Before discount": 200, "Coupon and voucher": 71, Net: 129 }]);
  expect(read("Payments")).toMatchObject([
    { Status: "Succeeded", "Gateway payment ID": "pi_2" },
    { Status: "Failed", "Failure reason": "Card declined" },
    { "Order ID": "77", "Payment method": "Tamara", "Gateway payment ID": "tamara-1" },
  ]);
  expect(read("Refunds")).toMatchObject([{ Amount: 29, Reason: "Duplicate", "Gateway refund ID": "re_1" }]);
});

test("tabs follow the account and the admin's permissions", async ({ page }) => {
  await open(page, "/customers/:ref?tab=behaviour", { scopes: ["admin:customers:read"] });
  // Not allowed to see that section: the first one opens instead.
  await expect(tab(page, "Diagnose a problem")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "Account behaviour (30 days)")).toHaveCount(0);
  await expect(tab(page, "Emails")).toHaveCount(0);
  // The full export carries payment references, so it needs the orders and payments permissions.
  await tab(page, "Recent orders").click();
  await expect(page.getByRole("tabpanel").locator("tbody tr")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Export all orders with details" })).toHaveCount(0);

  await page.unrouteAll();
  await open(page, "/customers/:ref", { legacy: true });
  await expect(page.getByRole("tab")).toHaveText(["Customer info", "Recent orders", "Product access"]);
});

test("Arabic: every tab is in sight on desktop, and a phone scrolls them sideways", async ({ page }) => {
  await open(page, "/customers/:ref?tab=orders", { lang: "ar" });
  const list = page.getByRole("tablist", { name: "أقسام ملف العميل" });
  await expect(list.getByRole("tab")).toHaveCount(10);
  await expect(page.getByRole("columnheader", { name: "طريقة الدفع" })).toBeVisible();
  expect(await list.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("ar-desktop.png"), fullPage: true });

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(page.getByRole("columnheader", { name: "طريقة الدفع" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("ar-phone.png"), fullPage: true });
  // Opened from a link, the last tab is in sight inside its row.
  await page.goto(page.url().replace("tab=orders", "tab=emails"));
  const last = list.getByRole("tab", { selected: true });
  await expect(last).toHaveText("البريد وواتساب");
  await list.evaluate((node) => window.scrollTo(0, node.getBoundingClientRect().top + window.scrollY - 200));
  await expect(last).toBeInViewport({ ratio: 0.9 });
});
