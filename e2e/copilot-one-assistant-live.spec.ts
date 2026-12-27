import { expect, test, type Page } from "@playwright/test";

/**
 * One conversation across two areas, with the real model: the server picks who works on each message from the page,
 * and staff only ever see one assistant. Runs only with E2E_LIVE_AGENTS=1. Read-only questions.
 */
test.skip(!process.env.E2E_LIVE_AGENTS, "calls the real model: set E2E_LIVE_AGENTS=1");
test.setTimeout(120_000);

async function ask(page: Page, text: string, nth: number) {
  await page.getByRole("textbox", { name: /رسالتك|Your message/ }).fill(text);
  await page.keyboard.press("Enter");
  const reply = page.getByTestId("agent-reply").nth(nth);
  await expect(reply).toHaveAttribute("data-status", /done|error/, { timeout: 55_000 });
  await expect(reply).toHaveAttribute("data-status", "done");
  return reply.innerText();
}

async function lastThreadRuns(page: Page) {
  const threads = await (await page.request.get("/api/v1/admin/agents/threads")).json();
  const id = (threads.items ?? threads)[0].thread_id;
  const detail = await (await page.request.get(`/api/v1/admin/agents/threads/${id}`)).json();
  return (detail.runs as { specialist: string; outcome: string; trace: Record<string, unknown>[] }[]).map((run) => ({
    specialist: run.specialist,
    outcome: run.outcome,
    routing: run.trace.find((step) => step.routing)?.routing,
    handoffs: run.trace.filter((step) => step.handoff).map((step) => step.handoff),
    tools: run.trace.filter((step) => step.tool).map((step) => step.tool as string),
  }));
}

test("the conversation follows the admin from sales to the catalog", async ({ page }, info) => {
  await page.goto("/sales/orders");
  await page.locator(".ma-agent-launcher").click();
  const first = await ask(page, "كم طلب تم في آخر 30 يومًا؟", 0);
  await page.evaluate(() => {
    window.history.pushState({}, "", "/learning/catalog");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  const second = await ask(page, "اذكر ثلاث دورات منشورة", 1);
  await page.screenshot({ path: info.outputPath("panel.png") });

  const routing = await lastThreadRuns(page);
  console.log(JSON.stringify({ first, second, routing }, null, 1));
  expect(routing).toHaveLength(2);
  expect(routing[1].specialist).toBe("catalog");
  expect(routing[0].specialist).not.toBe("catalog");
});

test("one request that spans several areas gets one answer", async ({ page }) => {
  await page.goto("/sales/orders");
  await page.locator(".ma-agent-launcher").click();
  const answer = await ask(page, "أعطني الآن في رد واحد: عدد تذاكر الدعم المفتوحة، والكوبونات الفعّالة، وعدد الدورات المنشورة", 0);
  const [run] = await lastThreadRuns(page);
  console.log(JSON.stringify({ answer, run }, null, 1));
  expect(run.outcome).toBe("answered");
  expect(run.tools.includes("team.consult") || run.handoffs.length > 0 || new Set(run.tools).size >= 3).toBe(true);
});
