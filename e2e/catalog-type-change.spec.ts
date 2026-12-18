import { expect, test, type APIRequestContext } from "@playwright/test";

import { fingerprint } from "./support";

/*
 * Changing a product's type. Staff turn a course into a diploma from the product page: the modal previews the
 * new slug (the old one redirects), then applies. The catalog list can be narrowed to products whose type needs
 * review, and the bulk "Change type…" action previews per product before applying. The test makes its own
 * course, turns it into a diploma and back, and leaves it unpublished.
 */

type Item = { ref: string; slug: string; product_type: string; type_review?: string | null };
type Page = { items: Item[]; total: number };

/** Unsafe API calls need the app's origin, as the browser sends it (the API blocks cross-site writes). */
const appHeaders = () => ({ ...fingerprint, Origin: new URL(test.info().project.use.baseURL ?? "http://localhost:5173").origin });

const list = async (request: APIRequestContext, params: Record<string, string>) =>
  (await (await request.get("/api/v1/admin/catalog/products", { params, headers: fingerprint })).json()) as Page;

test("change a course into a diploma and back", async ({ page, request }) => {
  test.setTimeout(120_000);
  const stamp = Date.now().toString(36);
  const title = `دورة تغيير النوع ${stamp}`;
  const categories = (await (await request.get("/api/v1/catalog/categories")).json()) as { category_id: string }[];
  const created = await request.post("/api/v1/admin/catalog/products", {
    data: {
      product_type: "course", title, price: 10, currency_code: "USD", published: true,
      category_ids: [categories[0].category_id],
    },
    headers: appHeaders(),
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { ref, product } = (await created.json()) as { ref: string; product: { slug: string } };
  const number = /^course-(\d+)$/.exec(product.slug)?.[1];
  expect(number, product.slug).toBeTruthy();

  try {
    // Single product: preview, then apply.
    await page.goto(`/learning/catalog/${encodeURIComponent(ref)}`);
    await page.getByTestId("change-type-button").click();
    let dialog = page.getByRole("dialog");
    await dialog.getByRole("tab", { name: /^(دبلوم|Diploma)$/ }).click();
    // The preview shows the new storefront URL (/diplomas/<n>) and the old slug that redirects to it.
    await expect(dialog.getByTestId("type-change-preview")).toContainText(`/diplomas/${number}`, { timeout: 15_000 });
    await dialog.getByRole("button", { name: /^(تغيير النوع|Change type)$/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => (await list(request, { query: stamp })).items[0]?.product_type).toBe("diploma");

    // The old storefront slug still resolves, to the new one.
    const resolved = await request.get(`/api/v1/catalog/products/${product.slug}`);
    expect(resolved.ok(), await resolved.text()).toBeTruthy();
    expect(((await resolved.json()) as { product?: { slug?: string }; slug?: string }).product?.slug ?? "").toBe(
      `diploma-${number}`,
    );

    // The new diploma's title doesn't start with «دبلوم», so the type review flags it.
    const flagged = await list(request, { query: stamp, type_review: "true" });
    expect(flagged.items.map((item) => item.type_review)).toEqual(["course_candidate"]);

    await page.goto("/learning/catalog");
    await page.getByRole("searchbox", { name: /ابحث بالعنوان أو الرابط|Search title or slug/ }).fill(stamp);
    await page.getByRole("combobox", { name: /مراجعة النوع: الكل|Type review: all/ }).click();
    await page.getByRole("option", { name: /^(نوعه يحتاج مراجعة|Type needs review)$/ }).click();
    const row = page.getByRole("row").filter({ hasText: stamp });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(/ربما دورة وليست دبلوماً|Maybe a course, not a diploma/);

    // Bulk: back to a course.
    await row.getByTestId("catalog-select").check();
    await page.getByTestId("catalog-bulk-type").click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("catalog-bulk-type-preview")).toContainText(`course-${number}`, { timeout: 15_000 });
    await dialog.getByTestId("catalog-bulk-type-confirm").click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => (await list(request, { query: stamp })).items[0]?.product_type).toBe("course");
  } finally {
    await request.post(`/api/v1/admin/catalog/products/${encodeURIComponent(ref)}/status`, {
      data: { status: "unpublished" },
      headers: appHeaders(),
    });
  }
});
