import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

import { fingerprint, qa, qaCustomerRef } from "./support";

/*
 * Deciding refund cases on the admin case page. Each test opens a small (1.00) case on a refundable
 * Stripe order of the QA customer (the front `e2e/refunds.spec.ts` leaves partially refunded orders
 * behind), then rejects or approves it through the decision card and its confirm dialog. Approving
 * sends a real Stripe test-mode refund, so it only takes 1.00 off an order that keeps the rest.
 */

type Preview = { eligible: boolean; remaining_minor: number; reasons: string[] };
type Case = { case_id: string; status: string; decision_reason: string | null; approved_minor: number | null };

const SMALL = 100;

async function json<T>(response: Awaited<ReturnType<APIRequestContext["get"]>>): Promise<T> {
  expect(response.ok(), `${response.url()} → ${response.status()} ${await response.text()}`).toBeTruthy();
  return (await response.json()) as T;
}

/** An order item of the QA customer that can still take a 1.00 refund and keep money left over. */
async function refundableItem(api: APIRequestContext): Promise<string | null> {
  const customerRef = await qaCustomerRef(api);
  // Orders whose refund already failed (the front suite pays one with the "refund fails" card) are
  // refused by Stripe for good, so they can't take another refund.
  const blocked = new Set<string>();
  for (const status of ["failed", "needs_reconciliation"]) {
    const cases = await json<{ items: { order_id: string }[] }>(
      await api.get("/api/v1/admin/refund-cases", { params: { status, q: qa().customer, limit: 200 }, headers: fingerprint }),
    );
    for (const item of cases.items) blocked.add(item.order_id.toLowerCase());
  }
  const orders = await json<{ items: { ref: string; order_id: string; status: string }[] }>(
    await api.get("/api/v1/admin/orders", { params: { customer_ref: customerRef, provider: "stripe", limit: 50 }, headers: fingerprint }),
  );
  for (const order of orders.items.filter((o) => ["paid", "partially_refunded"].includes(o.status) && !blocked.has(o.order_id.toLowerCase()))) {
    const detail = await json<{ lines: { order_item_id: string | null }[] }>(
      await api.get(`/api/v1/admin/orders/${order.ref}`, { headers: fingerprint }),
    );
    for (const line of detail.lines) {
      if (!line.order_item_id) continue;
      const preview = await json<Preview>(
        await api.get(`/api/v1/admin/refund-cases/items/${line.order_item_id}/preview`, { headers: fingerprint }),
      );
      if (preview.eligible && preview.remaining_minor >= 2 * SMALL) return line.order_item_id;
    }
  }
  return null;
}

async function openCase(api: APIRequestContext): Promise<string> {
  const item = await refundableItem(api);
  test.skip(!item, "No refundable Stripe order for the QA customer: run the front e2e/refunds.spec.ts first");
  const created = await json<{ case_id: string }>(
    await api.post("/api/v1/admin/refund-cases", {
      data: { order_item_id: item, amount_minor: SMALL, reason: "e2e: admin decision on the case page" },
      headers: fingerprint,
    }),
  );
  return created.case_id;
}

const getCase = async (api: APIRequestContext, id: string) =>
  json<Case>(await api.get(`/api/v1/admin/refund-cases/${id}`, { headers: fingerprint }));

async function decide(page: Page, caseId: string, reason: string, button: RegExp, dialogTitle: RegExp, confirm: RegExp) {
  await page.goto(`/sales/refunds/${caseId}`);
  await page.getByLabel(/سبب القرار|Decision reason/).fill(reason);
  await page.getByRole("button", { name: button }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(dialogTitle).first()).toBeVisible();
  await dialog.getByRole("button", { name: confirm }).click();
}

test("reject a case: the reason is stored and the decision is final", async ({ page, request }) => {
  const caseId = await openCase(request);
  const reason = "e2e: rejected from the admin case page";
  await decide(page, caseId, reason, /^(رفض|Reject)$/, /رفض الطلب|Reject request/, /^(رفض الطلب|Reject)$/);

  await expect(page.getByText(reason)).toBeVisible();
  await expect.poll(async () => (await getCase(request, caseId)).status, { timeout: 15_000 }).toBe("rejected");
  expect((await getCase(request, caseId)).decision_reason).toBe(reason);

  const again = await request.post(`/api/v1/admin/refund-cases/${caseId}/approve`, { data: { reason: "too late" }, headers: fingerprint });
  expect(again.status()).toBe(409);
});

test("approve a case: Stripe refunds the amount and the case settles", async ({ page, request }) => {
  test.setTimeout(150_000);
  const caseId = await openCase(request);
  await decide(page, caseId, "e2e: approved from the admin case page", /موافقة واسترداد|Approve & refund/, /تأكيد الاسترداد|Confirm refund/, /تنفيذ الاسترداد|Refund now/);

  await expect
    .poll(async () => (await getCase(request, caseId)).status, { timeout: 120_000, intervals: [3_000] })
    .toBe("succeeded");
  const settled = await getCase(request, caseId);
  expect(settled.approved_minor).toBe(SMALL);

  await page.reload();
  await expect(page.getByText(/المبلغ المعتمد|Approved amount/)).toBeVisible();
});
