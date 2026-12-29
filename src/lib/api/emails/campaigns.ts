import { queryOptions } from "@tanstack/react-query";

import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api/client";
import type { EmailPreview, EmailRuleCategory, EmailSendResult } from "@/lib/api/emails/studio";

/**
 * E-mail campaigns and reminders (`/admin/emails/campaigns`): customers chosen by filters or by e-mail, a message, and a
 * send now or later. Scope `admin:emails:campaigns` (sales and support), or the Email studio's own scopes. A send is
 * refused (409) when many more customers match than `expected_count`.
 */

export type CampaignStatus = "draft" | "scheduled" | "sending" | "paused" | "done" | "cancelled";
export type RecipientStatus = "pending" | "sent" | "skipped" | "failed";

/** Defaults are left out: `{}` is "filters, none chosen". */
export type CampaignAudience = {
  mode?: "filters" | "list";
  customer_ids?: string[];
  emails?: string[];
  /** A reminder about this one order. */
  order_id?: string | null;
  order_statuses?: string[];
  orders_min?: number;
  orders_max?: number | null;
  product_types?: string[];
  product_ids?: string[];
  order_days?: number | null;
  ordered_from?: string | null;
  ordered_to?: string | null;
  order_amount_min?: number | null;
  currency?: string | null;
  provider?: "stripe" | "tamara" | null;
  coupon?: string | null;
  wait_hours?: number;
  buyer?: "any" | "never_paid" | "has_paid";
  subscription?: "any" | "active" | "ended" | "never";
  owns_product_ids?: string[];
  not_owns_product_ids?: string[];
  countries?: string[];
  signup_days_min?: number | null;
  signup_days_max?: number | null;
  inactive_days?: number | null;
  open_ticket?: "any" | "yes" | "no";
  /** Has products waiting there, and started no order since. */
  basket?: "cart" | "wishlist" | null;
  basket_days?: number | null;
  basket_product_types?: string[];
  /** Only these customers, while they still meet the filters. */
  among?: string[];
  quiet_days?: number;
};

/** A coupon and the customers it is for; no condition = everyone the coupons above it left. */
export type CouponOffer = {
  promotion_id: string;
  product_types?: string[];
  product_ids?: string[];
  /** They tried to pay at least this many times. */
  orders_min?: number;
  /** USD. */
  amount_min?: number | null;
  buyer?: "any" | "never_paid" | "has_paid";
  countries?: string[];
};

/** A coupon staff can give out. `working`: checkout takes it now or once it starts. */
export type CouponChoice = {
  promotion_id: string;
  code: string;
  name: string | null;
  discount: string;
  starts_at: string | null;
  ends_at: string | null;
  product_types: string[];
  product_ids: string[];
  by_category: boolean;
  first_purchase_only: boolean;
  working: boolean;
};

export type CampaignMessage = {
  subject: string;
  preheader: string;
  heading: string;
  paragraphs: string[];
  button_label: string;
  button_url: string;
  support_button: boolean;
  /** A green button that opens a WhatsApp chat with the sales team. Absent in messages saved before it existed. */
  whatsapp_button?: boolean;
  /** In order: each customer gets the first that fits and that checkout accepts for their order. */
  coupons?: CouponOffer[];
  /** Leaves out customers who would get no coupon. */
  coupon_required?: boolean;
};

export type CampaignRow = {
  campaign_id: string;
  name: string;
  category: EmailRuleCategory;
  status: CampaignStatus;
  status_reason: string | null;
  audience: CampaignAudience;
  message: CampaignMessage;
  template_id: string | null;
  type_key: string;
  expected_count: number | null;
  scheduled_at: string | null;
  prepared_at: string | null;
  finished_at: string | null;
  revision: number;
  counts: Record<RecipientStatus, number>;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
};

export type CampaignDetail = CampaignRow & {
  /** The message's HTML was edited in the studio, so the short form no longer matches it. */
  custom_html: boolean;
  /** Customers who paid for something within 14 days after their e-mail. */
  purchased_after?: number;
};

export type CampaignOptions = {
  order_statuses: Record<string, string>;
  product_types: Record<string, string>;
  statuses: Record<CampaignStatus, string>;
  placeholders: Record<string, string>;
  categories: Record<EmailRuleCategory, string>;
  presets: { key: string; title: string; description: string; category: EmailRuleCategory }[];
  countries: { code: string; name: string }[];
  currencies: string[];
  max_recipients: number;
};

