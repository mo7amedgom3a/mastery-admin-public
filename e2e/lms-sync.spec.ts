import { expect, test } from "@playwright/test";

/**
 * Settings → LMS sync (`/settings/lms-sync`). The first test reads the running dev stack and starts nothing.
 * The second replaces the API's answers, to check the states a healthy stack doesn't show.
 */
test("shows each sync, the synced data and the waiting changes", async ({ page }) => {
  await page.goto("/settings/lms-sync");
  await expect(page.getByRole("heading", { level: 1, name: /مزامنة LMS|LMS sync/ })).toBeVisible({ timeout: 30_000 });
  for (const key of ["catalog", "learners", "delivery", "certificate_notices"]) {
    await expect(page.getByTestId(`lms-sync-${key}`)).toBeVisible();
  }
  const resources = page.getByTestId("lms-sync-resources").locator("tbody tr");
  expect(await resources.count()).toBeGreaterThan(9);
  await expect(resources.filter({ hasText: /شهادات LMS|LMS certificates/ })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: /Error|خطأ/ })).toHaveCount(0);
});

test("a paused, a failed and a missing schedule are told apart, and a failed run shows its step", async ({ page }) => {
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const run = (status: string) => ({ workflow_id: `w-${status}`, run_id: `r-${status}`, status, started_at: at(5), closed_at: at(4) });
  const schedule = { every_minutes: 15, paused: false, note: null, next_run_at: at(-10) };
  const started: string[] = [];
  await page.route("**/api/v1/admin/lms-sync/**", async (route) => {
    const url = route.request().url();
    if (route.request().method() === "POST") {
      started.push(url);
      return route.fulfill({ status: 202, json: { key: "catalog" } });
    }
    if (url.includes("/runs/")) {
      return route.fulfill({ json: { ...run("failed"), key: "learners", error: "LMS copy incomplete, nothing applied: MAS_TRA_Courses: OperationalError", steps: [
        { name: "copy_legacy_learner_tables", status: "completed", started_at: at(5), closed_at: at(4), attempts: 2, result: { written: 1200, failed: 1 }, error: null },
      ] } });
    }
    if (url.endsWith("/deliveries")) {
      return route.fulfill({ json: [{ fulfillment_id: "f-1", operation: "set_expiry", status: "pending", retry_count: 0, updated_at: at(60), lms_course_id: "52", expires_at: "2028-01-08T00:00:00Z", customer_id: "c-1", product_title: "دورة تجريبية" }] });
    }
    if (url.endsWith("/events")) return route.fulfill({ json: [] });
    return route.fulfill({ json: {
      temporal_available: true,
      workflows: [
        { key: "catalog", direction: "lms_to_b2c", enabled: true, schedule, runs: [run("completed")] },
        { key: "learners", direction: "lms_to_b2c", enabled: true, schedule, runs: [run("failed")] },
        { key: "delivery", direction: "b2c_to_lms", enabled: true, schedule: null, runs: [] },
        { key: "certificate_notices", direction: "internal", enabled: true, schedule: { ...schedule, paused: true }, runs: [] },
      ],
      resources: [{ key: "enrollments", workflow: "learners", total: 25383, waiting: 2, problems: 496, changed_at: at(4) }],
      issues: [{ issue_type: "enrollment_no_customer", severity: "warning", total: 496, first_at: at(90), last_at: at(4) }],
    } });
  });
  await page.goto("/settings/lms-sync");
  const card = (key: string) => page.locator("section").filter({ has: page.getByTestId(`lms-sync-${key}`) });
  await expect(card("catalog").getByRole("heading")).toContainText(/يعمل|Working/);
  await expect(card("learners").getByRole("heading")).toContainText(/فشل|Failed/);
  await expect(card("delivery").getByRole("heading")).toContainText(/بلا جدولة|No schedule/);
  await expect(card("certificate_notices").getByRole("heading")).toContainText(/الجدولة متوقفة|Schedule paused/);
  await expect(card("delivery").getByRole("button", { name: /تشغيل الآن|Run now/ })).toBeDisabled();
  await expect(page.getByTestId("lms-sync-deliveries")).toContainText(/2028/);
  await expect(page.getByTestId("lms-sync-issues")).toContainText("496");

  await card("learners").getByRole("button", { name: /الخطوات|Steps/ }).click();
  await expect(page.getByTestId("lms-sync-run")).toContainText("MAS_TRA_Courses");
  await expect(page.getByTestId("lms-sync-run")).toContainText(/1,200/);
  await page.keyboard.press("Escape");

  await card("catalog").getByRole("button", { name: /تشغيل الآن|Run now/ }).click();
  await expect.poll(() => started.length).toBe(1);
  expect(started[0]).toContain("/workflows/catalog/run");
});
