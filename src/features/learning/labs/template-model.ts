import type { BadgeDef } from "@/components/ui/kit";
import type { UiTemplateDefinition, UiTemplateSummary } from "@/lib/api";

/** UI templates: custom lab UI written once, approved once, used in many labs. */

export const TEMPLATE_STATUS: Record<string, BadgeDef> = {
  draft: { label: { ar: "مسودة", en: "Draft" }, tone: "neutral" },
  published: { label: { ar: "معتمد", en: "Approved" }, tone: "success" },
  archived: { label: { ar: "مؤرشف", en: "Archived" }, tone: "warning" },
};

export const TEMPLATE_CATEGORIES: [string, { ar: string; en: string }][] = [
  ["chat", { ar: "محادثة", en: "Chat" }],
  ["data", { ar: "بيانات وجداول", en: "Data" }],
  ["document", { ar: "مستند", en: "Document" }],
  ["game", { ar: "لعبة ومحاكاة", en: "Game & simulation" }],
  ["dashboard", { ar: "لوحة مؤشرات", en: "Dashboard" }],
  ["form", { ar: "نموذج", en: "Form" }],
  ["result", { ar: "شاشة النتيجة", en: "Result screen" }],
  ["custom", { ar: "أخرى", en: "Other" }],
];

export const TEMPLATE_SCOPES: [string, { ar: string; en: string }][] = [
  ["block", { ar: "جزء من صفحة", en: "Part of a page" }],
  ["page", { ar: "صفحة كاملة", en: "A whole page" }],
  ["result", { ar: "شاشة النتيجة", en: "Result screen" }],
];

export function categoryLabel(category: string): { ar: string; en: string } {
  return TEMPLATE_CATEGORIES.find(([key]) => key === category)?.[1] ?? { ar: category, en: category };
}

export function templateName(template: Pick<UiTemplateSummary, "name" | "key">, ar = true): string {
  return (ar ? template.name?.ar : template.name?.en || template.name?.ar) || template.key;
}

/** A draft with every section present, so the editor never deals with `undefined`. */
export function normalizeTemplate(raw: unknown): UiTemplateDefinition {
  const value = (raw ?? {}) as Partial<UiTemplateDefinition>;
  return {
    schema_version: 1,
    scope: value.scope ?? "block",
    files: { ...(value.files ?? {}) },
    libs: [...(value.libs ?? [])],
    settings_schema: value.settings_schema ?? { type: "object", properties: {} },
    defaults: { ...(value.defaults ?? {}) },
    events: [...(value.events ?? [])],
    variables: [...(value.variables ?? [])],
    expose: [...(value.expose ?? ["*"])],
    height: value.height ?? 480,
    fallback: value.fallback ?? null,
    usage: value.usage ?? null,
  };
}

/** The stamp a `surface` block carries when it came from a template. */
export type TemplateStamp = { key: string; version: number; code_sha?: string; settings_schema?: Record<string, unknown> };

export function templateStamp(props: Record<string, unknown> | undefined): TemplateStamp | null {
  const stamp = props?.template as Partial<TemplateStamp> | null | undefined;
  if (!stamp || typeof stamp !== "object" || typeof stamp.key !== "string" || !stamp.key) return null;
  return { key: stamp.key, version: Number(stamp.version) || 0, code_sha: stamp.code_sha, settings_schema: stamp.settings_schema };
}

/** Same code as the approved entry? Files and libraries only: settings are data and never count. */
export function sameCode(a: Record<string, unknown> | undefined, b: Record<string, unknown> | undefined): boolean {
  const canon = (props: Record<string, unknown> | undefined) => {
    const files = (props?.files ?? {}) as Record<string, unknown>;
    const libs = Array.isArray(props?.libs) ? (props.libs as unknown[]).map(String).sort() : [];
    return JSON.stringify([Object.keys(files).sort().map((name) => [name, String(files[name])]), libs]);
  };
  return canon(a) === canon(b);
}
