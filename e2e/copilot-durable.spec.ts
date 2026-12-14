import { expect, test } from "@playwright/test";

/**
 * A copilot turn lives on the server (Temporal worker, or the API when no worker polls): closing the browser
 * mid-turn does not stop it, and opening the copilot again attaches to it and shows the finished reply.
 * Calls the real model, so it runs only with E2E_LIVE_AGENTS=1 (and a local backend with the turn tables).
 */
const KEY = "mastery.copilot.active-turn";

test.describe("durable copilot turns", () => {
  test.skip(!process.env.E2E_LIVE_AGENTS, "calls the real model: set E2E_LIVE_AGENTS=1");
  test.setTimeout(240_000);

  test("a turn keeps running when the browser closes and is picked up again", async ({ browser, page }) => {
    await page.goto("/analytics/sales");
    await page.locator(".ma-agent-launcher").first().click();
    const question = "How many published courses do we have right now? Check the catalog.";
    await page.getByRole("textbox", { name: /رسالتك|Your message/ }).fill(question);
    await page.keyboard.press("Enter");

    // The panel saved the turn's run id once the server accepted it.
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), KEY), { timeout: 30_000 }).not.toBeNull();
    const saved = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), KEY)) ?? "{}") as { runId: string };
    expect(saved.runId).toBeTruthy();

    // Still working on the server when the browser goes away.
    const before = await page.request.get(`/api/v1/admin/agents/turns/${saved.runId}`);
    expect(["queued", "running"]).toContain((await before.json()).status);

    // Close the browser mid-turn, keeping only what a real profile keeps (cookies + localStorage).
    const state = await page.context().storageState();
    await page.context().close();

    const context = await browser.newContext({ storageState: state });
    const again = await context.newPage();
    await again.goto("/analytics/sales");
    await again.locator(".ma-agent-launcher").first().click();

    // The copilot attaches to the turn: the question is back, and the reply finishes.
    await expect(again.getByText(question)).toBeVisible({ timeout: 30_000 });
    const reply = again.getByTestId("agent-reply").last();
    await expect(reply).toHaveAttribute("data-status", "done", { timeout: 180_000 });
    await expect(reply).toContainText(/\d/);
    await expect.poll(() => again.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull();

    const turn = await again.request.get(`/api/v1/admin/agents/turns/${saved.runId}`);
    expect(turn.ok()).toBeTruthy();
    expect((await turn.json()).status).toBe("done");
    await context.close();
  });
});
