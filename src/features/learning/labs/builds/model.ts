import type { BadgeDef } from "@/components/ui/kit";
import type { LabBuild, LabBuildEvent, LabBuildStatus } from "@/lib/api";

/** Background lab builds: status badges, the phases in order and how a timeline step reads. */

export const BUILD_STATUS: Record<LabBuildStatus, BadgeDef> = {
  queued: { label: { ar: "في الانتظار", en: "Queued" }, tone: "neutral" },
  running: { label: { ar: "يعمل الآن", en: "Working" }, tone: "info" },
  needs_input: { label: { ar: "ينتظر إجابتك", en: "Needs your answer" }, tone: "warning" },
  waiting_review: { label: { ar: "ينتظر مراجعة المحرّك", en: "Waiting for engine review" }, tone: "warning" },
  succeeded: { label: { ar: "اكتمل: بانتظار المراجعة", en: "Done: sent for review" }, tone: "success" },
  failed: { label: { ar: "توقّف", en: "Stopped" }, tone: "danger" },
  cancelled: { label: { ar: "أُلغي", en: "Cancelled" }, tone: "neutral" },
};

export const BUILD_STATUSES: LabBuildStatus[] = ["queued", "running", "needs_input", "waiting_review", "succeeded", "failed", "cancelled"];

export const PHASES = [
  { key: "design", ar: "التصميم", en: "Design" },
  { key: "engine", ar: "المحرّك", en: "Engine" },
  { key: "personas", ar: "الشخصيات", en: "People" },
  { key: "build", ar: "البناء", en: "Building" },
  { key: "verify", ar: "الفحص", en: "Checking" },
  { key: "review", ar: "المراجعة", en: "Review" },
  { key: "done", ar: "اكتمل", en: "Done" },
] as const;

export function phaseLabel(phase: string | null | undefined): { ar: string; en: string } {
  return PHASES.find((item) => item.key === phase) ?? { ar: phase ?? "", en: phase ?? "" };
}

export function phaseIndex(phase: string | null | undefined): number {
  return Math.max(0, PHASES.findIndex((item) => item.key === phase));
}

/** A tool name as people read it: `dialogue.build_stage` → "dialogue · build stage". */
export function toolLabel(tool: string): string {
  const name = tool.includes(".") ? tool : tool.replace("_", ".");
  const [group, action = ""] = name.split(".", 2);
  return action ? `${group} · ${action.replaceAll("_", " ")}` : group;
}

export function eventTone(event: LabBuildEvent): string {
  if (event.kind === "error" || (event.kind === "step" && event.data.ok === false)) return "var(--danger)";
  if (event.kind === "check") return event.data.ok ? "var(--success)" : "var(--warning, #b7791f)";
  if (event.kind === "question") return "var(--warning, #b7791f)";
  return "inherit";
}

type T = (ar: string, en?: string) => string;
export type QuestionKind = NonNullable<LabBuild["question_kind"]>;

/** Builds asked before the API named the kind of question carry one of these stock sentences. */
const OLD_QUESTIONS: [RegExp, QuestionKind][] = [
  [/^The lab still has \d+ check errors/, "check_errors"],
  [/^I could not create the lab draft yet/, "no_lab"],
  [/^The lab passes the check but its change request/, "no_change_request"],
];

export function questionKind(build: Pick<LabBuild, "question" | "question_kind">): QuestionKind {
  if (build.question_kind) return build.question_kind;
  return OLD_QUESTIONS.find(([pattern]) => pattern.test(build.question ?? ""))?.[1] ?? "agent";
}

/** "2 errors" the way a person writes it: Arabic has its own forms for one, two, 3–10 and more. */
export function errorCount(count: number, t: T): string {
  const ar = count === 1 ? "خطأ واحد" : count === 2 ? "خطآن" : count % 100 >= 3 && count % 100 <= 10 ? `${count} أخطاء` : `${count} خطأً`;
  return t(ar, count === 1 ? "1 error" : `${count} errors`);
}

