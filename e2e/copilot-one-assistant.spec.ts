import { expect, test, type Page } from "@playwright/test";

/**
 * One assistant: staff never see or pick a specialist. The same button and panel are on every page, the
 * conversation goes on when the admin moves to another page, and a reply that several specialists worked on
 * reads as one. The turn is stubbed (no model call); it streams a handoff on purpose, which must stay hidden.
 */
const NAMES = /Sales agent|Catalog agent|وكيل|specialist|متخصص/i;

async function stubTurns(page: Page, bodies: Record<string, unknown>[]) {
  await page.route("**/api/v1/admin/agents/turns", (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as Record<string, unknown>;
    bodies.push(body);
    const events = [
      { type: "run_started", thread_id: "7bf84e3c-beb9-4602-85ef-e5e339da2a77", specialist: "sales", routed_by: "route" },
      { type: "handoff", from: "sales", to: "catalog", note: "a course question" },
      {
        type: "final",
        thread_id: "7bf84e3c-beb9-4602-85ef-e5e339da2a77",
        run_id: `r${bodies.length}`,
        specialist: "catalog",
        outcome: "answered",
        answer: `reply ${bodies.length}`,
        stop_reason: null,
        tool_calls: 0,
        usage: {},
        proposals: [],
        duration_ms: 900,
      },
    ];
    return route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
      body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""),
    });
  });
}

test("one assistant on every page, one conversation, no specialists shown", async ({ page }) => {
  const bodies: Record<string, unknown>[] = [];
  await stubTurns(page, bodies);
  await page.goto("/sales/orders");
  const launcher = page.locator(".ma-agent-launcher");
  await expect(launcher).toHaveText(/اسأل مساعد ماستري|Ask the Mastery assistant/);
  await launcher.click();

  const panel = page.locator("aside.ma-agent");
  await expect(panel.locator("header strong")).toHaveText(/مساعد ماستري|Mastery assistant/);
  await expect(panel.getByRole("radiogroup")).toHaveCount(0);

  const box = page.getByRole("textbox", { name: /رسالتك|Your message/ });
  await box.fill("first question");
  await page.keyboard.press("Enter");
  const replies = page.getByTestId("agent-reply");
  await expect(replies.last()).toContainText("reply 1");
  await expect(replies.last()).toContainText(/مساعد ماستري|Mastery assistant/);
  expect(await replies.last().innerText()).not.toMatch(NAMES);

  // Another page inside the app: same conversation, and the server gets the new page to route by.
  await page.evaluate(() => {
    window.history.pushState({}, "", "/learning/catalog");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page).toHaveURL(/\/learning\/catalog$/);
  await expect(replies).toHaveCount(1);
  await box.fill("second question");
  await page.keyboard.press("Enter");
  await expect(replies.last()).toContainText("reply 2");
  expect(bodies.map((body) => body.route)).toEqual(["/sales/orders", "/learning/catalog"]);
  expect(bodies.map((body) => body.specialist ?? null)).toEqual([null, null]);
  expect(bodies[1].thread_id).toBe("7bf84e3c-beb9-4602-85ef-e5e339da2a77");
});

test("the assistant's work pages do not list agents", async ({ page }) => {
  for (const path of ["/ai/agents/actions", "/ai/agents/runs"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/المساعد|Assistant/);
    await expect(page.getByText(/كل الوكلاء|Every agent/)).toHaveCount(0);
  }
});
