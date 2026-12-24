import { test, expect, type Page } from "@playwright/test";

/** The customer's PostHog tab. The API is answered here, so nothing is read or written. */
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: "Asia/Riyadh" });

const ID = "00000000-0000-0000-0000-000000000009";
const REPLAY = "https://eu.posthog.com/project/1/replay/s1";
const place = { country_code: "SA", country: "Saudi Arabia", city: "Medina", os: "iOS", os_version: "18.1", browser: "Mobile Safari", device: "Mobile" };
const visit = { ...place, duration_seconds: 125, events: 9, pages: 4, errors: 0, rage_clicks: 0, console_errors: 0, first_page: "/", active_seconds: 60 };

type State = "found" | "unknown" | "down";

async function open(page: Page, { state = "found" as State, lang = "en", scopes = ["admin:customers:read"] } = {}) {
  const asked: URL[] = [];
  await page.addInitScript((value) => localStorage.setItem("admin.lang", value), lang);
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    const path = decodeURIComponent(url.pathname.replace("/api/v1/", ""));
    if (path === "admin/me") return route.fulfill({ json: { admin_user_id: ID, email: "admin@example.test", full_name: "Test Admin", status: "active", scopes } });
    if (path === `admin/customers/b2c:${ID}`) return route.fulfill({ json: { ref: `b2c:${ID}`, source: "b2c", customer_id: ID, email: "sara@example.test", full_name: "Sara Ali", status: "active", created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z" } });
    if (!path.includes("/posthog/customers/")) return route.fulfill({ status: 404, json: { detail: "not in this test" } });
    asked.push(url);
    const name = path.split("/").at(-1);
    const available = state !== "down";
    if (name === "profile") {
      return route.fulfill({ json: state === "found" ? { available, found: true, ...place, events: 90, sessions: 12, first_seen: "2026-11-25T10:00:00Z", last_seen: "2026-12-24T10:00:00Z", language: "ar-SA", timezone: "Asia/Riyadh", countries: [{ code: "EG", name: "Egypt" }, { code: "SA", name: "Saudi Arabia" }], first_referrer: "www.google.com", first_utm_source: "snapchat", first_utm_medium: "paid", first_utm_campaign: "launch", first_page: "/courses/9" } : { available, found: false } });
    }
    if (name === "sessions") {
      const older = url.searchParams.get("before");
      return route.fulfill({ json: older
        ? { available, total: 2, next: null, items: [{ ...visit, session_id: "s2", started_at: "2026-12-20T10:00:00Z", ended_at: "2026-12-20T10:02:05Z", recording_url: null }] }
        : { available, total: 2, next: { before: "2026-12-24T10:00:00Z" }, items: [{ ...visit, session_id: "s1", started_at: "2026-12-24T10:00:00Z", ended_at: "2026-12-24T10:02:05Z", errors: 2, rage_clicks: 1, recording_url: REPLAY }] } });
    }
    if (name === "events") {
      const event = { id: "e1", timestamp: "2026-12-24T10:01:00Z", name: "ai_message_sent", page: "/courses/9", product: "excel", agent: "advisor", status: null, country_code: "SA", os: "iOS", browser: "Mobile Safari", device: "Mobile", session_id: "s1" };
      return route.fulfill({ json: { available, total: 1, next: null, event_names: ["ai_message_sent", "$pageview"], items: [event] } });
    }
    return route.fulfill({ json: { available, items: [{ type: "TypeError", message: "x is undefined", seen: 3, sessions: 1, last_seen: "2026-12-24T10:01:00Z", page: "/checkout", session_id: "s1", recording_url: REPLAY }] } });
  });
  await page.goto(`/customers/${encodeURIComponent(`b2c:${ID}`)}?tab=sessions`);
  const last = (name: string) => Object.fromEntries(asked.filter((url) => url.pathname.endsWith(`/${name}`)).at(-1)?.searchParams ?? []);
  return { last };
}

const rows = (page: Page) => page.getByRole("tabpanel").locator("tbody tr");

test("country, device and source, then visits with what went wrong and the recording", async ({ page }) => {
  const api = await open(page);
  const panel = page.getByRole("tabpanel");
  await expect(panel).toContainText(/Saudi Arabia.*Medina.*Mobile.*iOS 18\.1.*Mobile Safari/s);
  await expect(panel).toContainText("snapchat · paid · launch");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("Page errors: 2 · Rage clicks: 1");
  await expect(rows(page).first().getByRole("link", { name: "Open recording" })).toHaveAttribute("href", REPLAY);
  await page.getByRole("button", { name: "Show more" }).click();
  await expect(rows(page)).toHaveCount(2);
  expect(api.last("sessions")).toMatchObject({ before: "2026-12-24T10:00:00Z", days: "30" });
  await expect(rows(page).nth(1)).toContainText("No recording");
  await page.screenshot({ path: test.info().outputPath("en-desktop.png"), fullPage: true });
});

test("events are filtered by one session, name, page, country and device", async ({ page }) => {
  const api = await open(page);
  await page.getByRole("button", { name: /^Show the events of/ }).click();
  await expect(rows(page).first()).toContainText(/Sent an AI message.*advisor.*\/courses\/9.*excel/s);
  await expect.poll(() => api.last("events")).toMatchObject({ session_id: "s1" });
  await page.getByRole("button", { name: "Show every session" }).click();
  await expect.poll(() => api.last("events").session_id).toBeUndefined();
  for (const [label, option] of [["Event", "Opened a page"], ["Country", "Egypt"], ["Device", "Mobile"]]) {
    await page.getByRole("combobox", { name: label, exact: true }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  }
  await page.getByRole("searchbox", { name: "Search pages", exact: true }).fill("check");
  await page.getByRole("searchbox", { name: "Search pages", exact: true }).press("Enter");
  await expect.poll(() => api.last("events")).toEqual({ event: "$pageview", country: "EG", device: "Mobile", page: "check", days: "30" });

  await page.getByRole("button", { name: "Errors", exact: true }).click();
  await expect(rows(page).first()).toContainText(/x is undefined.*TypeError.*\/checkout.*3/s);
});

test("a customer PostHog never saw, and PostHog down", async ({ page }) => {
  await open(page, { state: "unknown" });
  await expect(page.getByText("This customer hasn't signed in on the new site")).toBeVisible();
  await page.unrouteAll();
  await open(page, { state: "down" });
  await expect(page.getByText("PostHog can't be reached right now")).toBeVisible();
});

test("Arabic on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await open(page, { lang: "ar" });
  await expect(page.getByRole("tab", { name: "الجلسات والجهاز" })).toHaveAttribute("aria-selected", "true");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole("tabpanel")).toContainText("المملكة العربية السعودية");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("ar-phone.png"), fullPage: true });
});
