import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost, apiPut } from "@/lib/api/client";
import type { CampaignAudience } from "@/lib/api/emails/campaigns";

/**
 * WhatsApp through respond.io (`/admin/whatsapp`): the connection, templates and drafts, which automatic e-mails also
 * go out on WhatsApp, and the log. Types are handwritten: the backend returns plain JSON for this surface.
 *
 * Scopes: `admin:whatsapp:read` (see), `write` (drafts), `publish` (choose the automatic messages), `send` (test to
 * yourself, message a cohort, re-send). Drafts and links carry the `revision` they were made on; a stale one answers 409.
 */

export type WaStatus = "pending" | "sending" | "sent" | "delivered" | "read" | "failed" | "skipped";
export type WaCategory = "UTILITY" | "MARKETING";
export type WaButton = { type: "url" | "phone_number" | "quick_reply"; text: string; url?: string; phone_number?: string };
export type WaField = { name: string; label: string; sample: string };
export type WaValue = { field?: string; text?: string; fallback?: string };
export type WaValues = Record<string, WaValue>;

export type WaOverview = {
  enabled: boolean;
  configured: boolean;
  production: boolean;
  channel_id: number;
  last_sync: string | null;
  templates: { total: number; approved: number; sendable: number; utility: number };
  messages: Record<WaStatus, number>;
};

export type WaRemoteTemplate = {
  name: string;
  language: string;
  category: string;
  status: string;
  header: { format: string; text: string } | null;
  body: string;
  footer: string;
  buttons: WaButton[];
  variables: string[];
  samples: string[];
  unsupported: string | null;
  sendable: boolean;
};

export type WaContent = {
  header: { kind: "none" | "text" | "image" | "video" | "document"; text: string; url: string };
  body: string;
  footer: string;
  buttons: WaButton[];
  samples: Record<string, string>;
  fields: Record<string, string>;
};

export type WaDraftState = "draft" | "ready" | "submitted" | "archived";

export type WaDraft = {
  template_id: string;
  title: string;
  name: string;
  language: string;
  category: WaCategory;
  type_key: string | null;
  content: WaContent;
  state: WaDraftState;
  /** The draft's own state until respond.io lists its template, then Meta's decision (approved, pending, rejected). */
  stage: string;
  remote_status: string | null;
  submitted_at: string | null;
  revision: number;
  updated_at: string;
};

export type WaFinding = { level: "error" | "warning"; code: string; field: string; message: string };
export type WaDraftDetail = WaDraft & { findings: WaFinding[]; type_title: string | null; fields: WaField[] };
export type WaStarter = { name: string; title: string; group: "customer" | "staff"; type_key: string | null; body: string };
export type WaTemplates = { remote: WaRemoteTemplate[]; drafts: WaDraft[]; starters: WaStarter[] };

export type WaLink = {
  type_key: string;
  template_name: string;
  language: string;
  values: WaValues;
  /** Only customers who meet it get the message; null = everyone. */
  audience: CampaignAudience | null;
  enabled: boolean;
  revision: number;
};

export type WaAutomation = {
  type_key: string;
  title: string;
  group: string;
  rule_id: string | null;
  audience: "customer" | "admin";
  category: string;
  email_enabled: boolean;
  link: (WaLink & { problem: string | null; opt_in: boolean }) | null;
  last_7_days: Partial<Record<WaStatus, number>>;
};

export type WaChoice = WaRemoteTemplate & { fields: Record<string, string>; suggested: boolean; opt_in: boolean };

export type WaAutomationDetail = {
  type_key: string;
  title: string;
  audience: "customer" | "admin";
  category: string;
  fields: WaField[];
  link: WaLink | null;
  templates: WaChoice[];
};

export type WaMessage = {
  message_id: string;
  type_key: string;
  source: "event" | "test" | "cohort" | "manual" | "broadcast";
  recipient_type: "customer" | "admin";
  customer_id: string | null;
  to_number: string | null;
  template_name: string;
  language_code: string;
  body_text: string | null;
  status: WaStatus;
  reason: string | null;
  provider_message_id: string | null;
  created_at: string;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
};

/** One message to a group of customers: sent from «السلات المتروكة», or by the marketing assistant after a person approved it. */
export type WaBroadcast = {
  broadcast_id: string;
  name: string;
  template_name: string;
  language: string;
  status: "sending" | "stopped";
  customers: number;
  messages: Partial<Record<WaStatus, number>>;
  created_at: string;
  stopped_at: string | null;
};

export type WaLogParams = { status?: string; type_key?: string; number?: string; customer_id?: string; limit?: number; offset?: number };
export type WaPreferences = { number: string | null; service: boolean; offers: boolean };
export type WaLinkInput = { template_name: string; language: string; values: WaValues };
export type WaCohortResult = { sent: boolean; buyers: number; count: number; skipped: Record<string, number>; sample: string | null };

/** `matched`: how many still meet the filters; `count`: how many of them get it, `skipped`: why not the others. */
export type WaBroadcastResult = {
  sent: boolean;
  broadcast_id: string | null;
  matched: number;
  count: number;
  skipped: Record<string, number>;
  sample: string | null;
  first_send_at: string;
  minutes: number;
};

const base = "admin/whatsapp";

export const whatsappKeys = {
  all: ["whatsapp"] as const,
  overview: () => [...whatsappKeys.all, "overview"] as const,
  templates: () => [...whatsappKeys.all, "templates"] as const,
  draft: (id: string) => [...whatsappKeys.all, "draft", id] as const,
  automations: () => [...whatsappKeys.all, "automations"] as const,
  automation: (key: string) => [...whatsappKeys.all, "automation", key] as const,
  broadcasts: () => [...whatsappKeys.all, "broadcasts"] as const,
  log: (params: WaLogParams) => [...whatsappKeys.all, "log", params] as const,
  myNumber: () => [...whatsappKeys.all, "my-number"] as const,
  customer: (id: string) => [...whatsappKeys.all, "customer", id] as const,
  cohortFields: () => [...whatsappKeys.all, "cohort-fields"] as const,
  broadcastFields: () => [...whatsappKeys.all, "broadcast-fields"] as const,
};

