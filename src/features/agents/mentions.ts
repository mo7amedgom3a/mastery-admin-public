/**
 * `@` mentions in the copilot (PLAN-AI-CHAT-FEATURES.md, feature 1). The record kinds the `@` menu offers
 * depend on the agent: each specialist lists its own (`mention_kinds`, most useful first, already narrowed
 * to what this admin can read). The server checks every mention again; the marker kept in the message
 * (`[@ kind:ref «title»]`) is what history and reopened threads show as a chip.
 */
import type { AdminSearchKind } from "@/lib/api";
import { customerHref, orderHref, productHref } from "@/lib/refs";

export type CopilotMention = { kind: AdminSearchKind; ref: string; title: string; href: string };

/** Up to this many records per message (the server's limit). */
export const MAX_MENTIONS = 10;

type WithKinds = { key: string; mention_kinds?: string[]; tools?: number };

/**
 * The kinds the `@` menu offers: the selected agent's, or in automatic mode the page agent's first, then
 * the concierge's and every other agent's own records (its first kinds).
 */
export function kindsFor(specialists: WithKinds[], selected: string | null, pageAgent: string | null): AdminSearchKind[] {
  const byKey = new Map(specialists.map((item) => [item.key, item]));
  const ordered: string[] = [];
  const add = (kinds: string[] | undefined) => {
    for (const kind of kinds ?? []) if (!ordered.includes(kind)) ordered.push(kind);
  };
  if (selected) add(byKey.get(selected)?.mention_kinds);
  else {
    if (pageAgent) add(byKey.get(pageAgent)?.mention_kinds);
    add(byKey.get("concierge")?.mention_kinds);
    for (const item of specialists) if (item.tools) add(item.mention_kinds?.slice(0, 2));
  }
  return ordered as AdminSearchKind[];
}

/** Words that narrow the menu to one kind: `@مدونة وارن`, `@blog warren`, `@طلب 1203`. */
const TYPE_WORDS: Record<string, AdminSearchKind> = {
  مدونة: "blog_post", مقال: "blog_post", مقالة: "blog_post", blog: "blog_post", post: "blog_post",
  مسوق: "affiliate", مسوقين: "affiliate", affiliate: "affiliate", marketer: "affiliate",
  دورة: "course", كورس: "course", course: "course",
  دبلومة: "diploma", دبلوم: "diploma", diploma: "diploma",
  حزمة: "package", package: "package", باقة: "bundle", bundle: "bundle",
  طلب: "order", order: "order",
  طالب: "student", عميل: "student", student: "student", customer: "student",
  كوبون: "coupon", coupon: "coupon", عرض: "offer", offer: "offer",
  قسيمة: "voucher", voucher: "voucher",
  تذكرة: "ticket", ticket: "ticket",
  شريط: "announcement_bar", إعلان: "announcement_bar", bar: "announcement_bar", announcement: "announcement_bar",
  مختبر: "lab", lab: "lab",
  تصنيف: "category", category: "category",
  مدرب: "instructor", instructor: "instructor",
  خطة: "subscription_plan", plan: "subscription_plan", مشترك: "subscriber", subscriber: "subscriber",
  استشارة: "consultation", consultation: "consultation", مستشار: "consultant", consultant: "consultant",
  خبير: "expert", expert: "expert",
  شهادة: "certificate", certificate: "certificate",
};

/** The `@…` being typed before the caret: it starts the text or follows a space, and has no line break. */
export function activeMention(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0 || (at > 0 && !/\s/.test(before[at - 1]))) return null;
  const query = before.slice(at + 1);
  if (query.includes("\n") || query.length > 60 || query.split(/\s+/).length > 4) return null;
  return { start: at, query };
}

/** A leading type word narrows the kinds (only to one the agent offers); the rest is the search text. */
export function parseMentionQuery(query: string, kinds: AdminSearchKind[]): { q: string; kinds: AdminSearchKind[] } {
  const match = /^([^\s:]+)[:\s]?(.*)$/u.exec(query.trim());
  const word = match?.[1]?.toLowerCase();
  const kind = word ? TYPE_WORDS[word] : undefined;
  if (kind && kinds.includes(kind)) return { q: (match?.[2] ?? "").trim(), kinds: [kind] };
  return { q: query.trim(), kinds };
}

/** Replaces the `@…` being typed with `@title ` and returns the new text and caret. */
export function insertMention(text: string, token: { start: number; query: string }, title: string) {
  const end = token.start + 1 + token.query.length;
  const inserted = `@${title} `;
  return { text: `${text.slice(0, token.start)}${inserted}${text.slice(end)}`, caret: token.start + inserted.length };
}

/** The picked records whose `@title` is still in the text (deleting the text drops the mention). */
export function liveMentions(text: string, mentions: CopilotMention[]): CopilotMention[] {
  return mentions.filter((item) => text.includes(`@${item.title}`)).slice(0, MAX_MENTIONS);
}

const clean = (title: string) => title.replace(/[[\]«»]/g, (char) => (char === "[" ? "(" : char === "]" ? ")" : "")).slice(0, 120);

/** `[@ kind:ref «title»]`, the same marker the server keeps in the stored message. */
export function mentionMarker(item: CopilotMention): string {
  return `[@ ${item.kind}:${item.ref} «${clean(item.title)}»]`;
}

const MARKER = /\[@ ([a-z_]+):([^\s«\]]+) «([^»\]]*)»\]/g;

/** The message without its mention markers, and the mentions they name. */
export function splitMentionMarkers(text: string): { text: string; mentions: CopilotMention[] } {
  const mentions: CopilotMention[] = [];
  const rest = text.replace(MARKER, (_, kind: string, ref: string, title: string) => {
    mentions.push({ kind: kind as AdminSearchKind, ref, title, href: mentionHref(kind as AdminSearchKind, ref) });
    return "";
  });
  return { text: mentions.length ? rest.replace(/\n{3,}/g, "\n\n").trim() : text, mentions };
}

/** The admin page of a mentioned record (the same pages the admin search links to). */
export function mentionHref(kind: AdminSearchKind, ref: string): string {
  const id = encodeURIComponent(ref.split(":").at(-1) ?? ref);
  switch (kind) {
    case "course":
    case "diploma":
    case "live_diploma":
    case "package":
    case "bundle":
      return productHref(ref);
    case "student":
      return customerHref(ref);
    case "order":
      return orderHref(ref);
    case "blog_post":
      return `/marketing/blog/${id}/studio`;
    case "announcement_bar":
      return `/marketing/announcements/${id}`;
    case "voucher":
      return `/sales/vouchers/${id}`;
    case "lab":
      return `/learning/labs/${id}`;
    case "subscription_plan":
      return `/subscriptions/plans/${id}`;
    case "subscriber":
      return `/subscriptions/subscribers/${id}`;
    case "instructor":
      return `/learning/instructors/${id}`;
    case "consultation":
      return `/learning/consultations/${id}`;
    case "consultant":
      return `/learning/consultants/${id}`;
    case "expert":
      return `/consultations/experts/${id}`;
    case "coupon":
      return "/sales/coupons";
    case "offer":
      return "/sales/offers";
    case "ticket":
      return "/customers/tickets";
    case "affiliate":
      return "/marketing/affiliates";
    case "category":
      return "/learning/categories";
    case "certificate":
      return "/learning/certificates";
    default:
      return "/search";
  }
}
