import { test, expect, type Page } from "@playwright/test";

/** «السلات المتروكة». The API is answered here, so nothing is read, written or e-mailed. */
test.use({ storageState: { cookies: [], origins: [] } });

const ID = "00000000-0000-0000-0000-000000000009";
const AT = "2026-12-28T10:00:00Z";
const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-0000-0000-000000000000`;
const SALES = ["admin:orders:read", "admin:emails:campaigns"];
const TEXT = { subject: "Your cart", preheader: "", heading: "Hello", paragraphs: ["Still yours."], button_label: "Go", button_url: "", support_button: false };

async function open(page: Page, { scopes = SALES, path = "/sales/abandoned" } = {}) {
  const writes: { method: string; path: string; body: Record<string, unknown> }[] = [];
  const reads: URL[] = [];
  await page.addInitScript(() => localStorage.setItem("admin.lang", "en"));
  const person = (n: number, name: string, more: object) => ({ customer_id: uuid(n), email: `${name}@example.test`, full_name: name, phone: null, country_code: "SA", at: AT, tries: 1, opted_out: false, subscriber: false, last_email_at: null, order: null, products: [], ...more });
  const order = { order_id: uuid(50), title: "Mastery Plus", product_type: "subscription", status: "payment_failed", amount: 399, currency_code: "USD", coupon: null, created_at: AT, provider: "stripe", failure_code: "insufficient_funds", failure_message: null };
  const lists: Record<string, object[]> = {
    unpaid: [person(1, "Sara", { order, tries: 3 }), person(2, "Omar", { just_now: true, order: { ...order, failure_code: null, status: "cancelled" } })],
    recovered: [person(3, "Nora", { order: { ...order, status: "paid", failure_code: null }, tries: 4, first_try_at: AT, emailed: true })],
    cart: [person(4, "Lama", { tries: 0, products: [{ product_id: uuid(60), title: "Excel", product_type: "course", added_at: AT, amount: 49, currency_code: "USD" }] })],
    wishlist: [],
  };
  const kind = { key: "cart_reminder", view: "cart", name: "Cart reminder", description: "Next day", wait_hours: 24, cap_days: 14, needs_coupon: false, message: TEXT };
  let automations: Record<string, unknown>[] = [];
  const preview = { ok: true, subject: "Your cart", html: "<html><body>Still yours.</body></html>", text: "", findings: { errors: [], warnings: [] }, context_source: "given" };

  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const at = decodeURIComponent(url.pathname.replace("/api/v1/", ""));
    const method = request.method();
    if (at === "admin/me") return route.fulfill({ json: { admin_user_id: ID, email: "admin@example.test", full_name: "Test Admin", status: "active", scopes } });
    if (at.endsWith("/preview")) return route.fulfill({ json: preview });
    if (method !== "GET") writes.push({ method, path: at, body: request.postDataJSON() });
    if (at === "admin/abandoned/summary") {
      return route.fulfill({ json: { days: 30, unpaid: { customers: 2, refused: 1, value: [{ currency_code: "USD", amount: 798 }] }, recovered: { customers: 1, after_email: 1, value: [], rate: 0.3333 }, cart: { customers: 1, value: [] }, wishlist: { customers: 0, value: [] } } });
    }
    if (at === "admin/abandoned/customers") {
      reads.push(url);
      const items = lists[url.searchParams.get("view") ?? ""];
      return route.fulfill({ json: { items, total: items.length, limit: 25, offset: 0 } });
    }
    if (at === "admin/abandoned/automations/reach") return route.fulfill({ json: { days: 30, customers: 7 } });
    if (at === "admin/abandoned/automations") {
      if (method === "GET") return route.fulfill({ json: { items: automations, kinds: [kind], placeholders: { name: "First name" }, result_days: 90 } });
      const made = { ...kind, rule_id: uuid(70), status: "draft", revision: 1, min_wait_hours: 2, subject: TEXT.subject, template_id: uuid(71), coupons: [], coupon_required: false, pending: 0, sent_customers: 0, paid_after: 0, updated_at: AT, ...request.postDataJSON() };
      automations = [made];
      return route.fulfill({ status: 201, json: made });
    }
    if (at.endsWith("/status")) {
      automations = automations.map((item) => ({ ...item, status: request.postDataJSON().status }));
      return route.fulfill({ json: automations[0] });
    }
    if (at === "admin/emails/campaigns/options") {
      return route.fulfill({ json: { order_statuses: {}, product_types: {}, statuses: {}, placeholders: {}, categories: {}, countries: [], currencies: [], max_recipients: 5000, presets: ["unpaid_order", "unpaid_coupon", "cart_reminder", "blank"].map((key) => ({ key, title: key, description: "", category: "marketing" })) } });
    }
    if (at === "admin/emails/campaigns" && method === "POST") return route.fulfill({ status: 201, json: { campaign_id: uuid(80) } });
    return route.fulfill({ json: { items: [], total: 0 } });
  });
  await page.goto(path);
  return { writes, reads };
}

test("filters the unpaid list and writes to the picked customers only", async ({ page }) => {
  const { writes, reads } = await open(page);
  await expect(page.getByRole("row", { name: /Sara/ })).toContainText("Not enough balance");
  await expect(page.getByRole("row", { name: /Omar/ })).toContainText("Didn't finish the Stripe page");
  await expect(page.getByRole("row", { name: /Omar/ })).toContainText("Under 2 hours ago");
  await expect(page.getByRole("row", { name: /Sara/ })).not.toContainText("Under 2 hours ago");
  await page.getByRole("combobox", { name: "Number of tries" }).click();
  await page.getByRole("option", { name: "3 tries or more" }).click();
  await expect.poll(() => reads.at(-1)?.searchParams.get("tries")).toBe("3");
  await page.getByRole("checkbox", { name: "Select Sara" }).check();
  await page.getByRole("button", { name: "E-mail selected (1)" }).click();
  await expect(page.getByRole("dialog")).toContainText("Orders under 2 hours old don't count");
  await page.getByRole("button", { name: /unpaid_coupon/ }).click();
  await page.getByRole("button", { name: "Continue to the message" }).click();
  await expect(page).toHaveURL(new RegExp(`/emails/campaigns/${uuid(80)}`));
  expect(writes[0].body).toMatchObject({ preset: "unpaid_coupon", audience: { among: [uuid(1)], orders_min: 3, order_days: 30 } });
});

test("the paid-after-tries and cart tabs", async ({ page }) => {
  const { writes } = await open(page, { path: "/sales/abandoned?tab=recovered" });
  await expect(page.getByRole("row", { name: /Nora/ })).toContainText("Got an e-mail before paying");
  await expect(page.getByRole("button", { name: "E-mail the whole list" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Carts" }).click();
  await expect(page.getByRole("row", { name: /Lama/ })).toContainText("Excel");
  await page.getByRole("button", { name: "E-mail the whole list" }).click();
  await page.getByRole("button", { name: "Continue to the message" }).click();
  await expect.poll(() => writes[0]?.body).toMatchObject({ preset: "cart_reminder", audience: { basket: "cart", basket_days: 30 } });
  await page.goto("/sales/abandoned?tab=wishlist");
  await expect(page.getByText("No wishlists match.")).toBeVisible();
});

test("adds an automatic e-mail, off until it is turned on", async ({ page }) => {
  const { writes } = await open(page, { path: "/sales/abandoned?tab=automations" });
  await page.getByRole("button", { name: "New automatic e-mail" }).click();
  await page.getByRole("button", { name: /Cart reminder/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("it would have applied to 7 customers")).toBeVisible();
  await dialog.getByLabel("Send after (hours)").fill("48");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("2 days after the last addition to the cart")).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toMatchObject({ kind: "cart_reminder", wait_hours: 48, cap_days: 14, coupons: [], coupon_required: false });
  await page.getByRole("button", { name: "Turn on" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("button", { name: "Turn off" })).toBeVisible();
  expect(writes[1]).toMatchObject({ path: `admin/abandoned/automations/${uuid(70)}/status`, body: { status: "active" } });
});

test("someone who only sees orders can look, not write", async ({ page }) => {
  await open(page, { scopes: ["admin:orders:read"] });
  await expect(page.getByRole("row", { name: /Sara/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /E-mail/ })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("tab", { name: /Automatic e-mails/ }).click();
  await expect(page.getByText("No automatic e-mails here yet.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "New automatic e-mail" })).toHaveCount(0);
});
