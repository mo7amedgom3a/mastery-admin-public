import type { BadgeDef } from "@/components/ui/kit";
import { ApiError, type FlowAction, type FlowColor, type FlowEvent, type FlowStep, type Workflow, type WorkflowRun } from "@/lib/api";
import { SKIP_REASON } from "@/features/emails/campaigns";
import { reasonText, waError } from "@/features/whatsapp/lib";
import { waitLabel } from "@/features/sales/abandoned/labels";

type T = (ar: string, en: string) => string;

/** Tags and stages carry one name, written by the team. */
export const named = (row: { name: string; color: FlowColor }): BadgeDef => ({ label: { ar: row.name, en: row.name }, tone: row.color });

export const COLOR_LABEL: Record<FlowColor, { ar: string; en: string }> = {
  neutral: { ar: "رمادي", en: "Grey" },
  info: { ar: "أزرق", en: "Blue" },
  success: { ar: "أخضر", en: "Green" },
  warning: { ar: "برتقالي", en: "Orange" },
  danger: { ar: "أحمر", en: "Red" },
};

export const WORKFLOW_STATUS: Record<Workflow["status"], BadgeDef> = {
  draft: { label: { ar: "لم تُشغّل بعد", en: "Not turned on yet" }, tone: "neutral" },
  active: { label: { ar: "تعمل", en: "On" }, tone: "success" },
  paused: { label: { ar: "متوقفة", en: "Off" }, tone: "warning" },
  archived: { label: { ar: "محذوفة", en: "Removed" }, tone: "neutral" },
};

export const RUN_STATUS: Record<WorkflowRun["status"], BadgeDef> = {
  running: { label: { ar: "في الطريق", en: "On the way" }, tone: "info" },
  done: { label: { ar: "أكمل الخطوات", en: "Finished" }, tone: "success" },
  stopped: { label: { ar: "خرج", en: "Left" }, tone: "neutral" },
  failed: { label: { ar: "تعطّلت", en: "Failed" }, tone: "danger" },
};

export const ACTION_LABEL: Record<FlowAction, { ar: string; en: string }> = {
  email: { ar: "أرسل بريدًا", en: "Send an e-mail" },
  whatsapp: { ar: "أرسل واتساب", en: "Send a WhatsApp" },
  add_tag: { ar: "أضف وسمًا", en: "Add a tag" },
  remove_tag: { ar: "أزل وسمًا", en: "Remove a tag" },
  move_stage: { ar: "انقل إلى مرحلة", en: "Move to a stage" },
};

const REASON: Record<string, { ar: string; en: string }> = {
  purchased: { ar: "اشترى", en: "Bought" },
  no_longer: { ar: "لم تعد حالته كذلك", en: "No longer the case" },
  staff: { ar: "يدويًا", en: "By hand" },
  workflow: { ar: "من أتمتة", en: "By an automation" },
  tag_deleted: { ar: "حُذف الوسم", en: "The tag was deleted" },
  arrived: { ar: "بدأ طلبًا أو سلة", en: "Started an order or a cart" },
  turned_off: { ar: "أُوقفت الأتمتة", en: "The automation was turned off" },
  tag_removed: { ar: "زال الوسم", en: "The tag came off" },
  stage_changed: { ar: "انتقل إلى مرحلة أخرى", en: "Moved to another stage" },
  not_configured: { ar: "واتساب غير مربوط", en: "WhatsApp isn't connected" },
  customer_closed: { ar: "حساب العميل مغلق", en: "The account is closed" },
  stage_gone: { ar: "حُذفت المرحلة", en: "The stage was deleted" },
  tag_gone: { ar: "حُذف الوسم", en: "The tag was deleted" },
};

/** Why something happened or didn't: our own words first, then those of the e-mail and WhatsApp pages. */
export function flowReason(reason: string | null, t: T): string | null {
  if (!reason) return null;
  const known = REASON[reason] ?? SKIP_REASON[reason];
  return known ? t(known.ar, known.en) : reasonText(reason, t);
}

export function waitWords(hours: number, first: boolean, t: T): string {
  if (!hours) return t("فورًا", "At once");
  const wait = hours === 1 ? { ar: "ساعة", en: "1 hour" } : waitLabel(hours);
  return first ? t(`بعد ${wait.ar}`, `After ${wait.en}`) : t(`بعد ${wait.ar} من الخطوة السابقة`, `${wait.en} after the step before`);
}

/** One step in a few words. `name` finds a tag or stage. */
export function stepWords(step: FlowStep, name: (id: string | undefined) => string, t: T): string {
  const action = t(ACTION_LABEL[step.action].ar, ACTION_LABEL[step.action].en);
  const what =
    step.action === "email" ? step.message?.subject
    : step.action === "whatsapp" ? step.template_name
    : step.action === "move_stage" ? name(step.stage_id)
    : name(step.tag_id);
  return what ? `${action}: ${what}` : action;
}

export function eventWords(event: FlowEvent, t: T): string {
  const name = event.name ?? "";
  const action = ACTION_LABEL[event.detail as FlowAction];
  switch (event.kind) {
    case "tag_added":
      return t(`وسم «${name}»`, `Tagged “${name}”`);
    case "tag_removed":
      return t(`زال وسم «${name}»`, `Tag “${name}” came off`);
    case "moved":
      return event.name ? t(`انتقل إلى «${name}»`, `Moved to “${name}”`) : t("خرج من المسار", "Taken off the pipeline");
    case "step_skipped":
      return t(`لم تُنفّذ خطوة «${action?.ar ?? ""}» من «${name}»`, `“${name}” skipped: ${action?.en ?? ""}`);
    default:
      return t(`«${name}»: ${action?.ar ?? ""}`, `“${name}”: ${action?.en ?? ""}`);
  }
}

/** The list of what to fix, when the server sends one. */
export function flowErrors(error: unknown): string[] {
  if (error instanceof ApiError && error.details.detail && typeof error.details.detail === "object" && "errors" in error.details.detail) {
    return (error.details.detail as { errors: string[] }).errors;
  }
  return error ? [waError(error)] : [];
}
