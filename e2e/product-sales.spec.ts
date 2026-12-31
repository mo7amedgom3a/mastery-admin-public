import { test, expect, type Page } from "@playwright/test";

/** «مبيعات المنتجات». The API is answered here, so nothing is read or written. */
test.use({ storageState: { cookies: [], origins: [] } });

const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-0000-0000-000000000000`;
const [LIVE, COURSE, COHORT, OLD] = [uuid(1), uuid(2), uuid(23), uuid(22)];
const stats = (over = {}) => ({ seats_sold: 0, paid_seats: 0, given_seats: 0, refunded_seats: 0, gross_usd: 0, refunds_usd: 0, net_usd: 0, average_usd: null, to_collect_usd: 0, unconverted_orders: 0, awaiting_course_seats: 0, tried: 0, completion_percent: null, waiting: 0, saved: 0, ...over });
const both = stats({ seats_sold: 2, paid_seats: 2, gross_usd: 1980, net_usd: 1980, average_usd: 990, tried: 1, completion_percent: 66.7, waiting: 1, saved: 1 });
const one = stats({ seats_sold: 1, paid_seats: 1, gross_usd: 990, net_usd: 990, average_usd: 990, tried: 1, completion_percent: 50, waiting: 1 });
const person = (n: number, name: string) => ({ customer_id: uuid(n), email: `${name.toLowerCase()}@example.test`, full_name: `${name} Ali`, phone: `+96650000000${n % 10}`, whatsapp: null, country_code: "SA" });
const order = (n: number, who: object, over = {}) => ({ ...who, order_id: uuid(n), order_ref: `b2c:${uuid(n)}`, kind: "seat", status: "paid", sold: true, sold_at: "2026-12-31T10:51:00Z", seats: 1, amount_minor: 99000, refunded_minor: 0, currency_code: "USD", usd_rate: null, coupon_code: null, payment_provider: "stripe", payment_status: "succeeded", failure_code: null, acquired_via: "paid", given_by: null, given_reason: null, with_certificate: false, awaiting_course: false, follow_up_status: "new", contract_id: null, contract_status: null, payments_made: null, payments_count: null, to_collect_minor: 0, cohort_id: COHORT, cohort_number: 23, ...over });
const attempt = { ...person(14, "Omar"), tries: 2, first_at: "2026-12-28T10:00:00Z", last_at: "2026-12-29T10:00:00Z", order_id: uuid(104), order_ref: `b2c:${uuid(104)}`, status: "payment_failed", amount_minor: 99000, currency_code: "USD", usd_rate: null, coupon_code: null, payment_provider: "stripe", failure_code: "insufficient_funds", stop_reason: null, follow_up_status: "new" };
const cohort = (id: string, number: number, status: string, numbers: object) => ({ cohort_id: id, cohort_number: number, title: null, status, starts_at: "2027-02-01T15:00:00Z", ends_at: "2027-02-06T18:00:00Z", dates_confirmed: true, enrollment_opens_at: null, enrollment_closes_at: null, seat_capacity: 30, seats_taken: 1, lms_reference_id: null, price_usd: 990, stats: numbers });

async function open(page: Page, path: string, { scopes = ["admin:orders:read", "admin:customers:read", "admin:catalog:read"], lang = "en" } = {}) {
  const calls: string[] = [];
  await page.addInitScript((value) => localStorage.setItem("admin.lang", value), lang);
  const row = (id: string, title: string, type: string, numbers: object, over = {}) => ({ product_id: id, slug: `p-${id.slice(6, 8)}`, title, title_en: null, product_type: type, status: "published", price: 990, currency_code: "USD", stats: numbers, ...over });
  const live = row(LIVE, "دبلوم التسويق السياحي", "live_diploma", both, { title_en: "Tourism Mastery" });
  const course = row(COURSE, "أساسيات الإدارة", "course", stats({ saved: 1 }));
  const list = { stats: both, products: [live, course, row(uuid(3), "دورة لم يشترها أحد", "course", stats())] };
  const whole = {
    ...live, product_ref: `b2c:${LIVE}`, is_live: true, cohort_id: null, cohorts: [cohort(COHORT, 23, "open", one), cohort(OLD, 22, "ended", stats({ seats_sold: 1, net_usd: 990 }))],
    days: [{ day: "2026-12-20", seats: 1, net_usd: 990 }, { day: "2026-12-31", seats: 1, net_usd: 990 }],
    path: { wishlist: 2, cart: 4, started: 3, bought: 2, guest_carts: 1 },
    orders: [order(101, person(11, "Sara")), order(102, person(12, "Sam"), { cohort_id: OLD, cohort_number: 22, currency_code: "SAR", amount_minor: 371250, usd_rate: 0.26667 }), order(104, person(14, "Omar"), { status: "payment_failed", sold: false, payment_status: "failed", failure_code: "insufficient_funds" })],
    attempts: [attempt],
    interest: [
      { ...person(18, "Mona"), cart_at: "2026-12-15T10:00:00Z", in_cart: true, wishlist_at: "2026-12-14T10:00:00Z", in_wishlist: false, added_at: "2026-12-15T10:00:00Z", cohort_number: 23, outcome: "none" },
      { ...person(11, "Sara"), cart_at: null, in_cart: false, wishlist_at: "2026-12-10T10:00:00Z", in_wishlist: true, added_at: "2026-12-10T10:00:00Z", cohort_number: null, outcome: "bought" },
    ],
    waitlist: [{ ...person(16, "Nora"), waitlist_id: uuid(601), requested_cohort_id: null, status: "waiting", joined_at: "2026-12-10T10:00:00Z", emailed_at: null, bought: false }],
  };
  const narrowed = { ...whole, cohort_id: COHORT, stats: one, path: { ...whole.path, cart: 2, started: 2, bought: 1 }, orders: [whole.orders[0], whole.orders[2]], interest: [whole.interest[0]] };
  const plain = { ...course, product_ref: `b2c:${COURSE}`, is_live: false, cohort_id: null, cohorts: [], days: [], path: { wishlist: 0, cart: 1, started: 0, bought: 0, guest_carts: 0 }, orders: [], attempts: [], interest: [], waitlist: [] };
  const behavior = { bucket: "day", start: null, end: null, views: 320, unique_viewers: 80, wishlist_adds: 2, wishlist_removes: 0, cart_adds: 4, cart_removes: 0, points: [{ period: "2026-12-19", views: 200, wishlist_adds: 0, wishlist_removes: 0, cart_adds: 0, cart_removes: 0 }, { period: "2026-12-31", views: 120, wishlist_adds: 0, wishlist_removes: 0, cart_adds: 0, cart_removes: 0 }] };

  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    const path = decodeURIComponent(url.pathname.replace("/api/v1/", ""));
    if (path.includes("sales/products") || path.endsWith("/behavior")) calls.push(path + url.search);
    if (path === "admin/me") return route.fulfill({ json: { admin_user_id: uuid(9), email: "admin@example.test", full_name: "Test Admin", status: "active", scopes } });
    if (path === "admin/sales/products") return route.fulfill({ json: list });
    if (path === `admin/sales/products/${LIVE}`) return route.fulfill({ json: url.searchParams.get("cohort_id") === COHORT ? narrowed : whole });
    if (path === `admin/sales/products/${COURSE}`) return route.fulfill({ json: plain });
    if (path.endsWith("/behavior")) return route.fulfill({ json: behavior });
    return route.fulfill({ status: 404, json: { detail: "not in this test" } });
  });
  await page.goto(path);
  return calls;
}

const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };

test("any product is found by name, by type, and opened", async ({ page }) => {
  const calls = await open(page, "/sales/products");
  const table = page.getByRole("table");
  await expect(table.getByRole("link", { name: "دبلوم التسويق السياحي" })).toBeVisible();
  await expect(table.getByRole("link", { name: "دورة لم يشترها أحد" })).toHaveCount(0); // nothing happened to it
  await shot(page, "products-en");
  const search = page.getByRole("searchbox", { name: "Search by product name" });
  await search.fill("tourism");
  await expect(table.getByRole("link")).toHaveCount(1);
  await search.fill("دوره"); // spelled without the dots
  await expect(table.getByRole("link", { name: "دورة لم يشترها أحد" })).toBeVisible();
  await search.fill("");
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect.poll(() => calls.some((call) => call.startsWith("admin/sales/products?") && call.includes("start="))).toBe(true);
  await table.getByRole("link", { name: "دبلوم التسويق السياحي" }).click();
  await expect(page).toHaveURL(new RegExp(`/sales/products/${LIVE}\\?period=today$`));
});

test("a product shows its money, the path to buying and everyone on it", async ({ page }) => {
  await open(page, `/sales/products/${LIVE}`);
  await expect(page.getByText("$1,980.00").first()).toBeVisible();
  await expect(page.getByText("Visited the page")).toBeVisible();
  await expect(page.getByText("67% of the step before")).toBeVisible();
  await expect(page.getByText("Added to a wishlist: 2 · carts of visitors not signed in: 1")).toBeVisible();
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByRole("link", { name: "Sara Ali" })).toBeVisible();
  await page.getByRole("button", { name: "Page views", exact: true }).click();
  await shot(page, "product-en");
  await page.getByRole("tab", { name: "Orders & payments (3)" }).click();
  await expect(panel.getByText("Not enough balance")).toBeVisible();
  await expect(panel.getByRole("link", { name: "Cohort 22" })).toBeVisible();
  await shot(page, "product-orders-en");
  await page.getByRole("tab", { name: "Didn't finish paying (1)" }).click();
  await expect(panel.getByText("Omar Ali")).toBeVisible();
  await page.getByRole("tab", { name: "Cart & wishlist (2)" }).click();
  await expect(panel.getByText("Hasn't started paying")).toBeVisible();
  await expect(panel.getByText("no longer there")).toBeVisible();
  await page.getByRole("tab", { name: "Waiting list (1)" }).click();
  await expect(panel.getByText("Nora Ali")).toBeVisible();
});

test("a live diploma is narrowed to one cohort, and back", async ({ page }) => {
  const calls = await open(page, `/sales/products/${LIVE}?tab=cohorts`);
  await page.getByRole("tabpanel").getByRole("button", { name: "Cohort 23" }).click();
  await expect(page).toHaveURL(new RegExp(`cohort=${COHORT}`));
  await expect(page.getByText("$990.00").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Open and manage cohort 23" })).toHaveAttribute("href", `/sales/live-diplomas/${COHORT}`);
  await expect(page.getByText("Visited the page")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Buyers (1)" })).toBeVisible();
  expect(calls.some((call) => call.includes(`cohort_id=${COHORT}`))).toBe(true);
  await shot(page, "product-cohort-en");
  await page.reload();
  await page.getByRole("button", { name: "Cohort", exact: true }).click();
  await page.getByRole("option", { name: "All cohorts" }).click();
  await expect(page).not.toHaveURL(/cohort=/);
  await expect(page.getByRole("tab", { name: "Buyers (2)" })).toBeVisible();
});

test("a product nobody bought says so, without seats or cohorts", async ({ page }) => {
  await open(page, `/sales/products/${COURSE}`, { scopes: ["admin:orders:read"] });
  await expect(page.getByText("Units sold").first()).toBeVisible();
  await expect(page.getByRole("tab", { name: /Waiting list|Cohorts/ })).toHaveCount(0);
  await expect(page.getByText("Nobody has bought here yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open in the catalog" })).toHaveCount(0);
});

test("Arabic, on a phone, nothing runs off the screen", async ({ page }) => {
  await open(page, "/sales/products", { lang: "ar" });
  await expect(page.getByRole("heading", { name: "مبيعات المنتجات" })).toBeVisible();
  await shot(page, "products-ar");
  await page.goto(`/sales/products/${LIVE}`);
  await expect(page.getByRole("tab", { name: "المشترون (2)" })).toBeVisible();
  await shot(page, "product-ar");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, name] of [["/sales/products", "products-phone"], [`/sales/products/${LIVE}?cohort=${COHORT}`, "product-phone"]]) {
    await page.goto(path);
    await expect(page.getByText("صافي المبيعات").first()).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await shot(page, name);
  }
});

test("the catalog's sales tab adds up every currency, for the chosen period", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("admin.lang", "en"));
  const item = { ref: `b2c:${LIVE}`, product_id: LIVE, source: "b2c", product_type: "live_diploma", title: "Tourism Mastery", slug: "live-cmtd", status: "published", updated_at: "2026-12-24T09:00:00Z" };
  const point = (over: object) => ({ period: "2026-12-01", new_students: 1, orders: 1, paid_orders: 1, free_orders: 0, revenue: {}, revenue_usd: 0, ...over });
  const answers: Record<string, unknown> = {
    "admin/me": { admin_user_id: uuid(9), email: "admin@example.test", full_name: "Test Admin", status: "active", scopes: ["admin:orders:read", "admin:catalog:read", "admin:live_diplomas:manage"] },
    [`admin/catalog/products/b2c:${LIVE}`]: { product: item, b2c: { product: item, prices: [], category_ids: [], admin_tags: [], skills: [], instructors: [] }, legacy: null, links: { b2c_product_id: LIVE } },
    // Nine orders ever, two of them in the period.
    [`admin/catalog/products/b2c:${LIVE}/sales`]: { bucket: "month", start: null, end: null, total_students: 9, total_orders: 9, total_paid_orders: 9, revenue: { SAR: 3712.5, USD: 6930 }, revenue_usd: 7920, students_before_start: 0, points: [point({ period: "2026-11-01", revenue: { SAR: 3712.5 }, revenue_usd: 990 }), point({ revenue: { USD: 990 }, revenue_usd: 990 })] },
    [`admin/catalog/products/b2c:${LIVE}/behavior`]: { bucket: "month", start: null, end: null, views: 320, unique_viewers: 80, wishlist_adds: 1, wishlist_removes: 0, cart_adds: 7, cart_removes: 0, points: [] },
    [`admin/catalog/products/b2c:${LIVE}/transactions`]: { bucket: "month", start: null, end: null, transactions: 2, paid: 1, failed: 1, amount: { USD: 990 }, points: [{ period: "2026-12-01", transactions: 2, paid: 1, failed: 1, amount: { USD: 990 } }], items: [], total: 0, limit: 10, offset: 0 },
    "admin/orders": { items: [], total: 0, limit: 20, offset: 0 },
  };
  await page.route("**/api/v1/**", (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname.replace("/api/v1/", ""));
    return answers[path] ? route.fulfill({ json: answers[path] }) : route.fulfill({ status: 404, json: { detail: "not in this test" } });
  });
  await page.goto(`/learning/catalog/${encodeURIComponent(item.ref)}?tab=orders`);
  const kpi = (label: string) => page.locator(".cd-stat-kpi", { hasText: label });
  await expect(kpi("Revenue in USD")).toContainText("$1,980.00");
  await expect(kpi("Paid orders")).toContainText("2");
  await expect(kpi("Cart adds")).toContainText("7");
  await expect(page.getByRole("link", { name: "Buyers and who didn't finish paying" })).toHaveAttribute("href", `/sales/products/${LIVE}`);
  await page.waitForTimeout(500); // the charts draw themselves in
  await shot(page, "catalog-tab-en");
});
