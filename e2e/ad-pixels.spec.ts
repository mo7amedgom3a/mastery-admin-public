import { expect, test } from "@playwright/test";

/*
 * Ad pixels, end to end: a wrong id is refused, switching a pixel off takes it off the public list the
 * storefront reads, and switching it on puts it back. Restores TikTok's row.
 */

type PublicPixels = { items: { platform: string; pixel_id: string }[] };

test("staff switch a pixel off and on, and a wrong id is refused", async ({ page, request }) => {
  const live = async () => ((await (await request.get("/api/v1/ad-pixels")).json()) as PublicPixels).items.map((item) => item.platform);
  await page.goto("/marketing/ad-pixels");
  const card = page.locator("section.ma-panel").filter({ has: page.locator("#pixel-tiktok") });
  const save = card.getByRole("button", { name: /^(Save|حفظ)$/ });
  const id = card.locator("#pixel-tiktok");
  const original = await id.inputValue();
  expect(original).not.toBe("");
  await expect(save).toBeDisabled();

  await id.fill("not a pixel");
  await save.click();
  await expect(card.getByRole("alert")).toBeVisible();
  await id.fill(original);

  await card.locator("#pixel-tiktok-enabled").uncheck();
  await save.click();
  await expect(save).toBeDisabled();
  await expect.poll(live).not.toContain("tiktok");

  await card.locator("#pixel-tiktok-enabled").check();
  await save.click();
  await expect(save).toBeDisabled();
  await expect.poll(live).toContain("tiktok");
  await page.screenshot({ path: test.info().outputPath("ad-pixels.png"), fullPage: true });
});