export type AudiencePerson = {
  customer_id: string;
  email: string;
  full_name: string | null;
  orders: number;
  last_order_at: string | null;
  product: string | null;
  order_status: string | null;
};

export type AudiencePreview = {
  count: number;
  opted_out: number;
  over_limit: boolean;
  unknown_emails: string[];
  items: AudiencePerson[];
};

export type CampaignCheck = {
  campaign: CampaignRow;
  problems: string[];
  count: number;
  opted_out: number;
  unknown_emails: string[];
  sample: AudiencePerson[];
  /** How many of the first `counted` customers get each coupon now; null without coupons. `required`: those with none get no e-mail. */
  coupons?: { counted: number; none: number; required: boolean; items: { code: string; count: number }[] } | null;
};

export type CampaignRecipient = {
  customer_id: string;
  email: string | null;
  full_name: string | null;
  status: RecipientStatus;
  reason: string | null;
  coupon_code?: string | null;
  sent_at: string | null;
  updated_at: string;
};

export type CampaignProduct = { product_id: string; title: string; product_type: string; status: string };

/** An e-mail that fits the order, with its text ready to send or edit. */
export type OrderReminderKind = { key: string; title: string; description: string; message: CampaignMessage };

export type OrderReminder = {
  order_id: string;
  email: string | null;
  full_name: string | null;
  product: string;
  order_status: string;
  /** Why none can be sent now, for staff. */
  blocked: string | null;
  kinds: OrderReminderKind[];
  placeholders: Record<string, string>;
  history: {
    campaign_id: string;
    name: string;
    status: CampaignStatus;
    created_at: string;
    created_by_name: string | null;
    /** Null until the worker picks it up. */
    result: RecipientStatus | null;
    reason: string | null;
    sent_at: string | null;
  }[];
  /** One went out in the last 24 hours: another needs `again`. */
  recent: boolean;
};

/** `about_order`: true = reminders about one order, false = the others. */
export type CampaignListParams = { status?: CampaignStatus; about_order?: boolean; q?: string; limit?: number; offset?: number };
export type RecipientParams = { status?: RecipientStatus; limit?: number; offset?: number };

export const campaignPaths = {
  list: "admin/emails/campaigns",
  options: "admin/emails/campaigns/options",
  products: "admin/emails/campaigns/products",
  coupons: "admin/emails/campaigns/coupons",
  audience: "admin/emails/campaigns/audience",
  item: "admin/emails/campaigns/{campaign_id}",
  duplicate: "admin/emails/campaigns/{campaign_id}/duplicate",
  preview: "admin/emails/campaigns/{campaign_id}/preview",
  test: "admin/emails/campaigns/{campaign_id}/test",
  check: "admin/emails/campaigns/{campaign_id}/check",
  send: "admin/emails/campaigns/{campaign_id}/send",
  control: "admin/emails/campaigns/{campaign_id}/{action}",
  recipients: "admin/emails/campaigns/{campaign_id}/recipients",
  orderReminder: "admin/emails/orders/{order_id}/reminder",
  orderReminderPreview: "admin/emails/orders/{order_id}/reminder/preview",
} as const;

export const campaignKeys = {
  all: ["emails", "campaigns"] as const,
  list: (params: CampaignListParams) => [...campaignKeys.all, "list", params] as const,
  options: () => [...campaignKeys.all, "options"] as const,
  item: (id: string) => [...campaignKeys.all, "item", id] as const,
  audience: (id: string, category: string, audience: CampaignAudience) => [...campaignKeys.all, "audience", id, category, audience] as const,
  recipients: (id: string, params: RecipientParams) => [...campaignKeys.all, "item", id, "recipients", params] as const,
};

export const orderReminderKey = (orderId: string) => [...campaignKeys.all, "order", orderId] as const;

const running = (status: CampaignStatus | undefined) => status === "sending" || status === "scheduled";