export const whatsappQueries = {
  overview: () => queryOptions({ queryKey: whatsappKeys.overview(), queryFn: () => apiGet<WaOverview>(base) }),
  templates: () => queryOptions({ queryKey: whatsappKeys.templates(), queryFn: () => apiGet<WaTemplates>(`${base}/templates`) }),
  draft: (id: string) =>
    queryOptions({ queryKey: whatsappKeys.draft(id), queryFn: () => apiGet<WaDraftDetail>(`${base}/drafts/{id}`, { path: { id } }), enabled: Boolean(id) }),
  automations: () =>
    queryOptions({ queryKey: whatsappKeys.automations(), queryFn: () => apiGet<{ items: WaAutomation[] }>(`${base}/automations`) }),
  automation: (key: string) =>
    queryOptions({
      queryKey: whatsappKeys.automation(key),
      queryFn: () => apiGet<WaAutomationDetail>(`${base}/automations/{key}`, { path: { key } }),
      enabled: Boolean(key),
    }),
  broadcasts: () => queryOptions({ queryKey: whatsappKeys.broadcasts(), queryFn: () => apiGet<{ items: WaBroadcast[] }>(`${base}/broadcasts`) }),
  log: (params: WaLogParams) =>
    queryOptions({ queryKey: whatsappKeys.log(params), queryFn: () => apiGet<{ items: WaMessage[]; total: number }>(`${base}/log`, { query: params }) }),
  myNumber: () => queryOptions({ queryKey: whatsappKeys.myNumber(), queryFn: () => apiGet<{ whatsapp: string | null }>(`${base}/my-number`) }),
  customer: (id: string) =>
    queryOptions({ queryKey: whatsappKeys.customer(id), queryFn: () => apiGet<WaPreferences>(`${base}/customers/{id}`, { path: { id } }), enabled: Boolean(id) }),
  cohortFields: () =>
    queryOptions({ queryKey: whatsappKeys.cohortFields(), queryFn: () => apiGet<{ fields: WaField[] }>(`${base}/cohort-fields`), staleTime: Infinity }),
  broadcastFields: () =>
    queryOptions({ queryKey: whatsappKeys.broadcastFields(), queryFn: () => apiGet<{ fields: WaField[] }>(`${base}/broadcast-fields`), staleTime: Infinity }),
};

export const testWhatsappConnection = () => apiPost<{ id: number; name: string | null; source: string | null }>(`${base}/connection/test`);
export const syncWhatsappTemplates = () => apiPost<{ count: number }>(`${base}/templates/sync`);

export function createWhatsappDraft(body: { title?: string; starter?: string; copy_name?: string; copy_language?: string }) {
  return apiPost<WaDraftDetail>(`${base}/drafts`, { body });
}

export function saveWhatsappDraft(
  id: string,
  body: { revision: number; title: string; name: string; language: string; category: WaCategory; type_key: string | null; content: WaContent },
) {
  return apiPut<WaDraftDetail>(`${base}/drafts/{id}`, { path: { id }, body });
}

export function moveWhatsappDraft(id: string, body: { revision: number; state: WaDraftState }) {
  return apiPost<WaDraftDetail>(`${base}/drafts/{id}/state`, { path: { id }, body });
}

/** `audience`: null = everyone; left out = the filter stays as it is. */
export function saveWhatsappAutomation(key: string, body: WaLinkInput & { revision: number; enabled: boolean; audience?: CampaignAudience | null }) {
  return apiPut<WaAutomationDetail>(`${base}/automations/{key}`, { path: { key }, body });
}

export function previewWhatsappAutomation(key: string, body: WaLinkInput, signal?: AbortSignal) {
  return apiPost<{ values: Record<string, string>; body: string; template: WaRemoteTemplate }>(`${base}/automations/{key}/preview`, { path: { key }, body, signal });
}

export function sendWhatsappTest(body: { name: string; language: string; values: Record<string, string> }) {
  return apiPost<{ message_id: string; to_number: string }>(`${base}/test`, { body });
}

/** One template to these customers. `confirm: false` only counts and shows the words. */
export function sendWhatsappBroadcast(body: WaLinkInput & { name: string; audience: CampaignAudience; confirm: boolean }) {
  return apiPost<WaBroadcastResult>(`${base}/broadcasts`, { body });
}

/** For a customer who gave no number of their own (409 when they did); null removes the one we added. */
export function saveCustomerWhatsapp(id: string, whatsapp: string | null) {
  return apiPut<WaPreferences>(`${base}/customers/{id}/number`, { path: { id }, body: { whatsapp } });
}

/** Holds back what is still waiting; messages already sent stay sent. */
export function stopWhatsappBroadcast(id: string) {
  return apiPost<{ not_sent: number }>(`${base}/broadcasts/{id}/stop`, { path: { id } });
}

export function saveMyWhatsappNumber(whatsapp: string | null) {
  return apiPut<{ whatsapp: string | null }>(`${base}/my-number`, { body: { whatsapp } });
}

export function resendWhatsapp(id: string) {
  return apiPost<{ message_id: string }>(`${base}/log/{id}/resend`, { path: { id } });
}

export function sendWhatsappToCohort(cohortId: string, body: WaLinkInput & { confirm: boolean }) {
  return apiPost<WaCohortResult>(`${base}/cohorts/{id}/message`, { path: { id: cohortId }, body });
}
