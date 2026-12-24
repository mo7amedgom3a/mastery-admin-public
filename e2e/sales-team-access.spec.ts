import { expect as baseExpect, test, type APIRequestContext, type Page } from "@playwright/test";

import { IamWorld, apiAs, expectStatus, ok, pageAs, type Policy } from "./iam-support";
import { qaCustomerRef } from "./support";

/**
 * A member of the real `sales-team` policy, against the running API: adds and removes products from the
 * customer summary, now and on a date. Needs migrations 20280430 and 20280501. The QA customer's grants and
 * schedules made here are removed at the end.
 */
type Change = { change_id: string; product_id: string; action: string; status: string };
type Grant = { order_id: string; product_id: string; status: string; reason: string | null };

// The QA customer has hundreds of orders, and the page loads all of them.
const expect = baseExpect.configure({ timeout: 30_000 });
const REASON = "e2e: sales team access";
let world: IamWorld;
let page: Page;
let sales: APIRequestContext;
let customer: string;
let products: { product_id: string; title: string }[];

const base = () => `/api/v1/admin/customers/${customer}`;
const changes = async () => (await ok<Change[]>(await sales.get(`${base()}/scheduled-access`))).filter((item) => item.status === "pending");
const row = (heading: string, title: string) => page.locator("section", { has: page.getByRole("heading", { name: heading }) }).locator("tbody tr").filter({ hasText: title });

test.beforeAll(async ({ browser }) => {
  world = await IamWorld.create();
  customer = await qaCustomerRef(world.superApi);
  const policy: Policy = await world.template("sales-team");
  const member = await world.user("sales-team", { policies: [policy] });
  sales = await apiAs(member.email);
  const options = await ok<{ product_id: string; title: string | null; owned: boolean }[]>(
    await sales.get(`${base()}/grant-options`, { params: { product_type: "course", limit: 100 } }),
  );
  const titles = options.map((item) => item.title);
  products = options.filter((item) => !item.owned && item.title && titles.filter((title) => title?.includes(item.title!)).length === 1).slice(0, 2)
    .map((item) => ({ product_id: item.product_id, title: item.title!.trim() }));
  expect(products, "two courses the QA customer does not hold").toHaveLength(2);
  page = await pageAs(browser, member.email);
  page.setDefaultTimeout(30_000);
});

test.afterAll(async () => {
  for (const change of sales ? await changes() : []) await sales.delete(`${base()}/scheduled-access/${change.change_id}`);
  const grants = sales ? await ok<Grant[]>(await sales.get(`${base()}/grants`)) : [];
  for (const grant of grants.filter((item) => item.reason === REASON && item.status === "active")) await sales.delete(`${base()}/grants/${grant.order_id}`);
  await page?.context().close();
  await sales?.dispose();
  await world?.cleanup();
});

async function add(title: string, when?: string) {
  await page.getByRole("button", { name: "Add a product" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("searchbox").fill(title);
  await dialog.getByRole("checkbox", { name: title }).check();
  if (when) {
    await dialog.getByRole("combobox", { name: "When to add" }).click();
    await page.getByRole("option", { name: when }).click();
  }
  await dialog.getByRole("textbox", { name: "Reason" }).fill(REASON);
  await dialog.getByRole("button", { name: when ? "Schedule" : "Grant access", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test("the sales team adds and removes products, now and on a date", async () => {
  test.setTimeout(180_000);
  const [now, later] = products;
  await page.goto(`/sales/summary?customer=${customer}`);
  await add(now.title);
  await expect(row("Purchases and added products", now.title).first()).toContainText(/Added by staff.*Active/s);

  await add(later.title, "After a week");
  await expect(row("Scheduled changes", later.title)).toContainText(/Add.*Waiting/s);
  await expect(row("Purchases and added products", later.title).filter({ hasText: "Active" })).toHaveCount(0);

  const remove = page.getByRole("button", { name: `Remove ${now.title}` });
  const dialog = page.getByRole("dialog");
  await remove.first().click();
  await dialog.getByRole("combobox", { name: "When to remove" }).click();
  await page.getByRole("option", { name: "After a month" }).click();
  await dialog.getByRole("textbox", { name: "Reason" }).fill(REASON);
  await dialog.getByRole("button", { name: "Schedule removal" }).click();
  await expect(row("Scheduled changes", now.title)).toContainText(/Remove.*Waiting/s);
  await expect(row("Purchases and added products", now.title).first()).toContainText("Active");
  expect((await changes()).map((item) => [item.action, item.product_id])).toEqual([["grant", later.product_id], ["revoke", now.product_id]]);
  await page.screenshot({ path: test.info().outputPath("scheduled.png"), fullPage: true });

  await page.getByRole("button", { name: `Cancel schedule ${later.title}` }).click();
  await dialog.getByRole("button", { name: "Cancel schedule" }).click();
  await expect(row("Scheduled changes", later.title)).toHaveCount(0);

  await remove.first().click();
  await dialog.getByRole("textbox", { name: "Reason" }).fill(REASON);
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(row("Purchases and added products", now.title).first()).toContainText("Revoked");
});

test("it still cannot edit or create customers", async () => {
  expectStatus(await sales.patch(base(), { data: { full_name: "Changed" } }), 403);
  expectStatus(await sales.post(`${base()}/notes`, { data: { body: "note" } }), 403);
});
