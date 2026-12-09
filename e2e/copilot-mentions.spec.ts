import { expect, test } from "@playwright/test";

/**
 * Copilot `@` mentions against the running dev stack: on the blog the marketing agent's `@` menu lists
 * blog posts first, a type word narrows it, a pick becomes a chip, and the turn request carries the
 * mention. The turn itself is stubbed (no model call); the chip in the sent message links to the post.
 * Needs ADMIN_AGENTS_ENABLED and at least one blog post.
 */
test.describe("copilot @ mentions", () => {
  test("lists the agent's records, narrows by type, and sends the picked record", async ({ page }) => {
    await page.route("**/api/v1/admin/agents/turns", (route) =>
      route.fulfill({
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
        body: `data: ${JSON.stringify({ type: "final", thread_id: null, answer: "ok", proposals: [] })}\n\n`,
      }),
    );
    await page.goto("/marketing/blog");
    await page.locator(".ma-agent-launcher").first().click();
    const box = page.getByRole("textbox", { name: /رسالتك|Your message/ });
    await expect(box).toBeVisible();

    await box.click();
    await box.pressSequentially("لخّص @");
    const menu = page.getByRole("listbox");
    await expect(menu).toBeVisible();
    await expect(menu.locator("> li > div").first()).toHaveText(/مقالات المدونة|Blog posts/, { timeout: 15_000 });

    await box.pressSequentially("مدونة ");
    await expect(menu.locator("> li > div")).toHaveText([/مقالات المدونة|Blog posts/]);
    const title = (await page.getByRole("option").first().innerText()).split("\n")[0];

    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    await expect(box).toHaveValue(`لخّص @${title} `);

    // Escape closes the menu, not the panel.
    await box.pressSequentially("@");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(page.locator("aside.ma-agent")).toBeVisible();
    await page.keyboard.press("Backspace");

    const request = page.waitForRequest((r) => r.url().includes("/admin/agents/turns") && r.method() === "POST");
    await page.keyboard.press("Enter");
    const body = JSON.parse((await request).postData() ?? "{}");
    expect(body.mentions).toHaveLength(1);
    expect(body.mentions[0]).toMatchObject({ kind: "blog_post", title });
    expect(body.mentions[0].ref).toMatch(/^b2c:blog_post:/);

    await expect(page.locator('aside.ma-agent a[href*="/marketing/blog/"]').first()).toHaveText(title);
  });
});
