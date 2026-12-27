import { expect, test } from "@playwright/test";

/**
 * Copilot thinking level against the running dev stack: the picker next to the attach button sends the
 * chosen level with the message, is remembered in the browser, and the reply footer shows the level, time and
 * cost. The turn itself is stubbed (no model call).
 */
test.describe("copilot thinking level", () => {
  test("sends the chosen level, remembers it and shows it under the reply", async ({ page }) => {
    await page.route("**/api/v1/admin/agents/turns", (route) =>
      route.fulfill({
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
        body: `data: ${JSON.stringify({
          type: "final",
          thread_id: null,
          run_id: "r1",
          specialist: "marketing",
          outcome: "answered",
          answer: "ok",
          stop_reason: null,
          tool_calls: 0,
          usage: { cost_usd: 0.0123 },
          proposals: [],
          duration_ms: 12400,
          effort: { effort: "medium", requested: "high", why: "chosen", lowered: "daily_cap" },
        })}\n\n`,
      }),
    );
    await page.goto("/marketing/blog");
    await page.evaluate(() => localStorage.removeItem("mastery.copilot.effort"));
    await page.locator(".ma-agent-launcher").first().click();

    const picker = page.getByRole("button", { name: /مستوى التفكير|Thinking level/ });
    await expect(picker).toHaveText(/تلقائي|Auto/);
    await picker.click();
    await page.getByRole("menuitem", { name: /عالٍ|High/ }).click();
    await expect(picker).toHaveText(/عالٍ|High/);

    const request = page.waitForRequest((r) => r.url().includes("/admin/agents/turns") && r.method() === "POST");
    await page.getByRole("textbox", { name: /رسالتك|Your message/ }).fill("ضع خطة عمل للربع القادم");
    await page.keyboard.press("Enter");
    expect(JSON.parse((await request).postData() ?? "{}").effort).toBe("high");

    await expect(page.getByText(/فكّر 12 ث · متوسط · \$0\.01|Thought 12s · Medium · \$0\.01/)).toBeVisible();
    await expect(page.getByText(/انتهى الحد اليومي|daily limit reached/)).toBeVisible();

    await page.reload();
    await page.locator(".ma-agent-launcher").first().click();
    await expect(page.getByRole("button", { name: /مستوى التفكير|Thinking level/ })).toHaveText(/عالٍ|High/);
  });
});
