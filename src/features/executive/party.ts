import type { OrgChart } from "@/lib/api/agents/executive";
import { useT } from "@/lib/i18n";

/** The operations specialists' names (the chart only carries the CEO and the departments). */
const SPECIALISTS: Record<string, [string, string]> = {
  sales: ["المبيعات", "Sales"],
  offers: ["العروض والتسعير", "Offers & pricing"],
  subscriptions: ["الاشتراكات", "Subscriptions"],
  catalog: ["الكتالوج", "Catalog"],
  content: ["المحتوى", "Content"],
  labs: ["المعامل", "Labs"],
  support: ["الدعم", "Support"],
  customer_success: ["نجاح العملاء", "Customer success"],
  consultations: ["الاستشارات", "Consultations"],
  marketing: ["التسويق", "Marketing"],
  insights: ["التحليلات", "Insights"],
  security: ["الأمن والصلاحيات", "Security & access"],
  emails: ["رسائل البريد", "E-mail studio"],
  platform: ["تشغيل المنصة", "Platform operations"],
};

/** Display name of an organization party: the CEO, a department (its manager) or a specialist. */
export function usePartyName(chart: OrgChart) {
  const t = useT();
  return (key: string) => {
    if (key === chart.ceo.key) return chart.ceo.title;
    const department = chart.departments.find((d) => d.key === key);
    if (department) return department.title;
    const specialist = SPECIALISTS[key];
    return specialist ? t(specialist[0], specialist[1]) : key;
  };
}
