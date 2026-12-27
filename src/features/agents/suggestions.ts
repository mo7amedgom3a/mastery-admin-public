/**
 * Follow-up suggestions under a reply (PLAN-AI-CHAT-FEATURES.md, feature 3), three layers merged:
 *  1. what the agent offered with its answer (`suggestions`, already checked by the server);
 *  2. rules on what the reply did (the records it created or changed, a proposal waiting for review);
 *  3. the page's own starters, then the agent's examples.
 * A rule about a record carries it as a mention, so the next turn points at the same record.
 * Approving is never suggested: proposals are approved on their card only.
 */
import type { AdminSearchKind } from "@/lib/api";
import type { AgentResource } from "@/lib/api/agents/agents";
import type { AgentItem } from "./store";
import { mentionHref, type CopilotMention } from "./mentions";

export type CopilotSuggestion = { text: string; mention?: CopilotMention };

type T = (ar: string, en: string) => string;

/** At most this many chips under a reply. */
export const MAX_SUGGESTIONS = 3;

/** Resource kinds the `@` search knows by `b2c:<kind>:<id>`. */
const MENTIONABLE: Partial<Record<string, AdminSearchKind>> = {
  blog_post: "blog_post",
  announcement_bar: "announcement_bar",
  voucher: "voucher",
  lab: "lab",
};

function mentionFor(resource: AgentResource): CopilotMention | undefined {
  const kind = MENTIONABLE[resource.kind];
  if (!kind || !resource.title) return undefined;
  const ref = `b2c:${kind}:${resource.id}`;
  return { kind, ref, title: resource.title, href: mentionHref(kind, ref) };
}

function forResource(resource: AgentResource, t: T): CopilotSuggestion[] {
  const mention = mentionFor(resource);
  const on = (ar: string, en: string): CopilotSuggestion => ({ text: t(ar, en), mention });
  switch (resource.kind) {
    case "blog_post":
      if (resource.action === "deleted") return [];
      return [
        ...(resource.action === "published" ? [] : [on("انشر المقال", "Publish the post")]),
        on("أضف صورة غلاف للمقال", "Add a cover image to the post"),
        on("اكتب نسخة إنجليزية من المقال", "Write an English version of the post"),
      ];
    case "course_page":
    case "product":
      return [
        { text: t("اعرض معاينة صفحة الدورة", "Show the course page preview") },
        { text: t("راجع باقي أقسام الصفحة", "Review the other page sections") },
      ];
    case "coupon":
      if (resource.action !== "created") return [];
      return [
        { text: t("حدّد تاريخ انتهاء للكوبون", "Set an expiry date for the coupon") },
        { text: t("أضف الكوبون إلى شريط الإعلانات", "Add the coupon to the announcement bar") },
      ];
    case "announcement_bar":
      return [on("اعرض معاينة الشريط", "Preview the bar")];
    case "lab":
      return [on("تحقق من المعمل قبل النشر", "Check the lab before publishing")];
    default:
      return [];
  }
}

/** Layer 2: what the reply did suggests the next step. */
export function replyRules(item: AgentItem, t: T): CopilotSuggestion[] {
  const out: CopilotSuggestion[] = [];
  if (item.proposals.some((proposal) => proposal.status === "proposed" || proposal.status === "awaiting_second")) {
    out.push({ text: t("اشرح مخاطر هذا المقترح", "Explain the risks of this proposal") });
    out.push({ text: t("عدّل قيمة المقترح", "Change the proposal amount") });
  }
  const seen = new Set<string>();
  for (const step of item.steps) {
    for (const resource of step.resources ?? []) {
      const key = `${resource.kind}:${resource.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(...forResource(resource, t));
    }
  }
  return out;
}

/** Layer 3: starters that fit the page the admin is on (before the agent's own examples). */
export function pageStarters(pathname: string, t: T): string[] {
  const rules: [RegExp, [string, string][]][] = [
    [/^\/marketing\/blog\/(?!subscribers)[^/]+/, [["لخّص هذا المقال", "Summarize this post"], ["اقترح عنوانًا أقوى", "Suggest a stronger title"]]],
    [/^\/marketing\/blog\/?$/, [["لخّص المسودات الثلاث الأخيرة", "Summarize the last three drafts"]]],
    [/^\/(customers\/tickets|admin\/support\/b2c)\/[^/]+/, [["اقترح ردًا على هذه التذكرة", "Suggest a reply to this ticket"]]],
    [/^\/sales\/orders\/[^/]+/, [["لخّص حالة هذا الطلب", "Summarize this order"]]],
    [/^\/customers\/(?!tickets|accounts|entitlements|segments|lms-email)[^/]+/, [["لخّص نشاط هذا الطالب", "Summarize this student's activity"]]],
    [/^\/learning\/catalog\/[^/]+/, [["راجع صفحة هذه الدورة", "Review this course page"]]],
    [/^\/emails\/rules/, [["كم عميلًا كانت القاعدة ستصلهم آخر 30 يومًا؟", "How many customers would the rule have reached in 30 days?"]]],
    [/^\/emails\/log/, [["ما الرسائل التي فشل إرسالها هذا الأسبوع؟", "Which e-mails failed this week?"]]],
    [/^\/emails\/?$/, [["ما الرسائل التلقائية المتوقفة؟", "Which automatic e-mails are off?"]]],
    [/^\/sales\/gifts/, [["ما الهدايا التي لم تُقبل بعد؟", "Which gifts were not accepted yet?"]]],
    [/^\/learning\/expert-changes/, [["لخّص التعديلات التي تنتظر المراجعة", "Summarize the changes waiting for review"]]],
    [/^\/learning\/live-diplomas/, [["ما الدفعات المفتوح باب التسجيل فيها الآن؟", "Which cohorts are open for registration now?"]]],
    [/^\/subscriptions\/study-usage/, [["ما الدورات التي فيها أسئلة بلا إجابة؟", "Which courses have unanswered questions?"]]],
    [/^\/settings\/webhooks/, [["هل فشل أي إشعار وارد اليوم؟", "Did any incoming webhook fail today?"]]],
    [/^\/settings\/search-index/, [["ما المنتجات غير المفهرسة؟", "Which products are not indexed?"]]],
    [/^\/sales\/coupons\/?$/, [["ما الكوبونات التي تنتهي هذا الأسبوع؟", "Which coupons expire this week?"]]],
  ];
  for (const [pattern, items] of rules) {
    if (pattern.test(pathname)) return items.map(([ar, en]) => t(ar, en));
  }
  return [];
}

const norm = (text: string) => text.trim().replace(/[؟?.!،,]+$/u, "").toLowerCase();

/** The chips under a reply: the agent's own first, then the rules, then the starters; new ones only. */
export function mergeSuggestions(
  layers: (CopilotSuggestion | string)[][],
  asked: Iterable<string>,
  limit = MAX_SUGGESTIONS,
): CopilotSuggestion[] {
  const seen = new Set([...asked].map(norm));
  const out: CopilotSuggestion[] = [];
  for (const layer of layers) {
    for (const entry of layer) {
      const item = typeof entry === "string" ? { text: entry } : entry;
      const key = norm(item.text);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= limit) return out;
    }
  }
  return out;
}
