import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost, apiPut } from "@/lib/api/client";
import type { CouponOffer } from "@/lib/api/emails/campaigns";

/**
 * Email studio (`/admin/emails`): every e-mail the platform sends, as editable types with versions, the layouts
 * around them, the sent log and customers' e-mail settings. Types are handwritten (like webhooks): the backend
 * returns plain JSON for this surface.
 *
 * Scopes: `admin:emails:read` (see), `write` (drafts, versions, customer settings), `publish` (put live, archive,
 * switch types), `send` (test to yourself, re-send). Every save carries the `revision` it was made on; a stale one
 * answers 409.
 */

export type EmailCategory = "security" | "transactional" | "learning" | "marketing";
export type EmailAudience = "customer" | "expert" | "admin";
export type EmailTemplateStatus = "draft" | "active" | "archived";
export type EmailLogStatus = "rendered" | "sent" | "failed" | "suppressed" | "test";
export type EmailRotation = "sequential" | "first";

export type EmailTypeSummary = {
  key: string;
  title: string;
  description: string;
  audience: EmailAudience;
  category: EmailCategory;
  group: string;
  category_label: string;
  group_label: string | null;
  audience_label: string;
  locked: boolean;
  customer_can_opt_out: boolean;
  rotating: boolean;
  bell: boolean;
};

export type EmailTypeRow = EmailTypeSummary & {
  enabled: boolean;
  rotation: EmailRotation;
  templates: Partial<Record<EmailTemplateStatus, number>>;
  stats_7d: Partial<Record<EmailLogStatus, number>>;
  last_sent_at: string | null;
};

export type EmailTypesList = {
  items: EmailTypeRow[];
  categories: Record<EmailCategory, string>;
  groups: Record<string, string>;
  audiences: Record<EmailAudience, string>;
};

export type EmailVariable = { name: string; label: string; sample: unknown; base: boolean };

export type EmailTemplateRow = {
  template_id: string;
  name: string;
  locale: string;
  layout_key: string | null;
  sort: number;
  status: EmailTemplateStatus;
  builtin_key: string | null;
  draft_subject: string;
  published_subject: string | null;
  published_version: number;
  revision: number;
  updated_by: string | null;
  updated_at: string;
  has_changes: boolean;
};

export type EmailTiming = {
  name: string;
  label: string;
  hint: string;
  default: number;
  minimum: number;
  maximum: number;
  value: number;
};

export type EmailTypeDetail = EmailTypeSummary & {
  enabled: boolean;
  rotation: EmailRotation;
  settings_updated_at: string | null;
  required: string[];
  variables: EmailVariable[];
  templates: EmailTemplateRow[];
  /** Timing values staff may change (send hour, days before...). Empty for most types. */
  timing: EmailTiming[];
  /** Set on a rule's message type (`rule.<category>.<id>`). */
  rule_id: string | null;
};

export type EmailFinding = { field: string; message: string };
export type EmailFindings = { errors: EmailFinding[]; warnings: EmailFinding[] };

export type EmailVersionRow = {
  version: number;
  subject: string;
  layout_key: string | null;
  published_by: string | null;
  published_by_name: string | null;
  published_at: string;
};

export type EmailTemplateDetail = {
  template_id: string;
  type_key: string;
  name: string;
  locale: string;
  layout_key: string | null;
  sort: number;
  status: EmailTemplateStatus;
  builtin_key: string | null;
  draft_subject: string;
  draft_preheader: string | null;
  draft_html: string;
  draft_text: string | null;
  draft_bell_title: string | null;
  draft_bell_body: string | null;
  published_subject: string | null;
  published_preheader: string | null;
  published_html: string | null;
  published_text: string | null;
  published_layout_key: string | null;
  published_version: number;
  revision: number;
  updated_at: string;
  type: EmailTypeSummary | null;
  versions: EmailVersionRow[];
  layouts: { layout_key: string; name: string }[];
  findings: EmailFindings;
  published?: number;
};

export type EmailDraftInput = {
  revision: number;
  name?: string;
  layout_key?: string | null;
  subject?: string;
  preheader?: string | null;
  html?: string;
  text?: string | null;
};

export type EmailVersionDetail = {
  version: number;
  subject: string;
  preheader: string | null;
  html: string;
  text: string | null;
  layout_key: string | null;
  published_at: string;
};

export type EmailPreviewInput = {
  type_key: string;
  subject: string;
  html: string;
  preheader?: string | null;
  text?: string | null;
  layout_key?: string | null;
  log_id?: string | null;
};

