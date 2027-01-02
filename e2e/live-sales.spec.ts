import { test, expect, type Page } from "@playwright/test";

/** «الدبلومات المباشرة» in sales. The API is answered here, so nothing is read or written. */
test.use({ storageState: { cookies: [], origins: [] } });

const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-0000-0000-000000000000`;
const COHORT = uuid(23);
const PRODUCT = uuid(1);
const SALES = ["admin:orders:read", "admin:orders:write", "admin:customers:read", "admin:catalog:read", "admin:live_diplomas:manage"];

const stats = (over = {}) => ({ seats_sold: 0, paid_seats: 0, given_seats: 0, refunded_seats: 0, gross_usd: 0, refunds_usd: 0, net_usd: 0, average_usd: null, to_collect_usd: 0, unconverted_orders: 0, awaiting_course_seats: 0, tried: 0, completion_percent: null, waiting: 0, saved: 0, ...over });
const sold = stats({ seats_sold: 3, paid_seats: 2, given_seats: 1, gross_usd: 1406, net_usd: 1406, average_usd: 703, to_collect_usd: 495, awaiting_course_seats: 2, tried: 2, completion_percent: 50, waiting: 2, saved: 1 });
const days = [{ day: "2026-12-20", seats: 1, net_usd: 416 }, { day: "2026-12-31", seats: 2, net_usd: 990 }];
const person = (n: number, name: string, over = {}) => ({ customer_id: uuid(n), email: `${name.toLowerCase()}@example.test`, full_name: `${name} Ali`, phone: `+96650000000${n % 10}`, whatsapp: null, country_code: "SA", ...over });

async function open(page: Page, path: string, { scopes = SALES, lang = "en" } = {}) {
  const calls: { method: string; path: string; body: unknown; search: string }[] = [];
  await page.addInitScript((value) => localStorage.setItem("admin.lang", value), lang);
  const cohort = { product_id: PRODUCT, cohort_id: COHORT, cohort_number: 23, title: null, page_title: "Tourism Mastery", status: "open", starts_at: "2027-02-01T15:00:00Z", ends_at: "2027-02-06T18:00:00Z", dates_confirmed: true, timezone_name: "Asia/Riyadh", weeks_count: 1, seat_capacity: 30, seats_taken: 3, seats_available: 27, lms_reference_id: null, enrollment_opens_at: null as string | null, enrollment_closes_at: null, notify_waitlist_on_open: true, price_usd: 990, sessions: [], can_enroll: true, collects_whatsapp: true, on_page: true, image_url: null, brochure_url: null };
  const summary = { ...cohort, stats: sold };
  const past = { ...summary, cohort_id: uuid(22), cohort_number: 22, status: "ended", starts_at: "2026-05-01T15:00:00Z", ends_at: "2026-05-06T18:00:00Z", lms_reference_id: "900", seats_taken: 0, stats: stats() };
  const overview = { stats: sold, days, diplomas: [
    { product_id: PRODUCT, slug: "live-cmtd", title: "Tourism Mastery", status: "published", price_usd: 990, imported_students: 41, stats: sold, cohorts: [summary, past] },
    { product_id: uuid(2), slug: "live-smp", title: "Sales Mastery", status: "published", price_usd: 990, imported_students: 0, stats: stats({ seats_sold: 1, paid_seats: 1, net_usd: 416, gross_usd: 416 }), cohorts: [] },
  ] };
  const sale = (n: number, who: object, over = {}) => ({ ...who, order_id: uuid(n), order_ref: `b2c:${uuid(n)}`, kind: "seat", status: "paid", sold_at: "2026-12-31T10:51:00Z", seats: 1, amount_minor: 99000, refunded_minor: 0, currency_code: "USD", usd_rate: null, coupon_code: null, payment_provider: "stripe", acquired_via: "paid", given_by: null, given_reason: null, with_certificate: false, awaiting_course: true, follow_up_status: "new", contract_id: null, contract_status: null, payments_made: null, payments_count: null, to_collect_minor: 0, ...over });
  const detail = {
    product_id: PRODUCT, product_ref: `b2c:${PRODUCT}`, slug: "live-cmtd", title: "Tourism Mastery", published: true, cohort, stats: sold, days,
    sales: [
      sale(101, person(11, "Sara", { whatsapp: "+966511111111" })),
      sale(102, person(12, "Sam"), { amount_minor: 156000, currency_code: "SAR", usd_rate: 0.26667, payment_provider: "tamara", coupon_code: "FRIENDS", with_certificate: true, contract_id: uuid(500), payments_made: 1, payments_count: 3, to_collect_minor: 185600 }),
      sale(103, person(13, "Huda"), { amount_minor: 0, acquired_via: "team", given_by: "Mazen Adel", given_reason: "Bank transfer", payment_provider: "free", awaiting_course: false }),
    ],
    attempts: [
      { ...person(14, "Omar"), tries: 3, first_at: "2026-12-28T10:00:00Z", last_at: "2026-12-29T10:00:00Z", order_id: uuid(104), order_ref: `b2c:${uuid(104)}`, status: "payment_failed", amount_minor: 99000, currency_code: "USD", usd_rate: null, coupon_code: null, payment_provider: "stripe", failure_code: "insufficient_funds", stop_reason: null, follow_up_status: "new" },
      { ...person(15, "Lina"), tries: 1, first_at: "2026-12-27T10:00:00Z", last_at: "2026-12-27T10:00:00Z", order_id: uuid(105), order_ref: `b2c:${uuid(105)}`, status: "cancelled", amount_minor: 99000, currency_code: "USD", usd_rate: null, coupon_code: null, payment_provider: "stripe", failure_code: "tamara_declined", stop_reason: "price", follow_up_status: "in_progress" },
      { ...person(19, "Zaid"), tries: 2, first_at: "2026-12-26T10:00:00Z", last_at: "2026-12-26T10:00:00Z", order_id: uuid(106), order_ref: `b2c:${uuid(106)}`, status: "payment_failed", amount_minor: 99000, currency_code: "USD", usd_rate: null, coupon_code: null, payment_provider: "tamara", failure_code: "tamara_declined", stop_reason: null, follow_up_status: "new" },
    ],
    waitlist: [
      { ...person(16, "Nora"), waitlist_id: uuid(601), requested_cohort_id: COHORT, status: "waiting", joined_at: "2026-12-10T10:00:00Z", emailed_at: null, bought: false },
      { ...person(17, "Adel"), waitlist_id: uuid(602), requested_cohort_id: null, status: "notified", joined_at: "2026-12-11T10:00:00Z", emailed_at: "2026-12-12T10:00:00Z", bought: false },
      { ...person(11, "Sara"), waitlist_id: uuid(603), requested_cohort_id: null, status: "waiting", joined_at: "2026-12-09T10:00:00Z", emailed_at: null, bought: true },
    ],
    saved: [{ ...person(18, "Mona"), places: ["cart", "wishlist"], added_at: "2026-12-15T10:00:00Z" }],
  };
  const order = { ref: `b2c:${uuid(101)}`, order_id: uuid(101), source: "b2c", status: "paid", payment_status: "succeeded", payment_provider: "stripe", customer_ref: `b2c:${uuid(11)}`, customer_email: "sara@example.test", product_titles: ["Tourism Mastery"], amount_minor: 99000, currency_code: "USD", acquired_via: "paid", follow_up_status: "new", created_at: "2026-12-31T10:51:00Z", placed_at: "2026-12-31T10:51:00Z", invoice_count: 0, discount_minor: 0, voucher_minor: 0, live_cohorts: [{ cohort_id: COHORT, cohort_number: 23 }] };
  const line = { product_ref: `b2c:${PRODUCT}`, product_id: PRODUCT, product_type: "live_diploma", title: "Tourism Mastery", quantity: 1, unit_amount_minor: 99000, total_amount_minor: 99000, discount_minor: 0, currency_code: "USD", cohort_id: COHORT, cohort_number: 23 };

  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = decodeURIComponent(url.pathname.replace("/api/v1/", ""));
    if (path.includes("live-diplomas")) calls.push({ method: request.method(), path, body: request.postData() ? request.postDataJSON() : null, search: url.search });
    if (path === "admin/me") return route.fulfill({ json: { admin_user_id: uuid(9), email: "admin@example.test", full_name: "Test Admin", status: "active", scopes } });
    if (path === "admin/sales/live-diplomas") return route.fulfill({ json: overview });
    if (path === `admin/sales/live-diplomas/cohorts/${COHORT}`) return route.fulfill({ json: detail });
    if (path.endsWith("/enrollment")) { cohort.status = "closed"; return route.fulfill({ json: cohort }); }
    if (path.endsWith("/notify-waitlist")) return route.fulfill({ json: { sent: 1, pending: 1, disabled: false } });
    if (path.includes("/waitlist/")) { detail.waitlist[0].status = "cancelled"; return route.fulfill({ json: {} }); }
    if (path.endsWith("/lms-courses")) return route.fulfill({ json: [] });
    if (path.endsWith(`/cohorts/${COHORT}`) && request.method() === "PUT") return route.fulfill({ json: cohort });
    if (path === "admin/orders") return route.fulfill({ json: { items: [order], total: 1, limit: 25, offset: 0 } });
    if (path === "admin/orders/transactions") return route.fulfill({ json: { items: [{ order, lines: [line], payment: null, invoices: [] }], total: 1, limit: 100, offset: 0 } });
    if (path === `admin/orders/${order.ref}`) return route.fulfill({ json: { ...order, lines: [line], invoices: [], transactions: [] } });
    if (path.endsWith("/entitlements")) return route.fulfill({ json: { items: [], total: 0, limit: 100, offset: 0 } });
    if (path.endsWith("/grants") || path.includes("/scheduled-access")) return route.fulfill({ json: [] });
    if (path === `admin/customers/b2c:${uuid(11)}`) return route.fulfill({ json: { ref: `b2c:${uuid(11)}`, source: "b2c", ...person(11, "Sara"), status: "active", created_at: "2026-12-01T00:00:00Z" } });
    return route.fulfill({ status: 404, json: { detail: "not in this test" } });
  });
  await page.goto(path);
  return calls;
}

const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };

test("the diplomas page shows every diploma's sales and opens a cohort", async ({ page }) => {
  const calls = await open(page, "/sales/live-diplomas");
  await expect(page.getByRole("link", { name: "Live diplomas", exact: true })).toBeVisible();
  await expect(page.getByText("$1,406.00").first()).toBeVisible();
  await expect(page.getByText("50% of those who started finished")).toBeVisible();
  await expect(page.getByText("Students from the old system 41")).toBeVisible();
  await expect(page.getByRole("link", { name: "Cohort 22" })).toHaveCount(0);
  await page.getByRole("button", { name: "Show past cohorts (1)" }).click();
  await expect(page.getByRole("link", { name: "Cohort 22" })).toBeVisible();
  await shot(page, "overview-en");
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect.poll(() => calls.some((call) => call.search.includes("start=") && call.search.includes("end="))).toBe(true);
  await page.getByRole("link", { name: "Cohort 23" }).click();
  await expect(page).toHaveURL(new RegExp(`/sales/live-diplomas/${COHORT}$`));
});

test("a cohort shows its buyers, who stopped and why, who waits and who saved it", async ({ page }) => {
  await open(page, `/sales/live-diplomas/${COHORT}`);
  await expect(page.getByText("2 paid seats wait for the LMS course")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sales page" })).toHaveAttribute("href", /\/live\/live-cmtd\/23$/);
  const table = page.getByRole("tabpanel");
  await expect(table.getByRole("link", { name: "WhatsApp +966511111111" })).toHaveAttribute("href", "https://wa.me/966511111111");
  await expect(table.getByText("$416.01")).toBeVisible();
  await expect(table.getByText("Instalment 1 of 3")).toBeVisible();
  await expect(table.getByText("Mazen Adel")).toBeVisible();
  await shot(page, "cohort-en");
  await page.getByRole("tab", { name: "Didn't finish paying (3)" }).click();
  await expect(table.getByText("Not enough balance")).toBeVisible();
  await expect(table.getByText("Tamara refused the order")).toBeVisible();
  await expect(table.getByText("Too much at once")).toBeVisible(); // their own answer comes before the bank's
  await shot(page, "cohort-unfinished-en");
  await page.getByRole("tab", { name: "Waiting list (2)" }).click();
  await expect(table.getByText("Bought")).toBeVisible();
  await expect(table.getByText("Any coming cohort")).toHaveCount(2);
  await page.getByRole("tab", { name: "Cart & wishlist (1)" }).click();
  await expect(table.getByText("Cart · Wishlist")).toBeVisible();
});

test("the sales team manages the cohort from here", async ({ page }) => {
  const calls = await open(page, `/sales/live-diplomas/${COHORT}?tab=waiting`);
  const table = page.getByRole("tabpanel");
  await table.getByRole("button", { name: "Remove Nora Ali from the list" }).click();
  await expect(table.getByRole("button", { name: "Restore" })).toBeVisible();
  expect(calls.find((call) => call.method === "PATCH")).toMatchObject({ path: `admin/catalog/live-diplomas/live-cmtd/waitlist/${uuid(601)}`, body: { status: "cancelled" } });
  // The e-mail goes only after a confirmation.
  await table.getByRole("button", { name: "E-mail the list" }).click();
  expect(calls.some((call) => call.path.endsWith("/notify-waitlist"))).toBe(false);
  await page.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Sent: 1 · on the way: 1")).toBeVisible();

  await page.getByRole("tab", { name: "Manage the cohort" }).click();
  await page.getByLabel("Seats", { exact: true }).fill("40");
  await page.getByRole("button", { name: "Save cohort" }).click();
  await expect.poll(() => calls.find((call) => call.method === "PUT" && call.path.endsWith(COHORT))?.body).toMatchObject({ seat_capacity: 40, status: "open" });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByText("Closed", { exact: true }).first()).toBeVisible();
  await expect(page.getByLabel("Status", { exact: true })).toHaveText("Closed"); // the open form follows
});

test("staff who only read orders see the cohort and can't change it", async ({ page }) => {
  await open(page, `/sales/live-diplomas/${COHORT}?tab=manage`, { scopes: ["admin:orders:read"] });
  await expect(page.getByRole("tab", { name: "Buyers (3)" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Manage the cohort" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Close", exact: true })).toHaveCount(0);
});

test("an order says which cohort it belongs to", async ({ page }) => {
  await open(page, "/sales/orders");
  await expect(page.getByRole("link", { name: "Cohort 23" })).toHaveAttribute("href", `/sales/live-diplomas/${COHORT}`);
  await page.goto(`/sales/orders/${encodeURIComponent(`b2c:${uuid(101)}`)}`);
  await expect(page.getByRole("link", { name: "Cohort 23" })).toBeVisible();
  await page.goto(`/sales/summary?customer=${encodeURIComponent(`b2c:${uuid(11)}`)}`);
  await expect(page.getByRole("link", { name: "Cohort 23" })).toBeVisible();
  await shot(page, "summary-en");
});

test("Arabic, on a phone, nothing runs off the screen", async ({ page }) => {
  await open(page, "/sales/live-diplomas", { lang: "ar" });
  await expect(page.getByRole("heading", { name: "الدبلومات المباشرة" })).toBeVisible();
  await shot(page, "overview-ar");
  await page.goto(`/sales/live-diplomas/${COHORT}`);
  await expect(page.getByRole("tab", { name: "المشترون (3)" })).toBeVisible();
  await shot(page, "cohort-ar");
  await page.getByRole("tab", { name: "إدارة الدفعة" }).click();
  await shot(page, "cohort-manage-ar");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/sales/live-diplomas", `/sales/live-diplomas/${COHORT}`]) {
    await page.goto(path);
    await expect(page.getByText("صافي المبيعات").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await shot(page, path.endsWith("diplomas") ? "overview-phone" : "cohort-phone");
  }
});
