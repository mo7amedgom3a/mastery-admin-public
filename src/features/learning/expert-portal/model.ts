import type { BadgeDef } from "@/components/ui/kit";

type Label = { ar: string; en: string };

/** What an expert can propose. Each is a draft until an admin approves it. */
export const TARGET_LABEL: Record<string, Label> = {
  profile: { ar: "الملف الشخصي", en: "Profile" },
  page_document: { ar: "صفحة الخبير", en: "Expert page" },
  blog_post: { ar: "مقال", en: "Blog post" },
  consultation_service: { ar: "خدمة استشارية", en: "Consultation service" },
  coupon: { ar: "كوبون", en: "Coupon" },
  product_page: { ar: "صفحة استشارة", en: "Consultation page" },
};

export const CHANGE_STATUS: Record<string, BadgeDef> = {
  draft: { label: { ar: "مسودة", en: "Draft" }, tone: "neutral" },
  submitted: { label: { ar: "بانتظار المراجعة", en: "Awaiting review" }, tone: "info" },
  approved: { label: { ar: "اعتُمد وطُبّق", en: "Approved & applied" }, tone: "success" },
  rejected: { label: { ar: "أُعيد للخبير", en: "Sent back" }, tone: "danger" },
  cancelled: { label: { ar: "سحبه الخبير", en: "Withdrawn" }, tone: "neutral" },
  stale: { label: { ar: "قديم: تغيّر الأصل", en: "Stale: live changed" }, tone: "warning" },
  superseded: { label: { ar: "استُبدل", en: "Superseded" }, tone: "neutral" },
};

export const CHANGE_FILTERS = ["submitted", "approved", "rejected", "stale", "cancelled"] as const;

export const ACTOR_BADGE: Record<string, BadgeDef> = {
  expert: { label: { ar: "الخبير", en: "Expert" }, tone: "neutral" },
  ai: { label: { ar: "الخبير بمساعدة الذكاء الاصطناعي", en: "Expert with AI" }, tone: "info" },
};

/** Instructor profile fields an expert can change, in form order. */
export const PROFILE_FIELDS: [string, Label][] = [
  ["display_name", { ar: "الاسم المعروض", en: "Display name" }],
  ["headline", { ar: "النبذة المختصرة", en: "Headline" }],
  ["specialized", { ar: "التخصص", en: "Specialty" }],
  ["scoped_experience", { ar: "الخبرة", en: "Experience" }],
  ["years_of_experience", { ar: "سنوات الخبرة", en: "Years of experience" }],
  ["educational_level", { ar: "المؤهل", en: "Education" }],
  ["languages", { ar: "اللغات", en: "Languages" }],
  ["city", { ar: "المدينة", en: "City" }],
  ["avatar_url", { ar: "الصورة الشخصية", en: "Avatar" }],
  ["cover_url", { ar: "صورة الغلاف", en: "Cover" }],
  ["facebook_url", { ar: "فيسبوك", en: "Facebook" }],
  ["instagram_url", { ar: "إنستغرام", en: "Instagram" }],
  ["youtube_url", { ar: "يوتيوب", en: "YouTube" }],
];

/** Consultation service fields an expert can propose (what customers see and pay). */
export const SERVICE_FIELDS: [string, Label][] = [
  ["title", { ar: "العنوان", en: "Title" }],
  ["short_description", { ar: "الوصف المختصر", en: "Short description" }],
  ["description", { ar: "التفاصيل", en: "Details" }],
  ["price_amount", { ar: "سعر الجلسة (USD)", en: "Price per session (USD)" }],
];

export const BATCH_STATUS: Record<string, BadgeDef> = {
  draft: { label: { ar: "مسودة: لم يُرسل شيء", en: "Draft: nothing sent" }, tone: "neutral" },
  approved: { label: { ar: "معتمدة: جارٍ الإرسال", en: "Approved: sending" }, tone: "info" },
  done: { label: { ar: "اكتملت", en: "Done" }, tone: "success" },
  cancelled: { label: { ar: "ملغاة", en: "Cancelled" }, tone: "neutral" },
};

export const ITEM_STATUS: Record<string, BadgeDef> = {
  pending: { label: { ar: "بانتظار الإرسال", en: "Pending" }, tone: "neutral" },
  sending: { label: { ar: "يُرسل", en: "Sending" }, tone: "info" },
  sent: { label: { ar: "أُرسل", en: "Sent" }, tone: "success" },
  failed: { label: { ar: "فشل", en: "Failed" }, tone: "danger" },
  skipped: { label: { ar: "لم يُرسل", en: "Skipped" }, tone: "neutral" },
};

export const EMAIL_SOURCE: Record<string, Label> = {
  account: { ar: "حساب الخبير", en: "Expert account" },
  consultant: { ar: "ملف الاستشارات", en: "Consultant profile" },
  customer: { ar: "حساب الطالب المرتبط", en: "Linked student account" },
  legacy_trainer: { ar: "النظام القديم (LMS)", en: "Legacy LMS" },
  manual: { ar: "أُدخل يدويًا", en: "Entered manually" },
  none: { ar: "لا يوجد", en: "None" },
};

export const ITEM_ISSUE: Record<string, BadgeDef> = {
  missing_email: { label: { ar: "لا بريد", en: "No email" }, tone: "danger" },
  invalid_email: { label: { ar: "بريد غير صالح", en: "Invalid email" }, tone: "danger" },
  duplicate_email: { label: { ar: "بريد مكرر", en: "Duplicate email" }, tone: "warning" },
  email_taken: { label: { ar: "مستخدم لخبير آخر", en: "Used by another expert" }, tone: "warning" },
};

export const ACCOUNT_STATUS: Record<string, BadgeDef> = {
  invited: { label: { ar: "لم يدخل بعد", en: "Not signed in yet" }, tone: "neutral" },
  active: { label: { ar: "فعّال", en: "Active" }, tone: "success" },
  disabled: { label: { ar: "موقوف", en: "Disabled" }, tone: "danger" },
};

type Inline = { type?: string; text?: string; content?: Inline[] | string };
type Block = { type?: string; content?: Inline[] | string | { rows?: { cells?: Inline[][] }[] }; children?: Block[] };

function inlineText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return (content as Inline[]).map((part) => (typeof part.text === "string" ? part.text : inlineText(part.content))).join("");
}

/**
 * Plain reading text of a BlockNote document, one line per block, so a reviewer can read what
 * the expert wrote without the JSON.
 */
export function blocksToLines(blocks: unknown, depth = 0): string[] {
  if (!Array.isArray(blocks)) return [];
  const lines: string[] = [];
  for (const block of blocks as Block[]) {
    const text = inlineText(block.content).trim();
    const prefix = "  ".repeat(depth);
    if (block.type === "heading") lines.push(`${prefix}# ${text}`);
    else if (block.type === "bulletListItem" || block.type === "numberedListItem") lines.push(`${prefix}• ${text}`);
    else if (block.type === "image") lines.push(`${prefix}[صورة]`);
    else if (text) lines.push(prefix + text);
    else if (block.type && !["paragraph", "bulletListItem", "numberedListItem", "heading"].includes(block.type)) lines.push(`${prefix}[${block.type}]`);
    lines.push(...blocksToLines(block.children, depth + 1));
  }
  return lines;
}

export function documentBlocks(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && Array.isArray((value as { blocks?: unknown }).blocks)) return (value as { blocks: unknown[] }).blocks;
  return [];
}
