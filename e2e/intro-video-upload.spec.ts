import { expect, test, type Page } from "@playwright/test";

import { fingerprint } from "./support";

/**
 * Uploading an intro video and attaching it to a product. Storage is faked (nothing is written to a bucket) and
 * writes to the API are captured. INTRO_VIDEO_FILE: a small mp4; INTRO_VIDEO_URL: a public video the storefront finds.
 */
const file = process.env.INTRO_VIDEO_FILE ?? "";
const videoUrl = process.env.INTRO_VIDEO_URL ?? "";
const UPLOAD = "https://55abcd014710955fd80257d6f3364824.r2.cloudflarestorage.com/bucket/catalog/assets/new.mp4";

async function fakeStorage(page: Page) {
  const puts: { type: string | undefined; bytes: number }[] = [];
  await page.route("**/studio/assets/upload-url", (route) =>
    route.fulfill({
      json: {
        upload_url: `${UPLOAD}?signed=1`, method: "PUT", headers: { "Content-Type": "video/mp4" }, bucket: "bucket",
        key: "catalog/assets/new.mp4", public_url: videoUrl, kind: "video", content_type: "video/mp4", expires_in: 900,
      },
    }),
  );
  await page.route(`${UPLOAD}**`, (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "PUT" };
    if (route.request().method() === "PUT")
      puts.push({ type: route.request().headers()["content-type"], bytes: Number(route.request().headers()["content-length"] ?? route.request().postDataBuffer()?.length ?? 0) });
    return route.fulfill({ status: 200, headers: cors });
  });
  await page.route("**/studio/assets", (route) =>
    route.request().method() !== "POST" ? route.fallback() : route.fulfill({
      status: 201,
      json: { asset_id: "6f1c1d9e-0000-4000-8000-000000000001", kind: "video", url: videoUrl, filename: "intro.mp4", content_type: "video/mp4", size_bytes: 1, alt_text: null, created_at: "2026-12-23T00:00:00Z" },
    }),
  );
  return puts;
}

async function product(page: Page, type: string, match: (slug: string) => boolean = () => true): Promise<string> {
  const response = await page.request.get("/api/v1/admin/catalog/products", {
    params: { product_type: type, source: "b2c", limit: 100 }, headers: fingerprint,
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const items = (await response.json()).items as { ref: string; slug: string | null }[];
  return items.find((item) => match(item.slug ?? ""))?.ref ?? "";
}

test.beforeEach(() => test.skip(!file || !videoUrl, "Set INTRO_VIDEO_FILE and INTRO_VIDEO_URL"));

test("studio: upload an intro video and see it on the page", async ({ page }) => {
  const ref = await product(page, "course", (slug) => /^course-\d+$/.test(slug));
  test.skip(!ref, "No course in this database");
  const saved: string[] = [];
  await page.route("**/api/v1/admin/**", (route) => {
    if (route.request().method() === "PUT") saved.push(route.request().postData() ?? "");
    return ["PUT", "PATCH", "DELETE"].includes(route.request().method()) ? route.abort() : route.fallback();
  });
  const puts = await fakeStorage(page);
  await page.goto(`/learning/catalog/${encodeURIComponent(ref)}/studio`);
  await page.getByRole("tab", { name: /بيانات الصفحة|Page Details/ }).click();

  const input = page.locator('input[type="file"][accept="video/mp4,video/webm"]');
  // A file no browser can play is refused before anything is sent.
  await input.setInputFiles({ name: "broken.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a video") });
  await expect(page.getByText(/لا يمكن تشغيل هذا الملف|Browsers can't play this file/)).toBeVisible();
  expect(puts).toHaveLength(0);

  await input.setInputFiles(file);
  const player = page.locator(".ma-intro-video__player");
  await expect(player).toHaveAttribute("src", videoUrl);
  expect(puts).toHaveLength(1);
  expect(puts[0].type).toBe("video/mp4");
  await expect.poll(() => saved.some((body) => body.includes(videoUrl))).toBeTruthy();
  await player.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("studio.png") });

  // The storefront preview shows it, and a click plays our file (not an iframe).
  const frame = page.frameLocator(".ma-studio-preview__frame");
  await frame.getByRole("button", { name: /تشغيل الفيديو التعريفي/ }).click({ timeout: 40_000 });
  const video = frame.locator("video");
  await expect(video).toHaveAttribute("src", videoUrl);
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime), { timeout: 20_000 }).toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath("playing.png") });

  await page.getByRole("button", { name: /إزالة الفيديو|Remove video/ }).click();
  await expect(page.locator("#studio-video")).toHaveValue("");
});

test("live diploma: an uploaded video is saved with the diploma", async ({ page }) => {
  const ref = await product(page, "live_diploma");
  test.skip(!ref, "No live diploma in this database");
  let body = "";
  await page.route("**/admin/catalog/live-diplomas/*", (route) => {
    if (route.request().method() === "GET") return route.fallback();
    body = route.request().postData() ?? "";
    return route.abort();
  });
  await fakeStorage(page);
  await page.goto(`/learning/catalog/${encodeURIComponent(ref)}`);
  await page.getByText(/^(الدبلوم المباشر|Live diploma)$/).first().click();
  await page.locator('input[type="file"][accept="video/mp4,video/webm"]').setInputFiles(file);
  await expect(page.locator(".ma-intro-video__player")).toHaveAttribute("src", videoUrl);
  await page.locator(".ma-intro-video__player").scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("live.png") });
  await page.getByRole("button", { name: /^(حفظ|Save)$/ }).first().click();
  await expect.poll(() => body).toContain(videoUrl);
  expect(JSON.parse(body).marketing).toMatchObject({ intro_video_url: videoUrl, intro_video_youtube_id: null });
});
