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

  test("the page's course is the default mention and a part can be picked", async ({ page }) => {
    const courseId = process.env.E2E_COURSE_ID ?? "7bf84e3c-beb9-d602-75ef-e5e339da2a77";
    await page.route("**/api/v1/admin/agents/turns", (route) =>
      route.fulfill({
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
        body: `data: ${JSON.stringify({ type: "final", thread_id: null, answer: "ok", proposals: [] })}\n\n`,
      }),
    );
    await page.goto(`/learning/catalog/${courseId}`);
    await page.locator(".ma-agent-launcher").first().click();
    const box = page.getByRole("textbox", { name: /رسالتك|Your message/ });
    await expect(box).toBeVisible();

    // "This page: <course>" is there without typing @.
    const chip = page.locator("aside.ma-agent").getByText(/هذه الصفحة:|This page:/);
    await expect(chip).toBeVisible({ timeout: 15_000 });

    // Narrow it to the Studio header.
    await page.getByRole("button", { name: /اختر جزءًا من الصفحة|Pick a part of the page/ }).click();
    await page.getByRole("option", { name: /الترويسة|Header/ }).click();

    // And mention the same course's pricing from the @ menu (→ opens a record's parts).
    await box.click();
    // Any other course: picking the page's own course would replace the page mention.
    const pageTitle = ((await chip.locator("..").innerText()).split(":").at(-1) ?? "").split("›")[0].trim();
    await box.pressSequentially("@دورة ال");
    const first = page.getByRole("option").filter({ hasNotText: pageTitle }).first();
    await expect(first).toBeVisible({ timeout: 15_000 });
    await first.getByRole("button", { name: /أجزاء|Parts of/ }).click();
    await page.getByRole("option", { name: /التسعير|Pricing/ }).click();
    await expect(box).toHaveValue(/@.+ › (التسعير|Pricing) $/);
    await box.pressSequentially("compare");

    const request = page.waitForRequest((r) => r.url().includes("/admin/agents/turns") && r.method() === "POST");
    await page.keyboard.press("Enter");
    const body = JSON.parse((await request).postData() ?? "{}");
    const pageMention = body.mentions.find((item: { page?: boolean }) => item.page);
    expect(pageMention).toMatchObject({ path: "studio.header", page: true });
    expect(body.mentions.some((item: { path?: string; page?: boolean }) => item.path === "pricing" && !item.page)).toBe(true);
  });
});