export type EmailPreview = {
  ok: boolean;
  subject?: string;
  html?: string;
  text?: string;
  error?: string;
  findings: EmailFindings;
  context_source?: "sample" | "log";
};

export type EmailLayoutRow = {
  layout_key: string;
  name: string;
  builtin: boolean;
  published_version: number;
  revision: number;
  updated_at: string;
  has_changes: boolean;
};

export type EmailLayoutDetail = {
  layout_key: string;
  name: string;
  draft_html: string;
  published_html: string | null;
  published_version: number;
  revision: number;
  builtin: boolean;
  updated_at: string;
  versions: { version: number; html: string; published_by_name: string | null; published_at: string }[];
  findings: EmailFindings;
  published?: number;
};

export type EmailLogRow = {
  log_id: string;
  type_key: string;
  type_title: string;
  template_id: string | null;
  template_version: number | null;
  variant: string | null;
  customer_id: string | null;
  customer_name: string | null;
  recipient_type: "customer" | "expert" | "admin" | "other";
  to_email: string;
  subject: string;
  status: EmailLogStatus;
  reason: string | null;
  provider_message_id: string | null;
  trigger_kind: "event" | "rule" | "manual" | "test";
  ref: string | null;
  created_at: string;
  sent_at: string | null;
};

export type EmailLogPage = { items: EmailLogRow[]; total: number };

export type EmailLogParams = {
  customer_id?: string;
  email?: string;
  type_key?: string;
  status?: EmailLogStatus;
  since?: string;
  until?: string;
  limit?: number;
  offset?: number;
};

export type EmailLogDetail = EmailLogRow & {
  context: Record<string, unknown>;
  rendered: { html: string; text: string } | null;
  note: string | null;
  hidden_values: string[];
  can_resend: boolean;
};

export type EmailSendResult = { sent_to: string; message_id: string | null; copy?: "draft" | "published" };

export type CustomerEmailPref = {
  scope_key: string;
  allowed: boolean;
  source: "customer" | "admin" | "unsubscribe";
  reason: string | null;
  updated_by_name: string | null;
  updated_at: string;
};

export type CustomerEmailSettings = {
  customer_id: string;
  email: string;
  prefs: CustomerEmailPref[];
  scopes: { scope_key: string; label: string }[];
  recent: EmailLogRow[];
  total_sent: number;
};

export type EmailRuleStatus = "draft" | "active" | "paused" | "archived";
export type EmailRuleCategory = "learning" | "marketing";
export type EmailCapKind = "once" | "days" | "none";
export type EmailFieldKind = "text" | "number" | "bool" | "list";
export type EmailRuleField = { name: string; label: string; kind: EmailFieldKind };
export type EmailRuleCondition = { left: string; op: string; right?: unknown };

export type EmailEventsCatalogue = {
  events: {
    name: string;
    title: string;
    description: string;
    count_30d: number;
    builtin_type: string | null;
    fields: EmailRuleField[];
  }[];
  customer_fields: EmailRuleField[];
  ops: { name: string; label: string }[];
  caps: { name: EmailCapKind; label: string }[];
  categories: Record<EmailRuleCategory, string>;
};

export type EmailRuleFields = {
  name: string;
  description: string | null;
  trigger_event: string;
  conditions: EmailRuleCondition[];
  delay_minutes: number;
  send_hour: number | null;
  quiet_start: number | null;
  quiet_end: number | null;
  cap_kind: EmailCapKind;
  cap_days: number | null;
  coupons?: CouponOffer[];
  coupon_required?: boolean;
};

export type EmailRuleRow = EmailRuleFields & {
  rule_id: string;
  status: EmailRuleStatus;
  category: EmailRuleCategory;
  type_key: string;
  trigger_title: string;
  revision: number;
  activated_at: string | null;
  created_at: string;
  updated_at: string;
  sent_30d?: number;
  pending?: number;
};

export type EmailRuleJob = {
  job_id: string;
  customer_id: string;
  status: "pending" | "sent" | "skipped" | "failed";
  reason: string | null;
  due_at: string;
  log_id: string | null;
  coupon_code?: string | null;
  updated_at: string;
  email: string | null;
  full_name: string | null;
};

export type EmailRuleDetail = EmailRuleRow & { templates: EmailTemplateRow[]; jobs: EmailRuleJob[] };

