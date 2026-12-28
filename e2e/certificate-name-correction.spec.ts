import { expect, test, type Page } from "@playwright/test";

/** Learning → Certificates: staff correct the name on a customer's LMS certificates. The API's answers
 * are replaced, the signed-in admin included, so it needs no login and saves nothing. */
const profile = (scopes: string[]) => ({
  admin_user_id: "00000000-0000-4000-8000-000000000001", email: "staff@example.com", status: "active", scopes,
});

test.use({ storageState: { cookies: [], origins: [] } });

/** Two certificates of the LMS: a customer's, and one of a learner without an account here. */
async function stub(page: Page, scopes: string[]) {
  const row = (customer_id: string | null, public_code: string, customer_name: string) => ({
    public_code, customer_id, customer_name, customer_email: customer_id ? "learner@example.com" : null, title: "Digital Marketing Diploma",
    issued_at: "2026-12-20T10:00:00Z", hidden: false, hidden_reason: null, product_id: null, product_slug: null, verify_url: "https://example.com/v",
  });
  const saved: { name: string; body?: unknown } = { name: "Sara Ahmd" };
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 404, json: { detail: "not stubbed" } }));
  await page.route("**/api/v1/admin/me", (route) => route.fulfill({ json: profile(scopes) }));
  await page.route("**/api/v1/admin/certificates/issuer", (route) => route.fulfill({ json: { issuer: "lms" } }));
  await page.route(/\/api\/v1\/admin\/certificates\/lms(\?|$)/, (route) =>
    route.fulfill({ json: { items: [row("c-1", "1001", saved.name), row(null, "1002", "No Account")], total: 2, page: 1, page_size: 25 } }));
  await page.route("**/api/v1/admin/certificates/lms/customers/c-1/name", (route) => {
    expect(route.request().method()).toBe("PUT");
    saved.body = route.request().postDataJSON();
    saved.name = "Sara Ahmed";
    return route.fulfill({ json: { customer_id: "c-1", name: saved.name, certificates: 5, lms_updated: false } });
  });
  return saved;
}

test("staff correct the name on a customer's LMS certificates", async ({ page }) => {
  const saved = await stub(page, ["admin:live_diplomas:manage", "admin:certificates:read", "admin:certificates:issue"]);
  await page.goto("/learning/certificates");
  const buttons = page.getByRole("button", { name: /^(تصحيح الاسم|Correct name)$/ });
  await expect(buttons).toHaveCount(1); // not on the certificate without a B2C account
  await expect(page.getByRole("button", { name: /^(إخفاء|Hide)$/ })).toHaveCount(0); // needs certificates.write
  await buttons.click();
  const dialog = page.locator(".ma-modal"); // the confirmation message is a "dialog" too
  const field = dialog.getByLabel(/^(الاسم|Name)/);
  await expect(field).toHaveValue("Sara Ahmd");
  await field.fill("Sara Ahmed");
  await dialog.getByLabel(/السبب|Reason/).fill("Typo");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/correct-name.png` });
  await dialog.getByRole("button", { name: /^(تصحيح الاسم|Correct name)$/ }).click();
  await expect(dialog).toBeHidden();
  expect(saved.body).toEqual({ name: "Sara Ahmed", reason: "Typo" });
  await expect(page.getByText(/لم يصل الاسم إلى منصة LMS بعد|hasn't reached the LMS yet/)).toBeVisible();
  await expect(page.getByRole("table").getByText("Sara Ahmed")).toBeVisible();
});

test("staff who only edit the catalog don't get the button", async ({ page }) => {
  await stub(page, ["admin:catalog:read", "admin:catalog:write"]);
  await page.goto("/learning/certificates");
  await expect(page.getByText("Sara Ahmd")).toBeVisible();
  await expect(page.getByRole("button", { name: /^(تصحيح الاسم|Correct name)$/ })).toHaveCount(0);
});