export const campaignQueries = {
  list: (params: CampaignListParams) =>
    queryOptions({
      queryKey: campaignKeys.list(params),
      queryFn: () => apiGet<{ items: CampaignRow[]; total: number }>(campaignPaths.list, { query: params }),
    }),
  options: () =>
    queryOptions({
      queryKey: campaignKeys.options(),
      queryFn: () => apiGet<CampaignOptions>(campaignPaths.options),
      staleTime: 10 * 60_000,
    }),
  item: (id: string) =>
    queryOptions({
      queryKey: campaignKeys.item(id),
      queryFn: () => apiGet<CampaignDetail>(campaignPaths.item, { path: { campaign_id: id } }),
      enabled: Boolean(id),
      refetchInterval: (query) => (running(query.state.data?.status) ? 10_000 : false),
    }),
  /** Products for a filter: a search, or the names of `ids`. Needs no catalog scope, which support staff lack. */
  products: (params: { q?: string; ids?: string[] }) =>
    queryOptions({
      queryKey: [...campaignKeys.all, "products", params] as const,
      queryFn: () => apiGet<{ items: CampaignProduct[] }>(campaignPaths.products, { query: params }),
      staleTime: 60_000,
    }),
  /** Coupons to give out: a search, or the ones in `ids`. Personal and referral codes aren't listed. */
  coupons: (params: { q?: string; ids?: string[] }) =>
    queryOptions({
      queryKey: [...campaignKeys.all, "coupons", params] as const,
      queryFn: () => apiGet<{ items: CouponChoice[] }>(campaignPaths.coupons, { query: params }),
      staleTime: 60_000,
    }),
  audience: (id: string, category: EmailRuleCategory, audience: CampaignAudience) =>
    queryOptions({
      queryKey: campaignKeys.audience(id, category, audience),
      queryFn: ({ signal }) =>
        apiPost<AudiencePreview>(campaignPaths.audience, { body: { audience, category, campaign_id: id, limit: 8 }, signal }),
      retry: false,
    }),
  orderReminder: (orderId: string) =>
    queryOptions({
      queryKey: orderReminderKey(orderId),
      queryFn: () => apiGet<OrderReminder>(campaignPaths.orderReminder, { path: { order_id: orderId } }),
      refetchInterval: (query) =>
        query.state.data?.history.some((row) => running(row.status) && (row.result === null || row.result === "pending")) ? 5_000 : false,
    }),
  recipients: (id: string, params: RecipientParams) =>
    queryOptions({
      queryKey: campaignKeys.recipients(id, params),
      queryFn: () =>
        apiGet<{ items: CampaignRecipient[]; total: number }>(campaignPaths.recipients, { path: { campaign_id: id }, query: params }),
    }),
};

export function createCampaign(body: { name: string; preset?: string; audience?: CampaignAudience }) {
  return apiPost<CampaignDetail>(campaignPaths.list, { body });
}

export function saveCampaign(
  campaign_id: string,
  body: { revision: number; name?: string; audience?: CampaignAudience; message?: CampaignMessage; replace_html?: boolean },
) {
  return apiPut<CampaignDetail>(campaignPaths.item, { path: { campaign_id }, body });
}

export function deleteCampaign(campaign_id: string) {
  return apiDelete<{ deleted: boolean }>(campaignPaths.item, { path: { campaign_id } });
}

export function duplicateCampaign(campaign_id: string) {
  return apiPost<CampaignDetail>(campaignPaths.duplicate, { path: { campaign_id } });
}

export function previewCampaign(campaign_id: string, message: CampaignMessage | null, signal?: AbortSignal) {
  return apiPost<EmailPreview>(campaignPaths.preview, { path: { campaign_id }, body: { message }, signal });
}

export function testCampaign(campaign_id: string) {
  return apiPost<EmailSendResult>(campaignPaths.test, { path: { campaign_id } });
}

export function checkCampaign(campaign_id: string) {
  return apiGet<CampaignCheck>(campaignPaths.check, { path: { campaign_id } });
}

export function sendCampaign(campaign_id: string, body: { revision: number; expected_count: number; scheduled_at?: string | null }) {
  return apiPost<CampaignDetail>(campaignPaths.send, { path: { campaign_id }, body });
}

export function controlCampaign(campaign_id: string, action: "pause" | "resume" | "cancel") {
  return apiPost<CampaignDetail>(campaignPaths.control, { path: { campaign_id, action } });
}

export function previewOrderReminder(order_id: string, message: CampaignMessage, signal?: AbortSignal) {
  return apiPost<EmailPreview>(campaignPaths.orderReminderPreview, { path: { order_id }, body: { message }, signal });
}

export function sendOrderReminder(order_id: string, body: { kind: string; message: CampaignMessage; again?: boolean }) {
  return apiPost<CampaignDetail>(campaignPaths.orderReminder, { path: { order_id }, body });
}
