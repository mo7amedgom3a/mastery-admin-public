import type { BadgeDef } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import type { WaRemoteTemplate, WaStatus, WaValues } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

/** The API sends UTC times without a zone; without the "Z" a browser reads them as local time. */
export const waTime = (value: string | null | undefined) =>
  formatDateTime(value && !/(Z|[+-]\d\d:?\d\d)$/.test(value) ? `${value}Z` : value);

export const WA_STATUS: Record<WaStatus, BadgeDef> = {
  pending: { label: { ar: "بانتظار الإرسال", en: "Waiting" }, tone: "info" },
  sending: { label: { ar: "قيد الإرسال", en: "Sending" }, tone: "info" },
  sent: { label: { ar: "أُرسلت", en: "Sent" }, tone: "success" },
  delivered: { label: { ar: "وصلت", en: "Delivered" }, tone: "success" },
  read: { label: { ar: "قُرئت", en: "Read" }, tone: "success" },
  failed: { label: { ar: "فشلت", en: "Failed" }, tone: "danger" },
  skipped: { label: { ar: "لم تُرسل", en: "Not sent" }, tone: "neutral" },
};

/** Where a template stands: our own steps first, then Meta's answer read back from respond.io. */
export const WA_STAGE: Record<string, BadgeDef> = {
  draft: { label: { ar: "مسودة", en: "Draft" }, tone: "neutral" },
  ready: { label: { ar: "جاهز للإرسال إلى ميتا", en: "Ready to submit" }, tone: "info" },
  submitted: { label: { ar: "أُرسل، بانتظار ظهوره", en: "Submitted" }, tone: "info" },
  pending: { label: { ar: "قيد مراجعة ميتا", en: "In review at Meta" }, tone: "warning" },
  approved: { label: { ar: "معتمد", en: "Approved" }, tone: "success" },
  rejected: { label: { ar: "مرفوض", en: "Rejected" }, tone: "danger" },
  paused: { label: { ar: "موقوف من ميتا", en: "Paused by Meta" }, tone: "danger" },
  disabled: { label: { ar: "معطّل من ميتا", en: "Disabled by Meta" }, tone: "danger" },
};

export function stageDef(stage: string): BadgeDef {
  return WA_STAGE[stage] ?? { label: { ar: stage, en: stage }, tone: "neutral" };
}

export function categoryDef(category: string): BadgeDef {
  if (category === "UTILITY") return { label: { ar: "خدمي", en: "Utility" }, tone: "info" };
  if (category === "MARKETING") return { label: { ar: "تسويقي", en: "Marketing" }, tone: "warning" };
  return { label: { ar: category === "AUTHENTICATION" ? "رمز تحقق" : category, en: category }, tone: "neutral" };
}

const REASONS: Record<string, [string, string]> = {
  no_number: ["لا يوجد رقم واتساب", "No WhatsApp number"],
  no_opt_in: ["لم يوافق على العروض", "Didn't agree to offers"],
  service_off: ["أوقف العميل رسائل واتساب", "The customer turned WhatsApp off"],
  not_production: ["بيئة تجريبية: الرقم غير مسموح", "Test environment: number not allowed"],
  too_late: ["مرّ يوم على موعدها", "More than a day late"],
  template_unavailable: ["القالب غير معتمد أو حُذف", "Template not approved or gone"],
  missing_value: ["قيمة ناقصة في الرسالة", "A value is missing"],
  new_contact: ["ننشئ جهة الاتصال أولًا", "Creating the contact first"],
  rate_limited: ["ضغط على respond.io، نعيد المحاولة", "respond.io is busy, trying again"],
  unconfirmed: ["لم يؤكد respond.io الإرسال", "respond.io didn't confirm it"],
  already_sent: ["وصلته اليوم", "Already got it today"],
  not_in_filter: ["لا يطابق فلتر هذه الرسالة", "Doesn't match this message's filter"],
  no_longer_matches: ["لم يعد يطابق الفلتر", "No longer matches the filter"],
  stopped: ["أُوقفت قبل إرسالها", "Stopped before it was sent"],
};

/** A log reason in words; what respond.io or Meta answered stays as it came. */
export function reasonText(reason: string | null, t: (ar: string, en: string) => string): string {
  if (!reason) return "—";
  const [code, ...rest] = reason.split(":");
  const known = REASONS[code.trim()];
  return known ? `${t(...known)}${rest.length ? ` (${rest.join(":").trim()})` : ""}` : reason;
}

export const SOURCE_LABEL: Record<string, { ar: string; en: string }> = {
  event: { ar: "تلقائية", en: "Automatic" },
  test: { ar: "تجربة", en: "Test" },
  cohort: { ar: "رسالة لدفعة", en: "To a cohort" },
  manual: { ar: "إعادة إرسال", en: "Re-send" },
  broadcast: { ar: "رسالة لمجموعة", en: "To a group" },
};

/** The backend answers `{message, code, …}` in `detail`. */
export function waError(error: unknown): string {
  if (error instanceof ApiError && error.details.detail && typeof error.details.detail === "object" && "message" in error.details.detail) {
    return String((error.details.detail as { message: unknown }).message);
  }
  return error instanceof Error ? error.message : String(error);
}

export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}

export const templateId = (template: { name: string; language: string }) => `${template.name}|${template.language}`;

export function fillBody(body: string, values: Record<string, string>): string {
  return body.replace(/\{\{\s*([^{}\s]+)\s*\}\}/g, (whole, key: string) => values[key] || whole);
}

export function samplesOf(template: WaRemoteTemplate): Record<string, string> {
  return Object.fromEntries(template.variables.map((key, index) => [key, template.samples[index] ?? ""]));
}

/** Variables with neither a value of the e-mail nor fixed words. */
export function unfilled(template: WaRemoteTemplate, values: WaValues): string[] {
  return template.variables.filter((key) => !values[key]?.field && !values[key]?.text?.trim());
}
