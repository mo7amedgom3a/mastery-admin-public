import { expect, test, type Page } from "@playwright/test";

import { fingerprint } from "./support";

/*
 * Installments are on for every product: staff switch them off for one product, narrow them to a price range, or
 * stop them for everyone. Everything is put back at the end.
 */

type Policy = Record<string, unknown> & { is_enabled: boolean };
type Product = { product_id: string; title: string; price_sar: number; mode: string; offered: boolean };

const BASE = "/api/v1/admin/installments";
let policy: Policy;
let product: Product;

const products = async (page: Page, params: Record<string, string | number> = {}) =>
  (await (await page.request.get(`${BASE}/products`, { params, headers: fingerprint })).json()) as { items: Product[]; total: number };
const current = async (page: Page) => (await products(page, { query: product.title, limit: 100 })).items.find((item) => item.product_id === product.product_id)!;
// A write with the session cookie must come from the admin's own origin.
const put = async (page: Page, path: string, data: unknown) => {
  const response = await page.request.put(`${BASE}/${path}`, { data, headers: { ...fingerprint, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBeTruthy();
};

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await page.goto("/sales/installments");
  policy ??= await (await page.request.get(`${BASE}/settings`, { headers: fingerprint })).json();
  product ??= (await products(page, { state: "on", limit: 5 })).items.find((item) => item.mode === "default")!;
});

test.afterEach(async ({ page }) => {
  await put(page, "settings", policy);
  await put(page, "products/mode", { product_ids: [product.product_id], mode: "default" });
});

test("one product is switched off in the products list, and on again on its own page", async ({ page }) => {
  await page.getByRole("link", { name: "المنتجات", exact: true }).last().click();
  await page.getByPlaceholder("ابحث باسم المنتج…").fill(product.title);
  const row = page.getByRole("row").filter({ hasText: product.title }).first();
  await expect(row.getByText("يظهر التقسيط")).toBeVisible();
  await row.getByRole("combobox").click();
  await page.getByRole("option", { name: "موقوف" }).click();
  await expect(row.getByText("لا يظهر")).toBeVisible();
  expect(await current(page)).toMatchObject({ mode: "off", offered: false });

  await row.getByRole("link").click();
  await expect(page.getByText("أوقف الفريق التقسيط لهذا المنتج.")).toBeVisible();
  await page.getByRole("tab", { name: "متاح دائمًا" }).click();
  await expect(page.getByText("الخطط العامة المعروضة الآن")).toBeVisible();
  await expect(page.getByRole("region", { name: "3 دفعات" })).toBeVisible();
  expect(await current(page)).toMatchObject({ mode: "on", offered: true });
});

test("a price range and the switch for everyone", async ({ page }) => {
  await page.getByRole("link", { name: "الخطط والإعدادات" }).click();
  await expect(page.getByRole("region", { name: "3 دفعات" })).toBeVisible();
  await expect(page.getByRole("region", { name: "6 دفعات" })).toBeVisible();
  const to = page.getByLabel("إلى سعر (ريال)");
  const save = page.getByRole("button", { name: "حفظ", exact: true });
  await page.getByLabel("من سعر (ريال)").fill("100");
  await to.fill("50");
  await expect(save).toBeDisabled();
  await to.fill(String(Math.max(101, Math.floor(product.price_sar) - 1)));
  await save.click();
  await expect(page.getByText("حُفظت إعدادات التقسيط").first()).toBeVisible();
  expect(await current(page)).toMatchObject({ mode: "default", offered: false });

  await page.getByRole("tab", { name: "موقوف للجميع" }).click();
  await expect(page.getByText("لا يستطيع أي عميل بدء تقسيط جديد")).toBeVisible();
  await save.click();
  await expect.poll(async () => ((await (await page.request.get(`${BASE}/settings`, { headers: fingerprint })).json()) as Policy).is_enabled).toBe(false);
  await page.getByRole("link", { name: "المنتجات", exact: true }).last().click();
  await expect(page.getByText("التقسيط موقوف لكل المنتجات")).toBeVisible();
});
