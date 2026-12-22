import type { BadgeDef } from "@/components/ui/kit";
import type { LabBuildEvent, LabBuildStatus } from "@/lib/api";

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
