import { queryOptions } from "@tanstack/react-query";

import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api/client";

/**
 * Dynamic access policies (statements with deny / conditions / records), resource policies, the
 * policy simulator, security analytics and admin two-factor sign-in. Hand-written types: rerun
 * `npm run api:types` against a backend that has these routes to switch to the generated shapes.
 */

type Label = Record<string, string>;

// ---- policy statements --------------------------------------------------------------------------

export type PolicyEffect = "allow" | "deny";

/** `{Operator: {key: value | value[]}}`, e.g. `{"TimeOfDayNotBetween": {"request.time": ["08:00", "20:00"]}}`. */
export type PolicyConditions = Record<string, Record<string, unknown>>;

export type PolicyStatement = {
  sid?: string | null;
  effect: PolicyEffect;
  actions: string[];
  resources?: string[];
  conditions?: PolicyConditions;
  /** Resource policies only: `admin:<uuid>`, `group:<code>` or `*`. */
  principals?: string[];
  source?: string;
  source_id?: string | null;
  source_name?: string | null;
};

export type PolicyStatements = {
  policy_id: string;
  policy_code: string;
  policy_name: string;
  can_manage: boolean;
  statements: PolicyStatement[];
};

export type ResourceTypeAttribute = { key: string; kind: string; label: Label };

export type ResourceTypeInfo = {
  key: string;
  label: Label;
  areas: string[];
  pattern: string;
  attributes: ResourceTypeAttribute[];
};

export type PolicyVocabulary = {
  resource_types: ResourceTypeInfo[];
  context_keys: ResourceTypeAttribute[];
  operators: string[];
  variables: string[];
};