/** The open question in the reader's language. The agent's own questions stay as it wrote them. */
export function questionText(build: Pick<LabBuild, "question" | "question_kind" | "last_check">, t: T): string {
  const kind = questionKind(build);
  if (kind === "no_lab") return t("لم يستطع الوكيل إنشاء مسودة المختبر بعد.", "The agent could not create the lab draft yet.");
  if (kind === "no_change_request") return t("اجتاز المختبر الفحص، لكن تعذّر فتح طلب المراجعة.", "The lab passes the check, but its review request could not be opened.");
  if (kind === "check_errors") {
    const count = build.last_check?.errors?.length ?? 0;
    return count
      ? t(`بقي في المختبر ${errorCount(count, t)} دون إصلاح بعد الفحص.`, `The lab still has ${errorCount(count, t)} after the check that the agent could not fix.`)
      : t("بقيت في المختبر أخطاء دون إصلاح بعد الفحص.", "The lab still has errors after the check that the agent could not fix.");
  }
  return build.question ?? "";
}

const PLACES: Record<string, [string, string]> = {
  pages: ["الصفحة", "Page"],
  blocks: ["العنصر", "Block"],
  children: ["العنصر الداخلي", "Inner block"],
  options: ["الخيار", "Option"],
  choices: ["الخيار", "Choice"],
  items: ["البند", "Item"],
  fields: ["الحقل", "Field"],
  events: ["الحدث", "Event"],
  variables: ["المتغير", "Variable"],
  metrics: ["المقياس", "Metric"],
  dimensions: ["البُعد", "Dimension"],
  personas: ["الشخصية", "Persona"],
  runs: ["تجربة اللعب", "Playthrough"],
  next: ["شرط الانتقال", "Next rule"],
  effects: ["الأثر", "Effect"],
  nodes: ["المرحلة", "Stage"],
};
const NAMED: Record<string, [string, string]> = { rubric: ["قواعد التقييم", "Scoring rules"], score: ["الدرجة", "Score"], scoring: ["التقييم", "Scoring"] };
const SKIPPED = new Set(["content", "props", "document", "definition"]);

/**
 * Where a check issue is, in words: `/scenarios/main/content/pages/1/blocks/0/props/options/0/score`
 * → "السيناريو main · الصفحة 2 · العنصر 1 · الخيار 1 · الدرجة". Parts it does not know stay as written.
 */
export function issuePlace(path: string | undefined, t: T): string {
  const parts = (path ?? "").split("/").filter(Boolean);
  const out: string[] = [];
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const next = parts[index + 1];
    if (SKIPPED.has(part)) continue;
    if (part === "scenarios" && next !== undefined) {
      out.push(`${t("السيناريو", "Scenario")} ${next}`);
      index += 1;
    } else if (PLACES[part] && next !== undefined && /^\d+$/.test(next)) {
      out.push(`${t(...PLACES[part])} ${Number(next) + 1}`);
      index += 1;
    } else if (NAMED[part]) out.push(t(...NAMED[part]));
    else out.push(part);
  }
  return out.join(" · ") || t("المختبر", "The lab");
}

/** The check's messages are written in English for the agent; the common ones are worded for people here. */
export function issueMessage(message: string | undefined, t: T): { text: string; translated: boolean } {
  const raw = (message ?? "").trim();
  const dimension = /unknown dimension "([^"]+)"\.?(?: The lab's dimensions: (.+?)\.)?$/i.exec(raw);
  if (dimension) {
    const known = dimension[2] && dimension[2] !== "none yet" ? dimension[2] : "";
    return {
      translated: true,
      text: t(
        `يمنح درجات لبُعد تقييم غير موجود في المختبر: «${dimension[1]}».${known ? ` الأبعاد الموجودة: ${known}.` : ""}`,
        `Gives points to a scoring dimension the lab does not have: "${dimension[1]}".${known ? ` The lab's dimensions: ${known}.` : ""}`,
      ),
    };
  }
  return { text: raw, translated: false };
}
