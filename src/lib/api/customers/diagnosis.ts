import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost } from "@/lib/api/client";

/**
 * Customer diagnosis (`/admin/customers/{ref}/diagnosis|timeline|certificates|commerce|lms-check`): the same reads
 * the Support agent uses (`support.diagnose`, `customers.*`). Responses are plain JSON built by
 * `support/application/customer_diagnosis.py`, typed here by hand (the routes return dicts, not schemas).
 */

export type DiagnosisSymptom =
  | "access"
  | "certificate"
  | "exam"
  | "payment"
  | "coupon"
  | "cart"
  | "account"
  | "subscription"
  | "other";

export type FindingSeverity = "blocker" | "warning" | "info" | "ok";

export type DiagnosisFinding = {
  code: string;
  severity: FindingSeverity;
  title: { en: string; ar: string };
  fact: string;
  cause?: string;
  /** An admin action (`customers.lms_retry_delivery`, `customers.lms_resync`, `certificates.issue`), `handoff:<agent>` or `reply`. */
  fix?: string;
  customer_can_do?: string;
  product_id?: string;
  product_title?: string;
  data?: Record<string, unknown>;
};

export type CustomerDiagnosis = {
  customer: { ref: string; name?: string | null; status?: string | null; since?: string | null; lms_linked: boolean };
  symptom: DiagnosisSymptom;
  product_query?: string | null;
  summary: { counts: Record<FindingSeverity, number>; top: string | null; suggested_fixes: string[] };
  findings: DiagnosisFinding[];
  errors: Record<string, string>;
};

export type TimelineKind =
  | "sign_in"
  | "activity"
  | "order"
  | "payment"
  | "coupon"
  | "certificate"
  | "exam"
  | "notification"
  | "support"
  | "change";

export type TimelineItem = { at: string; kind: TimelineKind; title: string; detail?: string | null; ref?: string | null };

export type CustomerTimeline = {
  days: number;
  total: number;
  counts: Partial<Record<TimelineKind, number>>;
  items: TimelineItem[];
  limit: number;
  offset: number;
};

export type RequirementCheck = { code: string; met: boolean; detail: string; current?: number | null; target?: number | null };

export type HeldCertificate = {
  certificate_id: string;
  public_code: string;
  product_id: string;
  status: "issued" | "pending_name" | "revoked" | string;
  issued_at?: string | null;
  revoked_reason?: string | null;
  title?: string | null;
  verify_url?: string | null;
};

export type CertificateProductRow = {
  product_id: string;
  title: string | null;
  access: string;
  progress_pct?: number | null;
  held: HeldCertificate | null;
  lms_certificate: { public_code: string; title?: string | null; issued_at?: string | null; verify_url?: string | null } | null;
  settings?: { enabled: boolean; auto_issue: boolean; auto_issue_since?: string | null; completion_threshold_pct: number };
  requirements?: { met: boolean; evidence_at?: string | null; checks: RequirementCheck[] };
  error?: string;
};

export type CustomerCertificates = {
  name: string | null;
  name_printable: boolean;
  certificate_name_set: boolean;
  products: CertificateProductRow[];
  held: HeldCertificate[];
  lms: { public_code: string; title?: string | null; issued_at?: string | null; verify_url?: string | null }[];
};

export type CustomerCommerce = {
  cart: {
    currency_code: string;
    updated_at?: string | null;
    items: { product_id: string; title: string | null; unit_price: number | null; quantity: number; added_at?: string | null }[];
  } | null;
  orders: { order_id: string; status: string; total: number | null; currency_code: string; placed_at?: string | null; created_at?: string | null; coupon?: string | null; items: string[] }[];
  payment_failures: { provider: string; status: string; amount_minor: number | null; currency_code: string; failure_code?: string | null; failure_message?: string | null; created_at: string }[];
  coupon_attempts: { code: string; result: string; subtotal_minor?: number | null; created_at: string }[];
  redemptions: { code: string; order_id: string; status: string; discount_amount_minor?: number | null; currency_code?: string | null; redeemed_at?: string | null }[];
  vouchers: { voucher_id: string; code: string; status: string; currency_code: string; balance_minor: number; initial_amount_minor: number; expires_at?: string | null }[];
  reward_points: { balance: number; recent: { txn_type: string; points: number; created_at: string }[] };
  subscriptions: { subscription_id: string; status: string; plan?: string | null; current_period_end?: string | null; cancel_at_period_end?: boolean | null }[];
  errors?: Record<string, string>;
};

/** What the LMS says about one enrollment: the course's own state and the learner's progress. */
export type LmsCourseState = {
  course_active?: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  added_via?: "staff" | "order";
  progress_pct?: number | null;
  last_progress_at?: string | null;
  staff_issued_certificate?: boolean;
  has_certificate?: boolean;
};

export type LmsEnrollmentRow = LmsCourseState & {
  lms_course_id: number;
  title: string | null;
  is_diploma: boolean;
  enrolled_at?: string | null;
  expires_at?: string | null;
  active: boolean;
};

export type LmsAccount = {
  lms_user_id: number;
  email: string | null;
  email_masked: string;
  phone: string | null;
  full_name: string | null;
  email_confirmed: boolean;
  stopped: boolean;
  can_sign_in: boolean;
  trainee_id: number | null;
  trainee_active: boolean | null;
  created_at?: string | null;
  last_signin_at?: string | null;
  enrollments: number;
};