export type EmailRuleDryRun = {
  days: number;
  events: number;
  matched_events: number;
  customers: number;
  would_send: number;
  capped: boolean;
  sample: { customer_id: string; name: string | null }[];
};

export const emailPaths = {
  types: "admin/emails/types",
  type: "admin/emails/types/{type_key}",
  typeSettings: "admin/emails/types/{type_key}/settings",
  typeTemplates: "admin/emails/types/{type_key}/templates",
  template: "admin/emails/templates/{template_id}",
  publish: "admin/emails/templates/{template_id}/publish",
  status: "admin/emails/templates/{template_id}/status",
  restore: "admin/emails/templates/{template_id}/restore",
  version: "admin/emails/templates/{template_id}/versions/{version}",
  test: "admin/emails/templates/{template_id}/test",
  preview: "admin/emails/preview",
  layouts: "admin/emails/layouts",
  layout: "admin/emails/layouts/{layout_key}",
  layoutPublish: "admin/emails/layouts/{layout_key}/publish",
  layoutPreview: "admin/emails/layouts/{layout_key}/preview",
  log: "admin/emails/log",
  logItem: "admin/emails/log/{log_id}",
  resend: "admin/emails/log/{log_id}/resend",
  customer: "admin/emails/customers/{customer_id}",
  customerPrefs: "admin/emails/customers/{customer_id}/prefs",
  events: "admin/emails/events",
  rules: "admin/emails/rules",
  rule: "admin/emails/rules/{rule_id}",
  ruleStatus: "admin/emails/rules/{rule_id}/status",
  ruleDryRun: "admin/emails/rules/dry-run",
} as const;

export const emailKeys = {
  all: ["emails"] as const,
  types: () => [...emailKeys.all, "types"] as const,
  type: (key: string) => [...emailKeys.all, "type", key] as const,
  template: (id: string) => [...emailKeys.all, "template", id] as const,
  version: (id: string, version: number) => [...emailKeys.all, "template", id, "version", version] as const,
  layouts: () => [...emailKeys.all, "layouts"] as const,
  layout: (key: string) => [...emailKeys.all, "layout", key] as const,
  log: (params: EmailLogParams) => [...emailKeys.all, "log", params] as const,
  logItem: (id: string) => [...emailKeys.all, "log-item", id] as const,
  customer: (id: string) => [...emailKeys.all, "customer", id] as const,
  events: () => [...emailKeys.all, "events"] as const,
  rules: () => [...emailKeys.all, "rules"] as const,
  rule: (id: string) => [...emailKeys.all, "rule", id] as const,
};

export const emailQueries = {
  types: () => queryOptions({ queryKey: emailKeys.types(), queryFn: () => apiGet<EmailTypesList>(emailPaths.types) }),
  type: (key: string) =>
    queryOptions({
      queryKey: emailKeys.type(key),
      queryFn: () => apiGet<EmailTypeDetail>(emailPaths.type, { path: { type_key: key } }),
      enabled: Boolean(key),
    }),
  template: (id: string) =>
    queryOptions({
      queryKey: emailKeys.template(id),
      queryFn: () => apiGet<EmailTemplateDetail>(emailPaths.template, { path: { template_id: id } }),
      enabled: Boolean(id),
    }),
  version: (id: string, version: number) =>
    queryOptions({
      queryKey: emailKeys.version(id, version),
      queryFn: () => apiGet<EmailVersionDetail>(emailPaths.version, { path: { template_id: id, version } }),
      enabled: Boolean(id) && version > 0,
    }),
  layouts: () =>
    queryOptions({ queryKey: emailKeys.layouts(), queryFn: () => apiGet<EmailLayoutRow[]>(emailPaths.layouts) }),
  layout: (key: string) =>
    queryOptions({
      queryKey: emailKeys.layout(key),
      queryFn: () => apiGet<EmailLayoutDetail>(emailPaths.layout, { path: { layout_key: key } }),
      enabled: Boolean(key),
    }),
  log: (params: EmailLogParams) =>
    queryOptions({
      queryKey: emailKeys.log(params),
      queryFn: () => apiGet<EmailLogPage>(emailPaths.log, { query: params }),
    }),
  logItem: (id: string) =>
    queryOptions({
      queryKey: emailKeys.logItem(id),
      queryFn: () => apiGet<EmailLogDetail>(emailPaths.logItem, { path: { log_id: id } }),
      enabled: Boolean(id),
    }),
  customer: (id: string) =>
    queryOptions({
      queryKey: emailKeys.customer(id),
      queryFn: () => apiGet<CustomerEmailSettings>(emailPaths.customer, { path: { customer_id: id } }),
      enabled: Boolean(id),
    }),
  events: () =>
    queryOptions({
      queryKey: emailKeys.events(),
      queryFn: () => apiGet<EmailEventsCatalogue>(emailPaths.events),
      staleTime: 5 * 60_000,
    }),
  rules: () =>
    queryOptions({ queryKey: emailKeys.rules(), queryFn: () => apiGet<{ items: EmailRuleRow[] }>(emailPaths.rules) }),
  rule: (id: string) =>
    queryOptions({
      queryKey: emailKeys.rule(id),
      queryFn: () => apiGet<EmailRuleDetail>(emailPaths.rule, { path: { rule_id: id } }),
      enabled: Boolean(id),
    }),
};

