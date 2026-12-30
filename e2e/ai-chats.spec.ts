import { test, expect, type Page } from "@playwright/test";

/** Customers' chats with the AI assistants. The API is answered here, so nothing is read or written. */
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: "Asia/Riyadh" });

const ADMIN = "00000000-0000-0000-0000-000000000009";
const CUSTOMER = "00000000-0000-0000-0000-00000000000c";
const CHAT = "00000000-0000-0000-0000-0000000000a1";
const GUEST_CHAT = "00000000-0000-0000-0000-0000000000a2";
const EXCEL = "00000000-0000-0000-0000-0000000000e1";
const REPLAY = "https://eu.posthog.com/project/1/replay/s1";
const excel = { product_id: EXCEL, slug: "excel", product_type: "course", title: "دورة اكسل المتقدمة لتحليل البيانات" };
const counts = { chats: 40, customers: 12, guests: 20, messages: 130, tokens: 250000, unanswered_chats: 10, reviewed: 20, typed_messages: 14, typed_chats: 8, typed_answered: 6, button_chats: 12, button_answered: 12, wrong_claims: 3 };
const chat = {
  agent: "advisor", conversation_id: CHAT, customer_id: CUSTOMER, customer_email: "sara@example.test", started_at: "2026-12-24T09:00:00Z", last_at: "2026-12-24T09:05:00Z",
  messages: 2, tokens: 5200, unanswered: false, summary: "سألت عن سعر دورة الاكسل وطريقة التقسيط.", mood: "confused", buying_interest: "high", answered: "partly", objection: "price", typed_messages: 1, typed_answered: "no", wrong_claim: "ذكر خصمًا لا يشمل الدورة.",
  reviewed_at: "2026-12-24T09:40:00Z", review_model: "small", review_is_old: false, products: [{ ...excel, on_page: true }, { ...excel, product_id: ADMIN, title: "Power BI", on_page: false }],
};
const guest = { ...chat, conversation_id: GUEST_CHAT, customer_id: null, customer_email: null, unanswered: true, summary: null, mood: null, buying_interest: null, answered: null, objection: null, typed_messages: null, typed_answered: null, wrong_claim: null, reviewed_at: null, products: [] };
const overview = (start: string, end: string) => ({
  start, end, reviews_on: true, totals: counts,
  agents: [{ agent: "advisor", ...counts, chats: 30 }, { agent: "study", ...counts, chats: 10 }],
  days: [{ day: end, agent: "advisor", chats: 30, messages: 90 }, { day: end, agent: "study", chats: 10, messages: 40 }],
  moods: { happy: 10, neutral: 5, confused: 4, frustrated: 1 }, interest: { high: 8, some: 4, none: 8 }, objections: { none: 12, price: 6, technical: 2 },
  products: [{ ...excel, chats: 9 }],
  cost: [{ agent: "advisor", runs: 60, tokens: 200000, cost_usd: 0.42 }, { agent: "review", runs: 20, tokens: 30000, cost_usd: 0.03 }],
});