/** Another LMS account of the same person (same phone, or the same email on another user). */
export type LmsTwinAccount = LmsAccount & {
  matched_by: "phone" | "email" | "both" | null;
  customer_ref: string | null;
  active_courses: number;
  courses: LmsEnrollmentRow[];
};

export type CustomerLmsCheck = {
  checked: boolean;
  lms_user_id: number | null;
  error?: string;
  accounts_error?: string;
  account?: LmsAccount | null;
  enrollments: LmsEnrollmentRow[];
  withdrawn: number[];
  twins?: LmsTwinAccount[];
  mismatches?: { product_id: string; title: string | null; lms_course_id: number; problem: string }[];
};

export type LmsFixRequest = { reason: string; product?: string | null };
export type LmsRetryResult = { reset: number; reenroll_queued: number; next: string };
export type LmsResyncResult = { done: boolean; summary: Record<string, unknown> };

const paths = {
  diagnosis: "admin/customers/{customer_ref}/diagnosis",
  timeline: "admin/customers/{customer_ref}/timeline",
  certificates: "admin/customers/{customer_ref}/certificates",
  commerce: "admin/customers/{customer_ref}/commerce",
  lmsCheck: "admin/customers/{customer_ref}/lms-check",
  retry: "admin/customers/{customer_ref}/lms/retry-delivery",
  resync: "admin/customers/{customer_ref}/lms/resync",
} as const;

export const diagnosisKeys = {
  all: (customerRef: string) => ["customers", "diagnosis", customerRef] as const,
  diagnosis: (customerRef: string, symptom: DiagnosisSymptom, product?: string) =>
    [...diagnosisKeys.all(customerRef), "findings", symptom, product ?? ""] as const,
  timeline: (customerRef: string, days: number, kinds: string) => [...diagnosisKeys.all(customerRef), "timeline", days, kinds] as const,
  certificates: (customerRef: string) => [...diagnosisKeys.all(customerRef), "certificates"] as const,
  commerce: (customerRef: string) => [...diagnosisKeys.all(customerRef), "commerce"] as const,
  lmsCheck: (customerRef: string) => [...diagnosisKeys.all(customerRef), "lms"] as const,
};

/** `GET /admin/customers/{ref}/diagnosis` — findings for one symptom, blockers first. Read-only. */
export function getCustomerDiagnosis(customer_ref: string, symptom: DiagnosisSymptom, product?: string): Promise<CustomerDiagnosis> {
  return apiGet(paths.diagnosis, { path: { customer_ref }, query: { symptom, product: product || undefined } });
}

/** `GET /admin/customers/{ref}/timeline` — sign-ins, activity, orders, payments, coupons, certificates, exams, notifications, changes. */
export function getCustomerTimeline(customer_ref: string, days = 30, kinds = ""): Promise<CustomerTimeline> {
  return apiGet(paths.timeline, { path: { customer_ref }, query: { days, kinds: kinds || undefined, limit: 200 } });
}

export function getCustomerCertificates(customer_ref: string): Promise<CustomerCertificates> {
  return apiGet(paths.certificates, { path: { customer_ref } });
}

export function getCustomerCommerce(customer_ref: string): Promise<CustomerCommerce> {
  return apiGet(paths.commerce, { path: { customer_ref } });
}

/** `GET /admin/customers/{ref}/lms-check` — live LMS enrollments next to what B2C delivered. */
export function getCustomerLmsCheck(customer_ref: string): Promise<CustomerLmsCheck> {
  return apiGet(paths.lmsCheck, { path: { customer_ref } });
}

/** `POST /admin/customers/{ref}/lms/retry-delivery` — failed LMS deliveries back in the queue. Audited. */
export function retryLmsDelivery(customer_ref: string, body: LmsFixRequest): Promise<LmsRetryResult> {
  return apiPost(paths.retry, { path: { customer_ref }, body });
}

/** `POST /admin/customers/{ref}/lms/resync` — the learner's sign-in LMS sync, now. Audited. */
export function resyncFromLms(customer_ref: string, body: LmsFixRequest): Promise<LmsResyncResult> {
  return apiPost(paths.resync, { path: { customer_ref }, body });
}

export const diagnosisQueries = {
  diagnosis: (customerRef: string, symptom: DiagnosisSymptom, product?: string) =>
    queryOptions({
      queryKey: diagnosisKeys.diagnosis(customerRef, symptom, product),
      queryFn: () => getCustomerDiagnosis(customerRef, symptom, product),
    }),
  timeline: (customerRef: string, days = 30, kinds = "") =>
    queryOptions({ queryKey: diagnosisKeys.timeline(customerRef, days, kinds), queryFn: () => getCustomerTimeline(customerRef, days, kinds) }),
  certificates: (customerRef: string) =>
    queryOptions({ queryKey: diagnosisKeys.certificates(customerRef), queryFn: () => getCustomerCertificates(customerRef) }),
  commerce: (customerRef: string) =>
    queryOptions({ queryKey: diagnosisKeys.commerce(customerRef), queryFn: () => getCustomerCommerce(customerRef) }),
  lmsCheck: (customerRef: string) =>
    queryOptions({ queryKey: diagnosisKeys.lmsCheck(customerRef), queryFn: () => getCustomerLmsCheck(customerRef) }),
};
