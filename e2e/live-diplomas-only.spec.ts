import { test, expect, type Page } from "@playwright/test";

/** The sales team manages live diplomas and only reads the other products. The API is answered here, so nothing is read or written. */
test.use({ storageState: { cookies: [], origins: [] } });

const ID = "00000000-0000-0000-0000-0000000000b1";
const product = (type: string, title: string, id: string) => ({
  ref: `b2c:${id}`, product_id: id, source: "b2c", product_type: type, title, slug: title.toLowerCase().replace(/ /g, "-"), status: "published", updated_at: "2026-12-24T09:00:00Z",
});
const live = product("live_diploma", "Live one", "00000000-0000-0000-0000-0000000000c1");
const course = product("course", "Course one", "00000000-0000-0000-0000-0000000000c2");

async function open(page: Page, path: string, scopes: string[]) {
  await page.addInitScript(() => localStorage.setItem("admin.lang", "en"));
  await page.route("**/api/v1/**", (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.replace("/api/v1/", ""));
    if (name === "admin/me") return route.fulfill({ json: { admin_user_id: ID, email: "s@example.test", full_name: "Sales", status: "active", scopes } });
    if (name === "admin/catalog/products") return route.fulfill({ json: { items: [live, course], total: 2, limit: 20, offset: 0 } });
    for (const item of [live, course]) {
      if (name === `admin/catalog/products/${item.ref}`) return route.fulfill({ json: { product: item, b2c: { product: item, prices: [], category_ids: [], admin_tags: [], skills: [], instructors: [] }, legacy: null, links: { b2c_product_id: item.product_id } } });
    }
    return route.fulfill({ status: 404, json: { detail: "not in this test" } });
  });
  await page.goto(path);
}

const SALES = ["admin:catalog:read", "admin:live_diplomas:manage"];
const row = (page: Page, title: string) => page.locator("tbody tr", { hasText: title });

test("the list: actions on live diplomas only", async ({ page }) => {
  await open(page, "/learning/catalog", SALES);
  await expect(row(page, "Live one").getByRole("button", { name: "Unpublish" })).toBeVisible();
  await expect(row(page, "Course one")).toBeVisible();
  await expect(row(page, "Course one").getByRole("button", { name: "Unpublish" })).toHaveCount(0);
  await expect(page.getByTestId("catalog-select")).toHaveCount(0);
  await expect(page.getByTestId("catalog-unpublish-unavailable")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Create course" })).toHaveCount(0);
  await page.goto("/learning/live");
  await expect(page.getByRole("link", { name: "Create live diploma" })).toBeVisible();
});

test("a product page: publish and delete on a live diploma, neither on a course", async ({ page }) => {
  await open(page, `/learning/catalog/${encodeURIComponent(live.ref)}`, SALES);
  await expect(page.getByRole("heading", { name: "Live one" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Unpublish" }).first()).toBeAttached();
  await page.goto(`/learning/catalog/${encodeURIComponent(course.ref)}`);
  await expect(page.getByRole("heading", { name: "Course one" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Unpublish" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Delete/ })).toHaveCount(0);
});

test("the new live diploma page opens, the new course page does not", async ({ page }) => {
  await open(page, "/learning/live-diplomas/new", SALES);
  await expect(page.locator("main input").first()).toBeVisible();
  await page.goto("/learning/courses/new");
  await expect(page.locator("main")).toBeVisible();
  await expect(page.locator("main input")).toHaveCount(0);
});

test("catalog staff keep every action", async ({ page }) => {
  await open(page, "/learning/catalog", ["admin:catalog:read", "admin:catalog:write", "admin:catalog:create", "admin:catalog:update", "admin:catalog:delete", "admin:catalog:publish"]);
  await expect(row(page, "Live one").getByRole("button", { name: "Unpublish" })).toBeVisible();
  await expect(row(page, "Course one").getByRole("button", { name: "Unpublish" })).toBeVisible();
  await expect(page.getByTestId("catalog-select")).toHaveCount(2);
});
