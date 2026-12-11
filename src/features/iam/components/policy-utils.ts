import type { BadgeDef } from "@/components/ui/kit";
import type { PolicyStatement } from "@/lib/api";

/** Shared helpers for the access-policy screens (no components here, for fast refresh). */

export function emptyStatement(resourcePolicy = false): PolicyStatement {
  return {
    effect: "deny",
    actions: [],
    resources: ["*"],
    conditions: {},
    ...(resourcePolicy ? { principals: [] } : {}),
  };
}

/** Strip server-only fields before sending statements back. */
export function cleanStatements(statements: PolicyStatement[]): PolicyStatement[] {
  return statements.map(({ sid, effect, actions, resources, conditions, principals }) => ({
    ...(sid ? { sid } : {}),
    effect,
    actions,
    resources: resources?.length ? resources : ["*"],
    conditions: conditions ?? {},
    ...(principals ? { principals } : {}),
  }));
}

/** One-line summary of a statement for lists. */
export function statementSummary(statement: PolicyStatement): string {
  const conditions = Object.entries(statement.conditions ?? {})
    .map(([op, keys]) => `${op}(${Object.entries(keys).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(", ")})`)
    .join(" ∧ ");
  const resources = (statement.resources ?? ["*"]).join(", ");
  return `${statement.effect.toUpperCase()} ${statement.actions.join(", ")} on ${resources}${conditions ? ` if ${conditions}` : ""}`;
}

const SEVERITY: Record<string, BadgeDef> = {
  high: { label: { ar: "عالية", en: "High" }, tone: "danger" },
  medium: { label: { ar: "متوسطة", en: "Medium" }, tone: "warning" },
  low: { label: { ar: "منخفضة", en: "Low" }, tone: "info" },
  info: { label: { ar: "معلومة", en: "Info" }, tone: "neutral" },
};

export function severityBadge(severity: string): BadgeDef {
  return SEVERITY[severity] ?? { label: { ar: severity, en: severity }, tone: "neutral" };
}


const REASONS: Record<string, { ar: string; en: string }> = {
  explicit_deny: { ar: "مرفوض ببند منع", en: "Denied by a deny statement" },
  implicit_deny: { ar: "مرفوض: لا شيء يسمح", en: "Denied: nothing allows it" },
  outside_boundary: { ar: "مرفوض: خارج حدود الصلاحيات", en: "Denied: outside the permission boundary" },
  allowed_by_scope: { ar: "مسموح بصلاحية", en: "Allowed by a scope" },
  allowed_by_statement: { ar: "مسموح ببند سماح", en: "Allowed by an allow statement" },
  allowed_by_resource_policy: { ar: "مسموح بسياسة السجل", en: "Allowed by the record's policy" },
  break_glass: { ar: "مسموح (طوارئ مشرف عام)", en: "Allowed (super-admin break-glass)" },
};

export function reasonLabel(reason: string): { ar: string; en: string } {
  return REASONS[reason] ?? { ar: reason, en: reason };
}

