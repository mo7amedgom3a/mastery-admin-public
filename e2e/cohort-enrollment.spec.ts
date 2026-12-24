import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

import { fingerprint } from "./support";

/**
 * Registration of a live diploma's cohort: schedule a range, change it, cancel it, open it now and close it.
 * Makes a published live diploma of its own (needs migration 20280502) and archives it at the end.
 */
type Cohort = { cohort_id: string; status: string; enrollment_opens_at: string | null; enrollment_closes_at: string | null };

const slug = `e2e-cohort-window-${Date.now()}`;
const base = `/api/v1/admin/catalog/live-diplomas`;
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);
/** The value a datetime-local input takes, in this browser's zone (the test and the browser share it). */
const local = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

let api: APIRequestContext;
let page: Page;

const cohorts = async (): Promise<Cohort[]> => (await api.get(`${base}/${slug}/cohorts`, { headers: fingerprint })).json();
const cohort = async () => (await cohorts())[0];

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem("admin.lang", "en"));
  page = await context.newPage();
  page.setDefaultTimeout(15_000);
  api = page.request;
  // Same-origin, like the app: the API refuses cookie writes from an unknown origin.
  const origin = { Origin: new URL(test.info().project.use.baseURL!).origin, ...fingerprint };
  const made = await api.post(base, { headers: origin, data: { slug, title: "E2E cohort window", price_usd: 10, status: "published" } });
  expect(made.ok(), await made.text()).toBeTruthy();
  const { product_id } = (await made.json()) as { product_id: string };
  const added = await api.post(`${base}/${slug}/cohorts`, {
    headers: origin,
    data: { cohort_number: 1, title: "E2E batch", starts_at: inDays(10), ends_at: inDays(30), weeks_count: 3, seat_capacity: null },
  });
  expect(added.ok(), await added.text()).toBeTruthy();
  await page.goto(`/learning/catalog/${encodeURIComponent(`b2c:${product_id}`)}?tab=live_diploma`);
});

test.afterAll(async () => {
  const origin = { Origin: new URL(test.info().project.use.baseURL!).origin, ...fingerprint };
  await api?.delete(`${base}/${slug}`, { headers: origin });
  await page?.context().close();
});

const dialog = () => page.getByRole("dialog");
const button = (name: string) => page.getByRole("button", { name, exact: true });

test("a range is scheduled, and the cohort shows it", async () => {
  await button("Schedule").click();
  const opens = local(inDays(1));
  const closes = local(inDays(5));
  await dialog().getByLabel("Registration opens").fill(closes);
  await dialog().getByLabel("Registration closes").fill(opens);
  await expect(dialog().getByText("Registration must close after it opens.")).toBeVisible();
  await expect(dialog().getByRole("button", { name: "Save schedule" })).toBeDisabled();
  await dialog().getByLabel("Registration opens").fill(opens);
  await dialog().getByLabel("Registration closes").fill(closes);
  await dialog().getByRole("button", { name: "Save schedule" }).click();
  await expect(dialog()).toBeHidden();
  await expect(page.getByText("Scheduled", { exact: true })).toBeVisible();
  const saved = await cohort();
  expect(saved.status).toBe("closed");
  expect(new Date(saved.enrollment_opens_at!)).toEqual(new Date(opens));
  expect(new Date(saved.enrollment_closes_at!)).toEqual(new Date(closes));
});

test("the schedule is cancelled", async () => {
  await button("Edit schedule").click();
  await dialog().getByRole("button", { name: "Cancel schedule" }).click();
  await expect(dialog()).toBeHidden();
  expect(await cohort()).toMatchObject({ status: "closed", enrollment_opens_at: null, enrollment_closes_at: null });
});

test("registration opens now, gets a closing time, and closes by hand", async () => {
  await button("Open").click();
  await dialog().getByRole("button", { name: "Open now" }).click();
  await expect(dialog()).toBeHidden();
  await expect(page.getByText("Open", { exact: true }).first()).toBeVisible();
  expect((await cohort()).status).toBe("open");

  await button("Schedule").click();
  await dialog().getByLabel("Registration closes").fill(local(inDays(3)));
  await dialog().getByRole("button", { name: "Save closing time" }).click();
  await expect(dialog()).toBeHidden();
  expect(await cohort()).toMatchObject({ status: "open", enrollment_closes_at: expect.any(String) });

  await button("Close").click();
  await expect(button("Open")).toBeVisible();
  expect(await cohort()).toMatchObject({ status: "closed", enrollment_closes_at: null });
});