export type ResourcePolicy = {
  resource_type: string;
  resource_id: string;
  statements: PolicyStatement[];
  note?: string | null;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type PolicyDecision = {
  allowed: boolean;
  reason:
    | "explicit_deny"
    | "allowed_by_scope"
    | "allowed_by_statement"
    | "allowed_by_resource_policy"
    | "outside_boundary"
    | "implicit_deny"
    | "break_glass"
    | string;
  action: string;
  resource?: string | null;
  matched: PolicyStatement[];
};

export type SimulateRequest = {
  admin_user_id: string;
  actions: string[];
  resource_type?: string | null;
  resource_id?: string | null;
  context?: { now?: string; ip?: string; country?: string; mfa?: boolean; is_ai?: boolean };
  draft_policy_id?: string | null;
  draft_statements?: PolicyStatement[] | null;
};

export type SimulateResponse = {
  admin_user_id: string;
  decision: PolicyDecision;
  per_action: PolicyDecision[];
  context: Record<string, unknown>;
  resource?: { type: string; id: string; attributes: Record<string, unknown> } | null;
};

export type EffectiveAccess = {
  admin_user_id: string;
  scopes: string[];
  granted_scopes: string[];
  boundary_scopes: string[] | null;
  resource_conditions: Record<string, string>;
  statements: PolicyStatement[];
  conditional_actions: string[];
  deny_count: number;
  mfa: boolean;
};

const policyPaths = {
  resourceTypes: "admin/iam/resource-types",
  statements: "admin/iam/policies/{policy_id}/statements",
  resourcePolicies: "admin/iam/resource-policies",
  resourcePolicy: "admin/iam/resources/{resource_type}/{resource_id}/policy",
  simulate: "admin/iam/simulate",
  effective: "admin/iam/admin-users/{admin_user_id}/effective",
  mfaReset: "admin/iam/admin-users/{admin_user_id}/mfa/reset",
};

export function fetchPolicyVocabulary(): Promise<PolicyVocabulary> {
  return apiGet(policyPaths.resourceTypes);
}

export function getPolicyStatements(policyId: string): Promise<PolicyStatements> {
  return apiGet(policyPaths.statements, { path: { policy_id: policyId } });
}

export function setPolicyStatements(policyId: string, statements: PolicyStatement[]): Promise<PolicyStatements> {
  return apiPut(policyPaths.statements, { path: { policy_id: policyId }, body: { statements } });
}

export function listResourcePolicies(resourceType?: string): Promise<{ items: ResourcePolicy[] }> {
  return apiGet(policyPaths.resourcePolicies, { query: { resource_type: resourceType } });
}

export function getResourcePolicy(resourceType: string, resourceId: string): Promise<ResourcePolicy | null> {
  return apiGet(policyPaths.resourcePolicy, { path: { resource_type: resourceType, resource_id: resourceId } });
}

export function putResourcePolicy(
  resourceType: string,
  resourceId: string,
  body: { statements: PolicyStatement[]; note?: string | null },
): Promise<ResourcePolicy> {
  return apiPut(policyPaths.resourcePolicy, { path: { resource_type: resourceType, resource_id: resourceId }, body });
}

export function deleteResourcePolicy(resourceType: string, resourceId: string): Promise<void> {
  return apiDelete(policyPaths.resourcePolicy, { path: { resource_type: resourceType, resource_id: resourceId } });
}

export function simulatePolicy(body: SimulateRequest): Promise<SimulateResponse> {
  return apiPost(policyPaths.simulate, { body });
}

export function getEffectiveAccess(adminUserId: string): Promise<EffectiveAccess> {
  return apiGet(policyPaths.effective, { path: { admin_user_id: adminUserId } });
}

export function resetAdminMfa(adminUserId: string): Promise<void> {
  return apiPost(policyPaths.mfaReset, { path: { admin_user_id: adminUserId } });
}

// ---- security analytics -------------------------------------------------------------------------

export type RiskReason = { code: string; points: number; value: unknown; label: Label };
export type RiskLevel = "low" | "medium" | "high";
export type Risk = { score: number; level: RiskLevel | string; reasons: RiskReason[] };

export type SecurityOverview = {
  window_days: number;
  events_by_kind: Record<string, number>;
  events_by_severity: Record<string, number>;
  daily: { day: string; kind: string; n: number }[];
  customer_auth: Record<string, number>;
  failed_login_sources: Record<string, unknown>[];
  admins: {
    active: number;
    super_admins: number;
    privileged: number;
    mfa_enabled: number;
    privileged_without_mfa: number;
    dormant_30d: number;
    with_policy_statements: number;
  };
};

export type SecurityEvent = {
  security_event_id: string;
  occurred_at: string;
  kind: string;
  severity: "info" | "low" | "medium" | "high" | string;
  subject_type: "admin" | "customer" | "anonymous" | string;
  subject_key?: string | null;
  ip_prefix?: string | null;
  country?: string | null;
  method?: string | null;
  path?: string | null;
  details_json?: string | null;
  request_id?: string | null;
  admin_email?: string | null;
  admin_name?: string | null;
};

export type SecurityFinding = {
  key: string;
  severity: "low" | "medium" | "high" | string;
  title: Label;
  subjects: { type: string; id: string; label?: string | null }[];
  suggested?: { tool?: string; why?: string; [key: string]: unknown } | null;
  detail?: unknown;
};

export type RiskyCustomer = Risk & {
  customer_id: string;
  email?: string | null;
  full_name?: string | null;
  status?: string | null;
};

export type CustomerRisk = Risk & {
  customer: Record<string, unknown>;
  window_days: number;
  signals: Record<string, unknown>;
};

export type AdminActivity = Risk & {
  admin: {
    admin_user_id: string;
    email: string;
    full_name?: string | null;
    status: string;
    groups: string[];
    mfa_enabled: boolean;
    days_since_login?: number | null;
    privileged: boolean;
  };
  window_days: number;
  signals: Record<string, number | boolean | null>;
  hours_local: { hour: number; count: number }[];
  top_actions: { action: string; count: number }[];
  events: Record<string, number>;
  sessions: Record<string, unknown>[];
  self_privilege_changes: Record<string, unknown>[];
  ai_actions: Record<string, unknown>;
};

export type UnusedPermissions = {
  admin_user_id: string;
  window_days: number;
  super_admin: boolean;
  suggested_scopes: string[] | null;
  granted: string[];
  used: { scope: string; requests: number }[];
  unused: string[];
  no_evidence_reads: string[];
  note: string;
};

const securityPaths = {
  overview: "admin/security/overview",
  events: "admin/security/events",
  findings: "admin/security/findings",
  risky: "admin/security/customers/risky",
  customer: "admin/security/customers/{customer_id}/risk",
  activity: "admin/security/admins/{admin_user_id}/activity",
  unused: "admin/security/admins/{admin_user_id}/unused-permissions",
};

export type SecurityEventFilters = {
  days?: number;
  kind?: string;
  severity?: string;
  subject_type?: string;
  subject_key?: string;
  limit?: number;
  offset?: number;
};

export function getSecurityOverview(days = 7): Promise<SecurityOverview> {
  return apiGet(securityPaths.overview, { query: { days } });
}

export function listSecurityEvents(filters: SecurityEventFilters = {}): Promise<{ items: SecurityEvent[]; total: number }> {
  return apiGet(securityPaths.events, { query: filters });
}

export function listSecurityFindings(days = 7): Promise<{ items: SecurityFinding[] }> {
  return apiGet(securityPaths.findings, { query: { days } });
}

export function listRiskyCustomers(days = 30, limit = 20): Promise<{ items: RiskyCustomer[] }> {
  return apiGet(securityPaths.risky, { query: { days, limit } });
}

export function getCustomerRisk(customerId: string, days = 30): Promise<CustomerRisk> {
  return apiGet(securityPaths.customer, { path: { customer_id: customerId }, query: { days } });
}

export function getAdminActivity(adminUserId: string, days = 30): Promise<AdminActivity> {
  return apiGet(securityPaths.activity, { path: { admin_user_id: adminUserId }, query: { days } });
}

export function getUnusedPermissions(adminUserId: string, days = 90): Promise<UnusedPermissions> {
  return apiGet(securityPaths.unused, { path: { admin_user_id: adminUserId }, query: { days } });
}

// ---- my two-factor sign-in ----------------------------------------------------------------------

export type MfaStatus = {
  supported: boolean;
  enabled: boolean;
  pending: boolean;
  session_verified: boolean;
  /** The admin's role requires two-factor sign-in (other admin APIs answer 403 until it is on). */
  required?: boolean;
  recovery_codes_left?: number;
  /** Only right after turning it on or regenerating: shown once. */
  recovery_codes?: string[] | null;
};
export type MfaEnrollment = { secret: string; otpauth_uri: string };

export function getMyMfa(): Promise<MfaStatus> {
  return apiGet("admin/auth/mfa");
}

export function enrollMfa(): Promise<MfaEnrollment> {
  return apiPost("admin/auth/mfa/enroll");
}

export function activateMfa(code: string): Promise<MfaStatus> {
  return apiPost("admin/auth/mfa/activate", { body: { code } });
}

export function disableMfa(code: string): Promise<MfaStatus> {
  return apiPost("admin/auth/mfa/disable", { body: { code } });
}

export function regenerateRecoveryCodes(code: string): Promise<MfaStatus> {
  return apiPost("admin/auth/mfa/recovery-codes", { body: { code } });
}

// ---- query keys ---------------------------------------------------------------------------------

export const securityKeys = {
  all: ["iam-security"] as const,
  vocabulary: () => [...securityKeys.all, "vocabulary"] as const,
  statements: (policyId: string) => [...securityKeys.all, "statements", policyId] as const,
  resourcePolicies: (type?: string) => [...securityKeys.all, "resource-policies", type ?? ""] as const,
  effective: (adminUserId: string) => [...securityKeys.all, "effective", adminUserId] as const,
  overview: (days: number) => [...securityKeys.all, "overview", days] as const,
  events: (filters: SecurityEventFilters) => [...securityKeys.all, "events", filters] as const,
  findings: (days: number) => [...securityKeys.all, "findings", days] as const,
  risky: (days: number) => [...securityKeys.all, "risky", days] as const,
  customer: (customerId: string) => [...securityKeys.all, "customer", customerId] as const,
  activity: (adminUserId: string, days: number) => [...securityKeys.all, "activity", adminUserId, days] as const,
  unused: (adminUserId: string) => [...securityKeys.all, "unused", adminUserId] as const,
  mfa: () => [...securityKeys.all, "mfa"] as const,
};

export const securityQueries = {
  vocabulary: () =>
    queryOptions({ queryKey: securityKeys.vocabulary(), queryFn: fetchPolicyVocabulary, staleTime: 300_000 }),
  statements: (policyId: string) =>
    queryOptions({ queryKey: securityKeys.statements(policyId), queryFn: () => getPolicyStatements(policyId) }),
  resourcePolicies: (type?: string) =>
    queryOptions({ queryKey: securityKeys.resourcePolicies(type), queryFn: () => listResourcePolicies(type) }),
  effective: (adminUserId: string) =>
    queryOptions({ queryKey: securityKeys.effective(adminUserId), queryFn: () => getEffectiveAccess(adminUserId) }),
  overview: (days = 7) => queryOptions({ queryKey: securityKeys.overview(days), queryFn: () => getSecurityOverview(days) }),
  events: (filters: SecurityEventFilters) =>
    queryOptions({ queryKey: securityKeys.events(filters), queryFn: () => listSecurityEvents(filters) }),
  findings: (days = 7) => queryOptions({ queryKey: securityKeys.findings(days), queryFn: () => listSecurityFindings(days) }),
  risky: (days = 30) => queryOptions({ queryKey: securityKeys.risky(days), queryFn: () => listRiskyCustomers(days) }),
  customer: (customerId: string) =>
    queryOptions({ queryKey: securityKeys.customer(customerId), queryFn: () => getCustomerRisk(customerId), retry: false }),
  activity: (adminUserId: string, days = 30) =>
    queryOptions({ queryKey: securityKeys.activity(adminUserId, days), queryFn: () => getAdminActivity(adminUserId, days) }),
  unused: (adminUserId: string) =>
    queryOptions({ queryKey: securityKeys.unused(adminUserId), queryFn: () => getUnusedPermissions(adminUserId) }),
  mfa: () => queryOptions({ queryKey: securityKeys.mfa(), queryFn: getMyMfa }),
};
