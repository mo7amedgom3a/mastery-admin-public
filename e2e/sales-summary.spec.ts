import ExcelJS from "exceljs";
import { test, expect, type Page } from "@playwright/test";

/** The sales team's customer summary. The API is answered here, so nothing is read or written. */
test.use({ storageState: { cookies: [], origins: [] } });

const ID = "00000000-0000-0000-0000-000000000009";
const AT = "2026-12-20T10:00:00Z";
/** What the sales team's policy holds today: no payments permission, no customer delete. */
const SALES = ["admin:customers:read", "admin:customers:create", "admin:customers:update", "admin:entitlements:read", "admin:entitlements:manage", "admin:orders:read", "admin:catalog:read"];

const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-0000-0000-000000000000`;
type Line = { id: number; type: string; title: string; total: number; discount?: number };

async function open(page: Page, { scopes = SALES, lang = "en", path = "/sales/summary" } = {}) {
  const writes: { path: string; body: unknown }[] = [];
  await page.addInitScript((value) => localStorage.setItem("admin.lang", value), lang);
  const sara = { ref: `b2c:${ID}`, source: "b2c", customer_id: ID, email: "sara@example.test", full_name: "Sara Ali", phone: "+966500000001", status: "active", created_at: AT };
  const sam = { ...sara, ref: `b2c:${uuid(8)}`, customer_id: uuid(8), email: "sam@example.test", full_name: "Sam Noor", phone: null };
  const old = { ...sara, ref: "legacy:user:7", source: "legacy", customer_id: null, legacy_user_id: 7, email: "old@example.test", full_name: "Old Account" };
  const people = [sara, sam, old];

  const row = (n: number, status: string, provider: string | null, lines: Line[], extra: Record<string, unknown> = {}) => {
    const total = lines.reduce((sum, line) => sum + line.total - (line.discount ?? 0), 0);
    return {
      order: { ref: `b2c:${uuid(n)}`, order_id: uuid(n), source: "b2c", status, payment_provider: provider, product_titles: lines.map((line) => line.title), amount_minor: total, currency_code: "SAR", created_at: AT, placed_at: AT, invoice_count: 0, discount_minor: 0, voucher_minor: 0, coupon_code: null, coupon_name: null, ...extra },
      lines: lines.map((line) => ({ product_ref: `b2c:${uuid(line.id)}`, product_id: uuid(line.id), product_type: line.type, title: line.title, quantity: 1, unit_amount_minor: line.total, total_amount_minor: line.total, discount_minor: line.discount ?? 0, currency_code: "SAR" })),
      payment: null, invoices: [],
    };
  };
  const orders = [
    row(1, "paid", "stripe", [{ id: 101, type: "course", title: "Sales course", total: 20000, discount: 5000 }], { coupon_code: "LAUNCH35", coupon_name: "Launch offer", discount_minor: 5000 }),
    row(2, "partially_refunded", "tamara", [{ id: 102, type: "package", title: "HR package", total: 90000 }, { id: 103, type: "course", title: "Excel", total: 10000 }]),
    row(3, "paid", "free", [{ id: 104, type: "diploma", title: "Gift diploma", total: 0 }]),
    row(4, "pending_payment", "stripe", [{ id: 105, type: "course", title: "Never paid", total: 7000 }]),
    row(5, "paid", "free", [{ id: 106, type: "subscription", title: "Gift plan", total: 0 }]),
  ];
  const access = (n: number, order: number | null, product: number, title: string, source = "order") => ({ entitlement_id: uuid(n), customer_id: ID, product_id: uuid(product), product_title: title, source_type: source, source_id: uuid(order ?? 999), status: "active", starts_at: AT, expires_at: null, fulfillments: [], extensions: [], events: [] });
  const entitlements = [
    access(201, 1, 101, "Sales course"), access(202, 2, 102, "HR package"), access(203, 2, 107, "Inside the package"), access(204, 2, 103, "Excel"),
    access(205, 3, 104, "Gift diploma"), access(206, null, 108, "Imported course", "legacy_enrollment"),
  ];
  const grant = (order: number, product: number, title: string, type: string) => ({ order_id: uuid(order), product_id: uuid(product), slug: "x", product_type: type, title, reason: "Paid by bank transfer", granted_by: "mazen@example.test", granted_at: AT, status: "active", expires_at: null });
  const grants = [grant(3, 104, "Gift diploma", "diploma"), grant(5, 106, "Gift plan", "subscription")];
  const page_ = <T,>(items: T[]) => ({ items, total: items.length, limit: 100, offset: 0 });

  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = decodeURIComponent(url.pathname.replace("/api/v1/", ""));
    if (request.method() !== "GET" && path !== "admin/me" && request.headers()["content-type"]?.includes("json")) writes.push({ path, body: request.postDataJSON() });
    if (path === "admin/me") return route.fulfill({ json: { admin_user_id: ID, email: "admin@example.test", full_name: "Test Admin", status: "active", scopes } });
    if (path === "admin/customers") {
      const query = url.searchParams.get("query") ?? "";
      return route.fulfill({ json: page_(people.filter((item) => `${item.email} ${item.phone}`.includes(query))) });
    }
    if (path === "admin/orders/transactions") return route.fulfill({ json: page_(url.searchParams.get("customer_ref") === "legacy:user:7" ? [{ ...row(9, "paid", "tamara", [{ id: 109, type: "course", title: "Old course", total: 5000 }]) }] : orders) });
    const revoked = /^admin\/entitlements\/(.+)\/revoke$/.exec(path);
    if (revoked) {
      const item = entitlements.find((found) => found.entitlement_id === revoked[1])!;
      item.status = "revoked";
      return route.fulfill({ json: { changed: true, entitlement: item } });
    }
    if (path.endsWith("/entitlements")) return route.fulfill({ json: page_(entitlements) });
    if (path.endsWith("/grant-options")) return route.fulfill({ json: [{ product_id: uuid(110), slug: "new", title: "New course", product_type: "course", status: "published", owned: false }] });
    if (path.endsWith("/grants/batch")) {
      orders.unshift(row(6, "paid", "free", [{ id: 110, type: "course", title: "New course", total: 0 }]));
      entitlements.push(access(207, 6, 110, "New course"));
      grants.unshift(grant(6, 110, "New course", "course"));
      return route.fulfill({ status: 201, json: { grants, granted: [uuid(110)], skipped: [] } });
    }
    if (path.endsWith("/grants")) return route.fulfill({ json: grants });
    const person = people.find((item) => path === `admin/customers/${item.ref}`);
    return person ? route.fulfill({ json: person }) : route.fulfill({ status: 404, json: { detail: "not in this test" } });
  });
  await page.goto(path);
  return { writes };
}

const search = (page: Page) => page.getByRole("searchbox", { name: /Find a customer|بحث عن عميل/ });
const bought = (page: Page) => page.locator("section", { has: page.getByRole("heading", { name: "Purchases and added products" }) }).locator("tbody tr");
const rowOf = (page: Page, name: string) => bought(page).filter({ hasText: name });

test("searching the email shows contact details, products, payment method, date, amount and coupon", async ({ page }) => {
  await open(page);
  await search(page).fill("sara@example.test");
  await expect(page.getByRole("heading", { name: "Sara Ali" })).toBeVisible();
  await expect(page.getByText("+966500000001")).toBeVisible();
  await expect(bought(page)).toHaveCount(5);
  await expect(rowOf(page, "Sales course")).toContainText(/Stripe.*2026.*150\.00.*LAUNCH35.*50\.00.*Active/s);
  await expect(rowOf(page, "HR package")).toContainText(/Tamara.*900\.00.*Order total.*1,000\.00.*No coupon/s);
  await expect(rowOf(page, "Gift diploma")).toContainText(/Added by staff.*mazen@example\.test.*Paid by bank transfer/s);
  await expect(page.getByText("Never paid")).toHaveCount(0);
  await expect(page.locator("section", { has: page.getByRole("heading", { name: "Access from other sources" }) }).locator("tbody tr")).toHaveText([/Imported course.*Imported from LMS/s]);

  // The link holds the customer, so it can be sent to a colleague or reloaded.
  await page.reload();
  await expect(bought(page)).toHaveCount(5);
  // A new search leaves this customer.
  await search(page).fill("nobody@example.test");
  await expect(page.getByText("No customer with this email or phone.")).toBeVisible();
  await expect(bought(page)).toHaveCount(0);
});

test("a partial search lists the customers to pick from, and Enter opens a single one", async ({ page }) => {
  await open(page);
  await search(page).fill("sa");
  await expect(page.getByText("Type a customer's email to start.")).toBeVisible();
  await search(page).fill("example.test");
  await expect(page.getByRole("button", { name: /^Open / })).toHaveCount(3);
  await page.getByRole("button", { name: "Open sam@example.test" }).click();
  await expect(page.getByRole("heading", { name: "Sam Noor" })).toBeVisible();
  await search(page).fill("sara@");
  await expect(page.getByRole("button", { name: "Open sara@example.test" })).toBeVisible();
  await search(page).press("Enter");
  await expect(page.getByRole("heading", { name: "Sara Ali" })).toBeVisible();
});

test("a product is added from the page and appears in the list", async ({ page }) => {
  const { writes } = await open(page, { path: `/sales/summary?customer=b2c:${ID}` });
  await page.getByRole("button", { name: "Add a product" }).click();
  await page.getByRole("checkbox", { name: /New course/ }).check();
  await page.getByRole("textbox", { name: "Reason" }).fill("Bank transfer");
  await page.getByRole("button", { name: "Grant access", exact: true }).click();
  await expect(bought(page)).toHaveCount(6);
  await expect(rowOf(page, "New course")).toContainText("Added by staff");
  expect(writes).toMatchObject([{ path: `admin/customers/b2c:${ID}/grants/batch`, body: { product_ids: [uuid(110)], reason: "Bank transfer" } }]);
});

test("removing a package also removes what is inside it, and nothing else", async ({ page }) => {
  const { writes } = await open(page, { path: `/sales/summary?customer=b2c:${ID}` });
  await page.getByRole("button", { name: "Remove HR package" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Inside the package");
  await expect(dialog).not.toContainText("Excel");
  await expect(dialog.getByRole("button", { name: "Remove", exact: true })).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Reason" }).fill("Bought by mistake");
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(rowOf(page, "HR package")).toContainText("Revoked");
  await expect(rowOf(page, "Excel")).toContainText("Active");
  await expect(page.getByRole("button", { name: "Remove HR package" })).toHaveCount(0);
  expect(writes).toEqual([202, 203].map((n) => ({ path: `admin/entitlements/${uuid(n)}/revoke`, body: { reason: "Bought by mistake" } })));
});

test("the page follows the permissions, and an old-system account is read only", async ({ page }) => {
  await open(page, { path: `/sales/summary?customer=b2c:${ID}`, scopes: ["admin:customers:read", "admin:orders:read"] });
  await expect(bought(page)).toHaveCount(5);
  await expect(page.getByRole("columnheader", { name: "Access" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Add a product|^Remove/ })).toHaveCount(0);

  await page.unrouteAll();
  await open(page, { path: "/sales/summary?customer=legacy:user:7", scopes: ["*"] });
  await expect(page.getByText("This account is still on the old system")).toBeVisible();
  await expect(rowOf(page, "Old course")).toContainText("Tamara");
  await expect(page.getByRole("button", { name: /Add a product|^Remove/ })).toHaveCount(0);

  await page.unrouteAll();
  await open(page, { path: `/sales/summary?customer=b2c:${ID}`, scopes: ["admin:orders:read"] });
  await expect(page.getByText("This page needs permission to view customers.")).toBeVisible();
});

test("the Excel file holds what accounting needs", async ({ page }) => {
  await open(page, { path: `/sales/summary?customer=b2c:${ID}` });
  await expect(bought(page)).toHaveCount(5);
  await page.getByRole("button", { name: /Export/ }).first().click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /Excel/ }).first().click();
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(await (await download).path());
  const text = JSON.stringify(book.worksheets[0].getSheetValues());
  for (const value of ["Sales course", "Stripe", "Tamara", "LAUNCH35", "sara@example.test", "+966500000001", "Added by staff"]) expect(text).toContain(value);
});

test("Arabic on desktop and phone", async ({ page }) => {
  await open(page, { lang: "ar" });
  await expect(page.getByRole("link", { name: "الملخص", exact: true }).first()).toBeVisible();
  await search(page).fill("sara@example.test");
  await expect(page.getByRole("columnheader", { name: "طريقة الدفع" })).toBeVisible();
  await expect(page.getByText("LAUNCH35")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("ar-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(page.getByText("LAUNCH35")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("ar-phone.png"), fullPage: true });
});
