import { ApiError } from "@/lib/api";
import type { BadgeDef } from "@/components/ui/kit";
import type { EmailCategory, EmailFindings, EmailLogStatus, EmailRuleStatus, EmailTemplateStatus } from "@/lib/api";

/** The studio's errors carry `{message, code, errors, warnings}` in `detail`; others a plain string. */
export function studioError(error: unknown): { message: string; code?: string; findings?: EmailFindings } | null {
  if (!error) return null;
  if (error instanceof ApiError && error.details.detail && typeof error.details.detail === "object") {
    const detail = error.details.detail as { message?: string; code?: string; errors?: EmailFindings["errors"]; warnings?: EmailFindings["warnings"] };
    return {
      message: detail.message ?? error.message,
      code: detail.code,
      findings: detail.errors ? { errors: detail.errors, warnings: detail.warnings ?? [] } : undefined,
    };
  }
  return { message: error instanceof Error ? error.message : String(error) };
}

/** A rule's field errors: `detail.errors` is a list of sentences (not template findings). */
export function ruleErrors(error: unknown): string[] {
  if (!(error instanceof ApiError) || !error.details.detail || typeof error.details.detail !== "object") return [];
  const errors = (error.details.detail as { errors?: unknown }).errors;
  return Array.isArray(errors) ? errors.filter((e): e is string => typeof e === "string") : [];
}

export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}

export const TEMPLATE_STATUS: Record<EmailTemplateStatus, BadgeDef> = {
  draft: { label: { ar: "مسودة", en: "Draft" }, tone: "neutral" },
  active: { label: { ar: "فعّالة", en: "Active" }, tone: "success" },
  archived: { label: { ar: "مؤرشفة", en: "Archived" }, tone: "neutral" },
};

export const LOG_STATUS: Record<EmailLogStatus, BadgeDef> = {
  rendered: { label: { ar: "قيد الإرسال", en: "Sending" }, tone: "info" },
  sent: { label: { ar: "أُرسلت", en: "Sent" }, tone: "success" },
  failed: { label: { ar: "فشلت", en: "Failed" }, tone: "danger" },
  suppressed: { label: { ar: "أُوقفت", en: "Suppressed" }, tone: "warning" },
  test: { label: { ar: "تجربة", en: "Test" }, tone: "neutral" },
};

export const RULE_STATUS: Record<EmailRuleStatus, BadgeDef> = {
  draft: { label: { ar: "مسودة", en: "Draft" }, tone: "neutral" },
  active: { label: { ar: "تعمل", en: "Active" }, tone: "success" },
  paused: { label: { ar: "موقوفة مؤقتًا", en: "Paused" }, tone: "warning" },
  archived: { label: { ar: "مؤرشفة", en: "Archived" }, tone: "neutral" },
};

export const JOB_STATUS: Record<"pending" | "sent" | "skipped" | "failed", BadgeDef> = {
  pending: { label: { ar: "بانتظار موعدها", en: "Waiting" }, tone: "info" },
  sent: { label: { ar: "أُرسلت", en: "Sent" }, tone: "success" },
  skipped: { label: { ar: "تخطّيناها", en: "Skipped" }, tone: "neutral" },
  failed: { label: { ar: "فشلت", en: "Failed" }, tone: "danger" },
};

export const CATEGORY_TONE: Record<EmailCategory, BadgeDef["tone"]> = {
  security: "danger",
  transactional: "info",
  learning: "success",
  marketing: "warning",
};

export const TRIGGER_LABEL: Record<string, { ar: string; en: string }> = {
  event: { ar: "حدث", en: "Event" },
  rule: { ar: "قاعدة", en: "Rule" },
  manual: { ar: "إعادة إرسال", en: "Re-send" },
  test: { ar: "تجربة", en: "Test" },
};

/** A sample value as a short one-line label for the variables panel. */
export function sampleLabel(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}