export function saveEmailTypeSettings(
  type_key: string,
  body: { enabled: boolean; rotation: EmailRotation; timing?: Record<string, number> },
) {
  return apiPut<EmailTypeDetail>(emailPaths.typeSettings, { path: { type_key }, body });
}

export function createEmailTemplate(type_key: string, body: { name: string; copy_from?: string | null }) {
  return apiPost<EmailTemplateDetail>(emailPaths.typeTemplates, { path: { type_key }, body });
}

export function saveEmailDraft(template_id: string, body: EmailDraftInput) {
  return apiPut<EmailTemplateDetail>(emailPaths.template, { path: { template_id }, body });
}

export function publishEmailTemplate(template_id: string, revision: number) {
  return apiPost<EmailTemplateDetail>(emailPaths.publish, { path: { template_id }, body: { revision } });
}

export function setEmailTemplateStatus(template_id: string, status: "active" | "archived") {
  return apiPost<EmailTemplateDetail>(emailPaths.status, { path: { template_id }, body: { status } });
}

export function restoreEmailVersion(template_id: string, version: number, revision: number) {
  return apiPost<EmailTemplateDetail>(emailPaths.restore, { path: { template_id }, body: { version, revision } });
}

export function sendEmailTest(template_id: string, body: { published?: boolean; log_id?: string | null }) {
  return apiPost<EmailSendResult>(emailPaths.test, { path: { template_id }, body });
}

export function previewEmail(body: EmailPreviewInput, signal?: AbortSignal) {
  return apiPost<EmailPreview>(emailPaths.preview, { body, signal });
}

export function createEmailLayout(body: { layout_key: string; name: string; copy_from?: string | null }) {
  return apiPost<EmailLayoutDetail>(emailPaths.layouts, { body });
}

export function saveEmailLayout(layout_key: string, body: { revision: number; html: string; name?: string }) {
  return apiPut<EmailLayoutDetail>(emailPaths.layout, { path: { layout_key }, body });
}

export function publishEmailLayout(layout_key: string, revision: number) {
  return apiPost<EmailLayoutDetail>(emailPaths.layoutPublish, { path: { layout_key }, body: { revision } });
}

export function previewEmailLayout(layout_key: string, body: { html: string; type_key?: string }, signal?: AbortSignal) {
  return apiPost<EmailPreview>(emailPaths.layoutPreview, { path: { layout_key }, body, signal });
}

export function resendEmail(log_id: string) {
  return apiPost<EmailSendResult>(emailPaths.resend, { path: { log_id } });
}

export function setCustomerEmailPref(
  customer_id: string,
  body: { scope_key: string; allowed: boolean | null; reason?: string | null },
) {
  return apiPut<CustomerEmailSettings>(emailPaths.customerPrefs, { path: { customer_id }, body });
}

export function createEmailRule(body: Partial<EmailRuleFields> & { category: EmailRuleCategory; name: string; trigger_event: string }) {
  return apiPost<EmailRuleDetail>(emailPaths.rules, { body });
}

export function saveEmailRule(rule_id: string, body: Partial<EmailRuleFields> & { revision: number }) {
  return apiPut<EmailRuleDetail>(emailPaths.rule, { path: { rule_id }, body });
}

export function setEmailRuleStatus(rule_id: string, status: EmailRuleStatus) {
  return apiPost<EmailRuleDetail>(emailPaths.ruleStatus, { path: { rule_id }, body: { status } });
}

export function dryRunEmailRule(body: Partial<EmailRuleFields>, signal?: AbortSignal) {
  return apiPost<EmailRuleDryRun>(emailPaths.ruleDryRun, { body, signal });
}
