import { apiGet } from "@/lib/api/client";

export type ResourceProductType = "course" | "diploma" | "package" | "bundle" | "live_diploma";
export type AccessState = "active" | "expired" | "suspended" | "revoked";

export type ResourceReportRow = {
  product_id: string;
  slug: string;
  product_type: ResourceProductType;
  status: string;
  title?: string | null;
  learners: number;
  active: number;
  expired: number;
  suspended: number;
  revoked: number;
  avg_progress_pct?: number | null;
  completed: number;
  certificates: number;
  last_enrolled_at?: string | null;
};

export type ResourceLearner = {
  entitlement_id: string;
  customer_id: string;
  customer_ref: string;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  country_code?: string | null;
  state: AccessState;
  source_type: string;
  access_kind: "purchase" | "admin_grant" | "gift" | "free" | "subscription" | "lms_import";
  enrolled_at?: string | null;
  expires_at?: string | null;
  progress_pct?: number | null;
  last_activity_at?: string | null;
  certificate_code?: string | null;
  certificate_issued_at?: string | null;
  order_id?: string | null;
  order_status?: string | null;
  paid_amount?: number | null;
  currency_code?: string | null;
  payment_provider?: string | null;
  payment_method?: string | null;
};

export type ResourceLearnerSummary = {
  learners: number;
  active: number;
  expired: number;
  suspended: number;
  revoked: number;
  avg_progress_pct?: number | null;
  completed: number;
  certificates: number;
  revenue: Record<string, number>;
};

export type ResourceLearnersPage = {
  product: { product_id: string; slug: string; product_type: string; status: string; title?: string | null };
  summary: ResourceLearnerSummary;
  items: ResourceLearner[];
  total: number;
};

export const resourceReportKeys = {
  all: ["resource-reports"] as const,
  overview: () => [...resourceReportKeys.all, "overview"] as const,
  learners: (productId: string) => [...resourceReportKeys.all, "learners", productId] as const,
};

export function listResourceReports(params: { query?: string; product_type?: ResourceProductType; offset?: number; limit?: number }): Promise<{ items: ResourceReportRow[]; total: number }> {
  return apiGet("/admin/reports/resources", { query: params });
}

export function listResourceLearners(productId: string, params: { state?: AccessState; query?: string; offset?: number; limit?: number }): Promise<ResourceLearnersPage> {
  return apiGet(`/admin/reports/resources/${productId}/learners`, { query: params });
}
