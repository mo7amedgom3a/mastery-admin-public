import { expect, test } from "@playwright/test";

/**
 * Copilot follow-up suggestions against the running dev stack: the agent's own next steps come first,
 * then rules on what the reply did (a draft post → publish it, carrying the post as a mention). Picking a
 * rule chip sends the post with the next turn. The turns themselves are stubbed (no model call).
 */
const sse = (...events: Record<string, unknown>[]) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

const final = {
  type: "final",
  thread_id: null,
  run_id: "r1",
  specialist: "marketing",
  outcome: "answered",
  answer: "كتبت مسودة المقال.",
  stop_reason: null,
  tool_calls: 1,
  usage: {},
  proposals: [],
  suggestions: ["اقترح عنوانًا أقوى"],
};

test.describe("copilot suggestions", () => {
  test("shows the agent's and the rules' next steps and sends the post with a rule chip", async ({ page }) => {
    let turn = 0;
    const bodies: Record<string, unknown>[] = [];
    await page.route("**/api/v1/admin/agents/turns", (route) => {
      bodies.push(JSON.parse(route.request().postData() ?? "{}"));
      turn += 1;
      return route.fulfill({
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
        body:
          turn === 1
            ? sse(
                { type: "run_started", thread_id: null, specialist: "marketing", routed_by: "explicit" },
                { type: "tool_call", id: "c1", name: "blog_write_draft", arguments: {}, step: 1 },
                {
                  type: "tool_result",
                  id: "c1",
                  name: "blog_write_draft",
                  ok: true,
                  step: 1,
                  changed: true,
                  resources: [{ kind: "blog_post", id: "42", title: "دليل المبيعات", action: "created" }],
                },
                { type: "suggestions", specialist: "marketing", items: final.suggestions },
                final,
              )
            : sse({ ...final, run_id: "r2", answer: "تم.", suggestions: [] }),
      });
    });

    await page.goto("/marketing/blog");
    await page.locator(".ma-agent-launcher").first().click();
    await page.getByRole("textbox", { name: /رسالتك|Your message/ }).fill("اكتب مسودة عن المبيعات");
    await page.keyboard.press("Enter");

    const chips = page.getByRole("list", { name: /اقتراحات للمتابعة|Follow-up suggestions/ }).getByRole("listitem");
    await expect(chips).toHaveCount(3);
    await expect(chips.nth(0)).toHaveText(/اقترح عنوانًا أقوى|Suggest a stronger title/);
    await expect(chips.nth(1)).toHaveText(/انشر المقال|Publish the post/);

    await chips.nth(1).click();
    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1].message).toMatch(/انشر المقال|Publish the post/);
    expect(bodies[1].mentions).toEqual([{ kind: "blog_post", ref: "b2c:blog_post:42", title: "دليل المبيعات", page: false }]);
    await expect(page.getByText("دليل المبيعات").first()).toBeVisible();
  });
});
