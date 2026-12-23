import { expect, test } from "@playwright/test";

import { fingerprint } from "./support";

/** The files the LMS holds for a lesson show beside its name in the curriculum. */
test("curriculum: a lesson lists its LMS files", async ({ page }) => {
  const products = await page.request.get("/api/v1/admin/catalog/products", {
    params: { product_type: "course", source: "b2c", limit: 1 },
    headers: fingerprint,
  });
  expect(products.ok(), await products.text()).toBeTruthy();
  const ref = (await products.json()).items[0]?.ref as string | undefined;
  test.skip(!ref, "No course in this database");

  await page.route("**/api/v1/admin/catalog/products/*/units", (route) =>
    route.request().method() !== "GET" ? route.abort() : route.fulfill({
      json: [{
        id: 1, course_id: 1, name: "الوحدة الأولى", lessons_count: 1,
        lessons: [{
          id: 1, unit_id: 1, name: "الدرس الأول", is_free: false,
          files: [
            { file_id: 1, kind: "video", name: "درس 1.mp4", video_id: "guid", duration: 60 },
            { file_id: 2, kind: "file", name: "مذكرة DISC.pdf", size_bytes: 1963958 },
          ],
        }],
      }],
    }),
  );
  await page.goto(`/learning/catalog/${encodeURIComponent(ref!)}`);
  await page.getByText(/^(محتوى الدورة|Course content)/).first().click();

  await expect(page.getByText("مذكرة DISC.pdf")).toBeVisible();
  await expect(page.getByText("درس 1.mp4")).toBeVisible();
  await page.getByText("مذكرة DISC.pdf").scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("product.png") });

  // The Studio lists the same lessons.
  await page.goto(`/learning/catalog/${encodeURIComponent(ref!)}/studio`);
  await page.getByRole("tab", { name: /محتوى الدورة|Curriculum/ }).click();
  await expect(page.getByText("مذكرة DISC.pdf")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("studio.png") });
});
