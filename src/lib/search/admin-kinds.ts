/**
 * Admin search kinds shared by the command palette and the copilot's `@` menu: labels, icons, the
 * display order, and the lookup of records already in the React Query cache.
 */
import type { QueryClient } from "@tanstack/react-query";

import type { AdminCustomer, AdminInstructor, AdminOrder, AdminSearchHit, AdminSearchKind, Product } from "@/lib/api";
import { customerHref, orderHref, productHref } from "@/lib/refs";

export type KindMeta = {
  ar: string;
  en: string;
  icon: string;
};

export const KIND_META: Record<AdminSearchKind, KindMeta> = {
  course: { ar: "الدورات", en: "Courses", icon: "book" },
  diploma: { ar: "الدبلومات", en: "Diplomas", icon: "award" },
  live_diploma: { ar: "الدبلومات المباشرة", en: "Live diplomas", icon: "video" },
  package: { ar: "الحزم التعليمية", en: "Packages", icon: "layers" },
  bundle: { ar: "الباقات المجمّعة", en: "Bundles", icon: "folder" },
  instructor: { ar: "المدرّبون", en: "Instructors", icon: "user" },
  student: { ar: "الطلاب والعملاء", en: "Students & customers", icon: "users" },
  order: { ar: "الطلبات", en: "Orders", icon: "receipt" },
  consultation: { ar: "الاستشارات", en: "Consultations", icon: "calendar" },
  consultant: { ar: "المستشارون", en: "Consultants", icon: "user" },
  expert: { ar: "الخبراء", en: "Experts", icon: "user" },
  subscription_plan: { ar: "باقات الاشتراك", en: "Subscription plans", icon: "refresh" },
  subscriber: { ar: "المشتركون", en: "Subscribers", icon: "users" },
  coupon: { ar: "الكوبونات", en: "Coupons", icon: "tag" },
  offer: { ar: "العروض", en: "Offers", icon: "zap" },
  ticket: { ar: "تذاكر الدعم", en: "Support tickets", icon: "ticket" },
  category: { ar: "التصنيفات", en: "Categories", icon: "folder" },
  affiliate: { ar: "المسوقون بالعمولة", en: "Affiliates", icon: "megaphone" },
  certificate: { ar: "الشهادات", en: "Certificates", icon: "award" },
  blog_post: { ar: "مقالات المدونة", en: "Blog posts", icon: "edit" },
  announcement_bar: { ar: "أشرطة الإعلانات", en: "Announcement bars", icon: "bell" },
  voucher: { ar: "القسائم", en: "Vouchers", icon: "card" },
  lab: { ar: "المختبرات", en: "Labs", icon: "clipboard" },
};

export const KIND_ORDER: AdminSearchKind[] = [
  "course",
  "diploma",
  "live_diploma",
  "package",
  "bundle",
  "instructor",
  "student",
  "order",
  "consultation",
  "expert",
  "consultant",
  "subscription_plan",
  "subscriber",
  "coupon",
  "offer",
  "category",
  "ticket",
  "affiliate",
  "certificate",
  "blog_post",
  "announcement_bar",
  "voucher",
  "lab",
];

/** Extracts any already-cached resources from React Query so known items appear instantly before the API responds. */
export function searchCachedResources(queryClient: QueryClient, q: string): AdminSearchHit[] {
  if (!q) return [];
  const lower = q.toLowerCase();
  const hits: AdminSearchHit[] = [];
  const seen = new Set<string>();
  const push = (hit: AdminSearchHit) => {
    const key = `${hit.kind}:${hit.ref}`;
    if (!seen.has(key)) {
      seen.add(key);
      hits.push(hit);
    }
  };

  // 1. Cached catalog products
  for (const [, data] of queryClient.getQueriesData<{ items?: Product[] }>({ queryKey: ["products"] })) {
    for (const item of data?.items ?? []) {
      const hay = [item.title, item.slug, item.instructor, item.category, item.ref].filter(Boolean).join(" ").toLowerCase();
      if (hay.includes(lower)) {
        const kind = (item.product_type as AdminSearchKind) || "course";
        const ref = item.ref ?? `b2c:${item.product_id}`;
        push({
          kind: kind in KIND_META ? kind : "course",
          id: String(item.product_id ?? item.legacy_id ?? ref),
          ref,
          source: item.source === "legacy" ? "legacy" : "b2c",
          title: item.title || item.slug || ref,
          subtitle: [item.instructor, item.category, item.status].filter(Boolean).join(" · "),
          status: item.status,
          href: productHref(ref),
          image_url: item.square_image ?? item.image,
        });
      }
    }
  }

  // 2. Cached instructors
  for (const [, data] of queryClient.getQueriesData<{ items?: AdminInstructor[] } | AdminInstructor[]>({ queryKey: ["learning", "instructors"] })) {
    const list = Array.isArray(data) ? data : (data?.items ?? []);
    for (const row of list) {
      const name = row.name ?? (row as unknown as { display_name?: string }).display_name ?? "";
      const email = row.email ?? "";
      const spec = row.specialization ?? (row as unknown as { specialized?: string }).specialized ?? "";
      if ([name, email, spec].join(" ").toLowerCase().includes(lower)) {
        const id = row.legacy_trainer_id;
        if (id != null) {
          push({
            kind: "instructor",
            id: String(id),
            ref: `legacy:instructor:${id}`,
            source: "legacy",
            title: name || `Instructor #${id}`,
            subtitle: [spec, email].filter(Boolean).join(" · "),
            href: `/learning/instructors/${id}`,
          });
        }
      }
    }
  }

  // 3. Cached customers / students
  for (const [, data] of queryClient.getQueriesData<{ items?: AdminCustomer[] }>({ queryKey: ["customers"] })) {
    for (const cust of data?.items ?? []) {
      const hay = [cust.full_name, cust.email, cust.phone, cust.ref, cust.legacy_user_id].filter(Boolean).join(" ").toLowerCase();
      if (hay.includes(lower)) {
        push({
          kind: "student",
          id: String(cust.customer_id ?? cust.legacy_user_id ?? cust.ref),
          ref: cust.ref,
          source: cust.source,
          title: cust.full_name || cust.email || cust.ref,
          subtitle: [cust.email, cust.phone, cust.country_code].filter(Boolean).join(" · "),
          status: cust.status,
          href: customerHref(cust.ref),
        });
      }
    }
  }

  // 4. Cached orders
  for (const [, data] of queryClient.getQueriesData<{ items?: AdminOrder[] }>({ queryKey: ["orders"] })) {
    for (const ord of data?.items ?? []) {
      const hay = [ord.customer_email, ord.ref, ord.order_id, ord.legacy_order_id].filter(Boolean).join(" ").toLowerCase();
      if (hay.includes(lower)) {
        push({
          kind: "order",
          id: String(ord.order_id ?? ord.legacy_order_id ?? ord.ref),
          ref: ord.ref,
          source: ord.source,
          title: `Order #${ord.legacy_order_id ?? String(ord.order_id ?? ord.ref).slice(0, 8)}`,
          subtitle: [ord.customer_email, ord.status].filter(Boolean).join(" · "),
          status: ord.status,
          href: orderHref(ord.ref),
        });
      }
    }
  }

  return hits;
}
