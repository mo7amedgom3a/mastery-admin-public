import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost, apiPut } from "@/lib/api/client";
import type { CampaignAudience, CampaignMessage, CouponOffer } from "@/lib/api/emails/campaigns";
import type { EmailPreview, EmailRuleStatus, EmailSendResult } from "@/lib/api/emails/studio";

/**
 * «السلات المتروكة» (`/admin/abandoned`): customers who left before paying, and the e-mails that follow them by
 * themselves. Reading needs an order or campaign scope; writing an automation needs what a campaign needs.
 */

export type AbandonedView = "unpaid" | "recovered" | "cart" | "wishlist";
export type AutomationView = Exclude<AbandonedView, "recovered">;

export type MoneyTotal = { currency_code: string; amount: number };

/** `value_usd`: all of `value` in dollars; null when a rate is missing. */
export type AbandonedSummary = {
  days: number;
  unpaid: { customers: number; refused: number; value: MoneyTotal[]; value_usd?: number | null };
  /** `rate`: of everyone who failed to pay in the period, how many paid in the end. */
  recovered: { customers: number; after_email: number; value: MoneyTotal[]; value_usd?: number | null; rate: number | null };
  cart: { customers: number; value: MoneyTotal[]; value_usd?: number | null };
  wishlist: { customers: number; value: MoneyTotal[]; value_usd?: number | null };
};

export type AbandonedOrder = {
  order_id: string;
  title: string | null;
  product_type: string | null;
  status: string;
  amount: number;
  currency_code: string;
  usd_rate?: number | null;
  coupon: string | null;
  created_at: string | null;
  provider: string | null;
  failure_code: string | null;
  failure_message: string | null;
  /** What the customer said stopped them, on the page they come back to. */
  answer?: "price" | "payment" | "unsure" | "later" | null;
  /** When they asked to be reminded by e-mail. */
  remind_at?: string | null;
};

export type AbandonedCustomer = {
  customer_id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  /** Where WhatsApp reaches them. `by_staff`: our team typed the number; `service` false: they turned WhatsApp off. */
  whatsapp?: { number: string | null; by_staff: boolean; service: boolean; offers: boolean };
  country_code: string | null;
  /** Their last step: the newest order, the last product added, or the payment. */
  at: string | null;
  /** Failed tries (orders); 0 for carts and wishlists. */
  tries: number;
  /** Unpaid: the last order is under 2 hours old, so they may still be paying and no e-mail counts it yet. */
  just_now?: boolean;
  opted_out: boolean;
  subscriber: boolean;
  last_email_at: string | null;
  order: AbandonedOrder | null;
  products: { product_id: string; title: string | null; product_type: string; added_at: string | null; amount: number | null; currency_code: string | null; usd_rate?: number | null }[];
  /** Paid after tries: when the first one was, and whether an e-mail went out in between. */
  first_try_at?: string | null;
  emailed?: boolean;
};

export type AbandonedParams = {
  view: AbandonedView;
  days: number;
  status?: string;
  tries?: number;
  product_type?: string;
  q?: string;
  sort?: "recent" | "tries";
  limit?: number;
  offset?: number;
};

export type AutomationKind = {
  key: string;
  view: AutomationView;
  name: string;
  description: string;
  wait_hours: number;
  cap_days: number;
  needs_coupon: boolean;
  message: CampaignMessage;
};

export type Automation = {
  rule_id: string;
  view: AutomationView;
  name: string;
  description: string | null;
  status: EmailRuleStatus;
  revision: number;
  /** Counted from the order, or from the last product added. */
  wait_hours: number;
  min_wait_hours: number;
  cap_days: number | null;
  /** Null: written in the Email studio, so the short form can't show it. */
  message: CampaignMessage | null;
  subject: string;
  template_id: string | null;
  coupons: CouponOffer[];
  coupon_required: boolean;
  /** Only customers who meet it; null = everyone who left. */
  audience?: CampaignAudience | null;
  pending: number;
  sent_customers: number;
  paid_after: number;
  updated_at: string;
};

export type AutomationList = { items: Automation[]; kinds: AutomationKind[]; placeholders: Record<string, string>; result_days: number };

export type AutomationInput = {
  name?: string;
  wait_hours?: number;
  cap_days?: number;
  message?: CampaignMessage;
  coupons?: CouponOffer[];
  coupon_required?: boolean;
  /** null = everyone; left out = unchanged. */
  audience?: CampaignAudience | null;
};

export const abandonedPaths = {
  summary: "admin/abandoned/summary",
  customers: "admin/abandoned/customers",
  automations: "admin/abandoned/automations",
  automation: "admin/abandoned/automations/{rule_id}",
  status: "admin/abandoned/automations/{rule_id}/status",
  preview: "admin/abandoned/automations/preview",
  previewSaved: "admin/abandoned/automations/{rule_id}/preview",
  reach: "admin/abandoned/automations/reach",
  test: "admin/abandoned/automations/{rule_id}/test",
} as const;

export const abandonedKeys = {
  all: ["abandoned"] as const,
  customers: () => [...abandonedKeys.all, "customers"] as const,
  automations: () => [...abandonedKeys.all, "automations"] as const,
};

export const abandonedQueries = {
  summary: (days: number) =>
    queryOptions({
      queryKey: [...abandonedKeys.all, "summary", days] as const,
      queryFn: () => apiGet<AbandonedSummary>(abandonedPaths.summary, { query: { days } }),
    }),
  automations: () =>
    queryOptions({
      queryKey: abandonedKeys.automations(),
      queryFn: () => apiGet<AutomationList>(abandonedPaths.automations),
    }),
  reach: (kind: string, wait_hours: number) =>
    queryOptions({
      queryKey: [...abandonedKeys.all, "reach", kind, wait_hours] as const,
      queryFn: () => apiGet<{ days: number; customers: number }>(abandonedPaths.reach, { query: { kind, wait_hours } }),
      retry: false,
    }),
};

export function listAbandoned(params: AbandonedParams) {
  return apiGet<{ items: AbandonedCustomer[]; total: number; limit: number; offset: number }>(abandonedPaths.customers, { query: params });
}

export function createAutomation(body: AutomationInput & { kind: string }) {
  return apiPost<Automation>(abandonedPaths.automations, { body });
}

export function saveAutomation(rule_id: string, body: AutomationInput & { revision: number }) {
  return apiPut<Automation>(abandonedPaths.automation, { path: { rule_id }, body });
}

export function setAutomationStatus(rule_id: string, status: "active" | "paused" | "archived") {
  return apiPost<Automation>(abandonedPaths.status, { path: { rule_id }, body: { status } });
}

export function previewAutomation(body: { message: CampaignMessage; coupons: CouponOffer[] }, signal?: AbortSignal) {
  return apiPost<EmailPreview>(abandonedPaths.preview, { body, signal });
}

export function previewSavedAutomation(rule_id: string, signal?: AbortSignal) {
  return apiGet<EmailPreview>(abandonedPaths.previewSaved, { path: { rule_id }, signal });
}

export function testAutomation(rule_id: string) {
  return apiPost<EmailSendResult>(abandonedPaths.test, { path: { rule_id } });
}
