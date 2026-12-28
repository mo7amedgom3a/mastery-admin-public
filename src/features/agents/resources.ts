import type { AnswerPart, CitationSource } from "@/components/kokonutui/ai-citations";
import type { AgentResource } from "@/lib/api/agents/agents";

import type { AgentStep } from "./store";

type Lang = "ar" | "en";
type Words = { ar: string; en: string };

/**
 * Where each kind of resource lives in this app. `list` is used once it is deleted (its own page is
 * gone). Kinds missing here (or without an id route) are not linked.
 */
const PAGES: Record<string, { noun: Words; area: Words; page: (r: AgentResource) => string; list: string }> = {
  blog_post: {
    noun: { ar: "مقال", en: "blog post" },
    area: { ar: "المدونة", en: "Blog" },
    page: (r) => `/marketing/blog/${r.id}/studio`,
    list: "/marketing/blog",
  },
  course_page: {
    noun: { ar: "محتوى", en: "content of" },
    area: { ar: "الاستوديو", en: "Studio" },
    page: (r) => `/learning/catalog/${encodeURIComponent(r.ref ?? r.id)}/studio`,
    list: "/learning/catalog",
  },
  product: {
    noun: { ar: "منتج", en: "product" },
    area: { ar: "الكتالوج", en: "Catalog" },
    page: (r) => `/learning/catalog/${r.id}`,
    list: "/learning/catalog",
  },
  coupon: {
    noun: { ar: "كوبون", en: "coupon" },
    area: { ar: "الكوبونات", en: "Coupons" },
    page: (r) => `/sales/coupons/${r.id}`,
    list: "/sales/coupons",
  },
  voucher: {
    noun: { ar: "قسيمة", en: "voucher" },
    area: { ar: "القسائم", en: "Vouchers" },
    page: (r) => `/sales/vouchers/${r.id}`,
    list: "/sales/vouchers",
  },
  subscription_plan: {
    noun: { ar: "خطة اشتراك", en: "subscription plan" },
    area: { ar: "الاشتراكات", en: "Subscriptions" },
    page: (r) => `/subscriptions/plans/${r.id}`,
    list: "/subscriptions/plans",
  },
  order: {
    noun: { ar: "طلب", en: "order" },
    area: { ar: "الطلبات", en: "Orders" },
    page: (r) => `/sales/orders/${r.id}`,
    list: "/sales/orders",
  },
  installment_contract: {
    noun: { ar: "عقد تقسيط", en: "installment contract" },
    area: { ar: "التقسيط المباشر", en: "Installments" },
    page: (r) => `/sales/installments/${r.id}`,
    list: "/sales/installments",
  },
  refund_case: {
    noun: { ar: "حالة استرداد", en: "refund case" },
    area: { ar: "الاستردادات", en: "Refunds" },
    page: (r) => `/sales/refunds/${r.id}`,
    list: "/sales/refunds",
  },
  customer: {
    noun: { ar: "عميل", en: "customer" },
    area: { ar: "العملاء", en: "Customers" },
    page: (r) => `/customers/${r.id}`,
    list: "/customers",
  },
  support_ticket: {
    noun: { ar: "تذكرة دعم", en: "support ticket" },
    area: { ar: "الدعم", en: "Support" },
    page: (r) => `/customers/tickets/${r.id}`,
    list: "/customers/tickets",
  },
  consultation_service: {
    noun: { ar: "خدمة استشارية", en: "consultation service" },
    area: { ar: "الاستشارات", en: "Consultations" },
    page: () => "/consultations/services",
    list: "/consultations/services",
  },
  consultation_expert: {
    noun: { ar: "خبير", en: "expert" },
    area: { ar: "الاستشارات", en: "Consultations" },
    page: (r) => `/consultations/experts/${r.id}`,
    list: "/consultations/experts",
  },
  consultation_booking: {
    noun: { ar: "حجز", en: "booking" },
    area: { ar: "الاستشارات", en: "Consultations" },
    page: (r) => `/consultations/bookings/${r.id}`,
    list: "/consultations/bookings",
  },
  affiliate_partner: {
    noun: { ar: "شريك", en: "partner" },
    area: { ar: "المسوّقون", en: "Affiliates" },
    page: (r) => `/marketing/affiliates/${r.id}`,
    list: "/marketing/affiliates",
  },
  announcement_bar: {
    noun: { ar: "شريط إعلان", en: "announcement bar" },
    area: { ar: "الإعلانات", en: "Announcements" },
    page: (r) => `/marketing/announcements/${r.id}`,
    list: "/marketing/announcements",
  },
  lab: {
    noun: { ar: "مختبر", en: "lab" },
    area: { ar: "المختبرات", en: "Labs" },
    page: (r) => `/learning/labs/${r.id}`,
    list: "/learning/labs",
  },
};

const VERBS: Record<AgentResource["action"], Words> = {
  created: { ar: "إنشاء", en: "Created" },
  updated: { ar: "تعديل", en: "Edited" },
  published: { ar: "نشر", en: "Published" },
  restored: { ar: "استعادة", en: "Restored" },
  deleted: { ar: "حذف", en: "Deleted" },
};

const STRENGTH: AgentResource["action"][] = ["deleted", "created", "published", "restored", "updated"];

/** A reply's changes, once per resource (a later "updated" never hides an earlier "created"). */
export function replyResources(steps: AgentStep[]): AgentResource[] {
  const seen = new Map<string, AgentResource>();
  for (const step of steps) {
    for (const resource of step.resources ?? []) {
      if (!PAGES[resource.kind]) continue;
      // Older traces may hold an upper-case id (SQL Server) for the same resource.
      const key = `${resource.kind}:${resource.ref ?? resource.id.toLowerCase()}`;
      const known = seen.get(key);
      if (!known) seen.set(key, { ...resource, id: resource.id.toLowerCase() });
      else
        seen.set(key, {
          ...known,
          title: known.title ?? resource.title,
          action: STRENGTH.indexOf(resource.action) < STRENGTH.indexOf(known.action) ? resource.action : known.action,
        });
    }
  }
  return [...seen.values()];
}

/** `ai-citations` input: one sentence per change, each citing the page it opens. */
export function changeCitations(resources: AgentResource[], lang: Lang): { parts: AnswerPart[]; sources: CitationSource[] } {
  const parts: AnswerPart[] = [];
  const sources: CitationSource[] = [];
  resources.forEach((resource, index) => {
    const page = PAGES[resource.kind];
    const id = `${resource.kind}:${resource.ref ?? resource.id}`;
    const name = resource.title ?? `${page.noun[lang]} ${resource.id.slice(0, 8)}`;
    const quoted = lang === "ar" ? `«${name}»` : `“${name}”`;
    const sentence = resource.title ? `${VERBS[resource.action][lang]} ${page.noun[lang]} ${quoted}` : `${VERBS[resource.action][lang]} ${name}`;
    if (index > 0) parts.push({ text: lang === "ar" ? "، " : "; " });
    parts.push({ text: sentence, cite: [id] });
    sources.push({
      id,
      title: resource.title ?? name,
      url: resource.action === "deleted" ? page.list : page.page(resource),
      site: page.area[lang],
      snippet: lang === "ar" ? `${VERBS[resource.action].ar} · افتحه في ${page.area.ar}` : `${VERBS[resource.action].en} · open it in ${page.area.en}`,
    });
  });
  if (parts.length) parts.push({ text: lang === "ar" ? "." : "." });
  return { parts, sources };
}