async function open(page: Page, path: string, { lang = "en", scopes = ["admin:customers:read"], posthog = true } = {}) {
  const asked: URL[] = [];
  await page.addInitScript((value) => localStorage.setItem("admin.lang", value), lang);
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    const name = decodeURIComponent(url.pathname.replace("/api/v1/", ""));
    if (name === "admin/me") return route.fulfill({ json: { admin_user_id: ADMIN, email: "admin@example.test", full_name: "Test Admin", status: "active", scopes } });
    if (name === `admin/customers/b2c:${CUSTOMER}`) return route.fulfill({ json: { ref: `b2c:${CUSTOMER}`, source: "b2c", customer_id: CUSTOMER, email: "sara@example.test", full_name: "Sara Ali", status: "active", created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z" } });
    if (!name.startsWith("admin/ai-insights/")) return route.fulfill({ status: 404, json: { detail: "not in this test" } });
    asked.push(url);
    const rest = name.replace("admin/ai-insights/", "");
    if (rest === "overview") return route.fulfill({ json: overview(url.searchParams.get("start") ?? "", url.searchParams.get("end") ?? "") });
    if (rest === "conversations") return route.fulfill({ json: { items: [chat, guest], total: 2, limit: 25, offset: 0 } });
    if (rest.endsWith("/sessions")) {
      return route.fulfill({ json: posthog && rest.includes(CHAT) ? { available: true, items: [{ session_id: "s1", started_at: "2026-12-24T08:58:00Z", country_code: "SA", country: "Saudi Arabia", os: "iOS", browser: "Mobile Safari", device: "Mobile", recording_url: REPLAY }] } : { available: posthog, items: [] } });
    }
    if (rest === `conversations/advisor/${CHAT}`) {
      return route.fulfill({ json: {
        chat: { ...chat, customer_name: "Sara Ali" },
        messages: [
          { id: "1:customer", role: "customer", button: true, text: "كم سعر دورة الاكسل؟", at: "2026-12-24T09:00:00Z" },
          { id: "1:agent", role: "agent", text: "السعر **300 ريال**، ويمكنك:\n- الدفع كاملًا\n- التقسيط مع تمارا", at: "2026-12-24T09:00:04Z", tokens: 2600, models: ["vendor/model-a"], cost_usd: 0.0021, latency_ms: 3900, options: ["كيف أقسّط؟"] },
          { id: "2:customer", role: "customer", text: "<b>التقسيط</b> كم دفعة؟", at: "2026-12-24T09:05:00Z" },
          { id: "2:agent", role: "agent", text: "", at: "2026-12-24T09:05:09Z", failed: "failed" },
        ],
        bought_after: [{ order_id: ADMIN, status: "paid", total_amount: "300.00", currency_code: "SAR", at: "2026-12-24T12:00:00Z", product_id: EXCEL, title: excel.title }],
      } });
    }
    if (rest === `conversations/advisor/${GUEST_CHAT}`) return route.fulfill({ json: { chat: guest, messages: [], bought_after: [] } });
    return route.fulfill({ status: 404, json: { detail: "This chat does not exist, or the student deleted it" } });
  });
  await page.goto(path);
  const calls = (ending: string) => asked.filter((url) => url.pathname.endsWith(ending));
  return { calls, last: (ending: string) => Object.fromEntries(calls(ending).at(-1)?.searchParams ?? []) };
}

const choose = async (page: Page, label: string, option: string) => {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
};
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const chats = (page: Page) => page.getByRole("region", { name: /^(Chats|المحادثات)$/ });

test("the numbers, the chart, and chats filtered by who, how and which product", async ({ page }) => {
  const api = await open(page, "/analytics/ai");
  const main = page.locator("main");
  await expect(main).toContainText(/Not answered.*25/s);
  await expect(main).toContainText(/Frustrated customers.*5%.*of 20 reviewed chats/s);
  await expect(main).toContainText(/High buying interest.*40%/s);
  await expect(main).toContainText(/Written questions answered.*75%.*of 8 chats · ready questions 100%/s);
  await expect(main).toContainText(/Wrong price or rule.*3.*of 20 reviewed chats/s);
  await expect(main).toContainText("$0.45");
  await expect(main.locator(".recharts-bar-rectangle path").first()).toBeVisible();
  const row = chats(page).locator("tbody tr").first();
  await expect(row).toContainText(/Site advisor.*sara@example\.test.*Confused.*and 1 more.*High.*2.*5,200/s);
  await expect(chats(page).locator("tbody tr").nth(1)).toContainText(/Not reviewed yet.*Guest.*Not answered/s);
  await page.screenshot({ path: test.info().outputPath("en-desktop.png"), fullPage: true });

  await choose(page, "All assistants", "Study agent");
  await choose(page, "Any mood", "Frustrated");
  await choose(page, "Any buying interest", "High");
  await choose(page, "Any answer", "Not answered");
  await choose(page, "Any question", "Written by the customer");
  await choose(page, "Everyone", "Guests");
  await expect.poll(() => api.last("/conversations")).toMatchObject({ agent: "study", mood: "frustrated", interest: "high", unanswered: "true", guest: "true", asked: "typed" });
  await choose(page, "Any answer", "Wrong price or rule");
  await expect.poll(() => api.last("/conversations")).toMatchObject({ wrong_claim: "true" });
  await page.getByRole("button", { name: excel.title, exact: true }).click();
  await expect.poll(() => api.last("/conversations").product_id).toBe(EXCEL);
  await page.getByRole("button", { name: "Show chats about every product" }).click();
  await expect(page).not.toHaveURL(/product=/);
  await page.getByRole("searchbox", { name: "Search by customer email…" }).fill("sara");
  await page.getByRole("searchbox", { name: "Search by customer email…" }).press("Enter");
  await expect.poll(() => api.last("/conversations").q).toBe("sara");
  await expect.poll(() => api.last("/conversations").product_id).toBeUndefined();
});

test("today is the Riyadh day", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-23T22:30:00Z")); // 01:30 on the 24th in Riyadh
  const api = await open(page, "/analytics/ai");
  await expect.poll(() => api.last("/overview")).toEqual({ start: "2026-11-25", end: "2026-12-24" });
  await page.getByRole("button", { name: "Today's chats" }).click();
  await expect.poll(() => api.last("/overview")).toEqual({ start: "2026-12-24", end: "2026-12-24" });
  await expect.poll(() => api.last("/conversations")).toMatchObject({ start: "2026-12-24", end: "2026-12-24" });
  await expect(page.getByText("Chats a day")).toHaveCount(0);
});

