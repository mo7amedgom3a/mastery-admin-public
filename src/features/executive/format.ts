import { formatAmount, formatNumber, formatPercent } from "@/lib/format";
import type { KpiValue } from "@/lib/api/agents/executive";

/** One KPI value in its unit (money in the engine's currency). */
export function formatKpi(value: number | null | undefined, unit: KpiValue["unit"], currency: string, isAr: boolean): string {
  if (value == null) return "—";
  switch (unit) {
    case "money":
      return formatAmount(value, currency);
    case "percent":
      return formatPercent(value);
    case "hours":
      return `${new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(value)} ${isAr ? "ساعة" : "h"}`;
    case "score":
      return new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(value);
    default:
      return formatNumber(value);
  }
}

export const MESSAGE_TYPES: Record<string, [string, string]> = {
  OBJECTIVE_ASSIGNED: ["تكليف بهدف", "Objective assigned"],
  TASK_DELEGATED: ["تفويض مهمة", "Task delegated"],
  STATUS_UPDATED: ["تحديث حالة", "Status update"],
  DELIVERABLE_READY: ["مخرَج جاهز", "Deliverable ready"],
  BLOCKED: ["عائق", "Blocked"],
  KPI_ALERT: ["تنبيه مؤشر", "KPI alert"],
  APPROVAL_REQUESTED: ["طلب اعتماد", "Approval requested"],
  STRATEGY_CHANGED: ["تغيير الاستراتيجية", "Strategy changed"],
  REVIEW_REQUESTED: ["طلب مراجعة", "Review requested"],
  REQUEST: ["طلب", "Request"],
};

export const STRATEGY_STATUS: Record<string, { label: { ar: string; en: string }; tone: "success" | "warning" | "danger" | "info" | "neutral" }> = {
  draft: { label: { ar: "مسودة بانتظار الاعتماد", en: "Draft, awaiting approval" }, tone: "warning" },
  approved: { label: { ar: "معتمدة", en: "Approved" }, tone: "success" },
  active: { label: { ar: "قيد التنفيذ", en: "In execution" }, tone: "info" },
  rejected: { label: { ar: "مرفوضة", en: "Rejected" }, tone: "danger" },
  superseded: { label: { ar: "مستبدلة", en: "Superseded" }, tone: "neutral" },
  closed: { label: { ar: "مغلقة", en: "Closed" }, tone: "neutral" },
};

export const ALERT_RULES: Record<string, [string, string]> = {
  ratio_above: ["تجاوز النسبة المسموح بها", "Ratio above its limit"],
  drop_pct: ["هبوط حاد عن الفترة السابقة", "Sharp drop from the previous period"],
  above: ["أعلى من الحد", "Above the limit"],
  below: ["أقل من الحد", "Below the floor"],
};
