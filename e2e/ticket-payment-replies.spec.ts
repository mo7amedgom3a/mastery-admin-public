import { test, expect, type Page } from "@playwright/test";

/** The sales team replies to payment tickets only. The API is answered here, so nothing is read or written. */
test.use({ storageState: { cookies: [], origins: [] } });

const ID = "00000000-0000-0000-0000-0000000000b1";
const at = "2026-12-24T09:00:00Z";

async function open(page: Page, canReply: boolean) {
  const replies: unknown[] = [];
  await page.addInitScript(() => localStorage.setItem("admin.lang", "en"));
  await page.route("**/api/v1/**", (route) => {
    const name = new URL(route.request().url()).pathname.replace("/api/v1/", "");
    if (name === "admin/me") return route.fulfill({ json: { admin_user_id: ID, email: "s@example.test", full_name: "Sales", status: "active", scopes: ["admin:customers:read", "admin:support:payments"] } });
    if (name === `admin/support/b2c/tickets/${ID}`) {
      return route.fulfill({ json: {
        ticket: { ticket_id: ID, ticket_number: "T-1", category_id: ID, category_code: "SUBSCRIPTIONS", category_name_ar: "الاشتراكات", category_name_en: "Subscriptions", subject: "Charged twice", status: "OPEN", priority: "HIGH", requested_priority: "HIGH", customer_name: "Sara", customer_email: "sara@example.test", customer_unread_count: 0, admin_unread_count: 0, message_count: 0, created_at: at, updated_at: at, last_activity_at: at },
        description: "I paid twice", can_reopen: false, can_reply: canReply, initial_attachments: [], messages: [], resolutions: [],
      } });
    }
    if (name.endsWith("/messages")) {
      replies.push(route.request().postDataJSON());
      return route.fulfill({ json: { message_id: ID, ticket_id: ID, sender_type: "ADMIN", sender_name: "Sales", visibility: "PUBLIC", body: "ok", created_at: at, attachments: [] } });
    }
    if (/agents|activity|categories/.test(name)) return route.fulfill({ json: [] });
    return route.fulfill({ status: 404, json: { detail: "not in this test" } });
  });
  await page.goto(`/customers/tickets/${ID}`);
  await expect(page.locator("main")).toContainText("Charged twice");
  return replies;
}

test("a payment ticket: replies, without assigning or resolving", async ({ page }) => {
  const replies = await open(page, true);
  await page.getByPlaceholder(/Write a reply/).fill("We are checking it");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect.poll(() => replies).toMatchObject([{ body: "We are checking it", status_after: "WAITING_FOR_CUSTOMER" }]);
  await expect(page.getByText("Triage & Assignment")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Resolve/ })).toHaveCount(0);
});

test("any other ticket is read only", async ({ page }) => {
  await open(page, false);
  await expect(page.getByPlaceholder(/Write a reply/)).toHaveCount(0);
});