test("one chat: the text, tokens, review, purchases and recording", async ({ page }) => {
  const api = await open(page, "/analytics/ai");
  await chats(page).getByRole("link", { name: "Site advisor" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/analytics/ai/advisor/${CHAT}$`));
  const main = page.locator("main");
  await expect(main.locator(".ma-chat__msg")).toHaveCount(4);
  await expect(main.locator(".ma-chat__msg strong")).toHaveText("300 ريال");
  await expect(main).toContainText("<b>التقسيط</b> كم دفعة؟"); // shown as typed, never as markup
  await expect(main).toContainText("2,600 tokens · $0.0021 · 3.9 s · vendor/model-a");
  await expect(main).toContainText("The reply failed");
  await expect(main.getByText("A ready question they clicked")).toHaveCount(1);
  await expect(main).toContainText(/Written questions.*No.*Wrong claim.*ذكر خصمًا لا يشمل الدورة/s);
  await expect(main).toContainText(/Mood.*Confused.*Buying interest.*High.*Got an answer.*Partly.*What holds them back.*Price/s);
  await expect(main).toContainText(/Bought within a week after.*SAR/s);
  await expect(main.getByRole("link", { name: "Open recording" })).toHaveAttribute("href", REPLAY);
  await expect(main.getByRole("link", { name: "Sara Ali" })).toHaveAttribute("href", `/customers/${encodeURIComponent(`b2c:${CUSTOMER}`)}`);
  await page.screenshot({ path: test.info().outputPath("en-chat.png"), fullPage: true });
  // Each request is logged as an opening: coming back to the browser tab must not add one.
  const opened = api.calls(`/${CHAT}`).length;
  await page.evaluate(() => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForTimeout(300);
  expect(api.calls(`/${CHAT}`)).toHaveLength(opened);
});

test("a guest's chat, PostHog down, and a deleted chat", async ({ page }) => {
  await open(page, `/analytics/ai/advisor/${GUEST_CHAT}`, { posthog: false });
  await expect(page.getByText("A guest who wasn't signed in")).toBeVisible();
  await expect(page.getByText("PostHog can't be reached right now")).toBeVisible();
  await expect(page.getByText("Not reviewed yet.")).toBeVisible();
  await page.goto("/analytics/ai/study/00000000-0000-0000-0000-0000000000ff");
  await expect(page.getByText("the student deleted it")).toBeVisible();
});

test("staff who don't see customers don't see chats", async ({ page }) => {
  const api = await open(page, "/analytics/ai", { scopes: ["admin:orders:read"] });
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(page.getByText("sara@example.test")).toHaveCount(0);
  expect(api.calls("")).toHaveLength(0);
});

test("a customer's chats on their profile", async ({ page }) => {
  const api = await open(page, `/customers/${encodeURIComponent(`b2c:${CUSTOMER}`)}?tab=chats`);
  const panel = page.getByRole("tabpanel");
  await expect(panel.locator("tbody tr").first()).toContainText("Site advisor");
  await expect(panel.getByRole("columnheader", { name: "Customer", exact: true })).toHaveCount(0);
  expect(api.last("/conversations")).toMatchObject({ customer_id: CUSTOMER });
});

test("Arabic, desktop and phone", async ({ page }) => {
  await open(page, "/analytics/ai", { lang: "ar" });
  await expect(page.getByRole("heading", { name: "محادثات الذكاء الاصطناعي" })).toBeVisible();
  await expect(chats(page).locator("tbody tr").first()).toContainText("محتار");
  await page.screenshot({ path: test.info().outputPath("ar-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(chats(page).locator("tbody tr").first()).toContainText("محتار");
  expect(await wide(page)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("ar-phone.png"), fullPage: true });
  await page.goto(`/analytics/ai/advisor/${CHAT}`);
  await expect(page.getByText("تقييم المحادثة")).toBeVisible();
  await expect(page.getByRole("link", { name: "افتح التسجيل" })).toBeVisible();
  expect(await wide(page)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("ar-chat-phone.png"), fullPage: true });
});

test("staff with the reports permission only: every chat, no link to customer profiles", async ({ page }) => {
  await open(page, "/analytics/ai", { scopes: ["admin:analytics:read"] });
  const row = chats(page).locator("tbody tr").first();
  await expect(row).toContainText("sara@example.test");
  await expect(row.getByRole("link", { name: "sara@example.test" })).toHaveCount(0);
  await row.getByRole("link", { name: "Site advisor" }).click();
  await expect(page.locator("main")).toContainText("Sara Ali");
  await expect(page.locator("main").getByRole("link", { name: "Sara Ali" })).toHaveCount(0);
});
