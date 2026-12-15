import { queryOptions } from "@tanstack/react-query";

import { apiGet } from "@/lib/api/client";

/**
 * Observability (`/admin/observability`): the full event history in ClickHouse (behavior, sign-ins,
 * admin audit, security) plus traces and logs read from Grafana Cloud (Tempo, Loki, Faro).
 * Types are handwritten: the backend answers plain dicts, and the surface is read-only.
 *
 * A 503 means the event store (or Grafana) is unreachable; the pages say so and point to the
 * SQL-backed pages, which keep the last 15 days.
 */

export type ObsTimelineKind = "behavior" | "auth" | "audit" | "security";

export type ObsTimelineItem = {
  ts: string;
  kind: ObsTimelineKind;
  type: string;
  summary: string;
  request_id: string;
  trace_id: string;
  ref: string;
  detail: Record<string, unknown>;
};

export type ObsTimelinePage = { items: ObsTimelineItem[]; next_before: string | null };

export type CustomerSession = {
  session: string;
  started_at: string;
  ended_at: string;
  events: number;
  pages: number;
  top_paths: string[];
  device: string;
  country: string;
  locale: string;
  commerce_events: number;
  errors: number;
};

export type CustomerActivitySummary = {
  customer_id: string;
  days: number;
  behavior: {
    events: number;
    last_seen: string | null;
    first_seen: string | null;
    sessions: number;
    active_days: number;
    devices: string[];
    countries: string[];
    top_events: string[];
    top_paths: string[];
  };
  auth: { events: number; last_sign_in: string | null; failures: number };
  security: { events: number; serious: number; kinds: string[] };
  admin_changes: { changes: number; last_change: string | null };
};

export type BehaviorEventRow = {
  ts: string;
  event_type: string;
  entity_type: string;
  session_id: string;
  path: string;
  referrer: string;
  source: string;
  status_code: number;
  duration_ms: number;
  request_id: string;
  trace_id: string;
  metadata: Record<string, unknown>;
  customer_id: string | null;
  product_id: string | null;
};

export type AuditVia = "human" | "agent" | "mcp";

export type ObsAuditRow = {
  id: string;
  ts: string;
  actor_type: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  via: AuditVia | string;
  request_id: string;
  method: string;
  path: string;
  status_code: number;
  duration_ms: number;
  has_changes?: number;
  /** Added from SQL for admin actors. */
  actor_name?: string | null;
  actor_email?: string | null;
};

export type ObsAuditEntry = ObsAuditRow & {
  before_state: unknown;
  after_state: unknown;
  ip_hash: string;
  fingerprint_hash: string;
};

export type ObsAuditPage = { items: ObsAuditRow[]; total: number; limit: number; offset: number };

export type ObsAuditParams = {
  actor_id?: string;
  actor_type?: string;
  via?: AuditVia;
  action?: string;
  entity_type?: string;
  entity_id?: string;
  request_id?: string;
  method?: string;
  status?: "success" | "failed";
  q?: string;
  days?: number;
  start?: string;
  end?: string;
  limit?: number;
  offset?: number;
};

export type StaffActivityRow = {
  actor_id: string | null;
  actor_type: string;
  actions: number;
  writes: number;
  sensitive_reads: number;
  exports: number;
  failed: number;
  by_ai: number;
  off_hours: number;
  active_days: number;
  last_action: string;
  top_actions: string[];
  denied: number;
  denied_kinds: string[];
  actor_name?: string | null;
  actor_email?: string | null;
};

export type StaffActivity = {
  days: number;
  staff: StaffActivityRow[];
  daily: { day: string; actions: number; by_ai: number; failed: number }[];
};

export type TraceSummary = {
  trace_id: string;
  root: string | null;
  service: string | null;
  duration_ms: number;
  span_count: number;
  errors: { name: string; service: string; message: string | null }[];
  slowest: { name: string; service: string; duration_ms: number }[];
};

export type TraceSpan = {
  span_id: string;
  parent_id: string | null;
  name: string;
  service: string;
  start_ms: number;
  duration_ms: number;
  status: string;
  attributes: Record<string, unknown>;
};

export type TraceDetail = { summary: TraceSummary; spans: TraceSpan[]; grafana_url: string | null };

export type TraceHit = {
  trace_id: string;
  root: string | null;
  service: string | null;
  started_at: number;
  duration_ms: number | null;
};

export type LogLine = { ts_ms: number; service: string | null; level: string | null; line: string };

export type RequestLookup = {
  request_id: string;
  audit: ObsAuditRow[];
  security: Record<string, unknown>[];
  behavior: BehaviorEventRow[];
  trace: TraceSummary | null;
  trace_ids: string[];
  logs: LogLine[];
  grafana: string | null;
};

export type MirrorCursor = {
  stream: string;
  watermark_at: string | null;
  rows_mirrored: number;
  last_run_at: string | null;
  last_error: string | null;
  lag_seconds: number | null;
};

export type ObsHealth = {
  clickhouse: { enabled: boolean; reachable: boolean };
  tables: { t: string; rows: number; latest: string | null }[];
  mirror: MirrorCursor[];
  queued_in_this_process: Record<string, number>;
  behavior_sql_write: boolean;
  grafana: { configured: boolean; stack_url: string | null };
};

type Configured<T> = { items: T[]; configured?: boolean };

const base = "/api/v1/admin/observability";
const enc = encodeURIComponent;

export const observabilityPaths = {
  timeline: (customerId: string) => `${base}/customers/${enc(customerId)}/timeline`,
  sessions: (customerId: string) => `${base}/customers/${enc(customerId)}/sessions`,
  summary: (customerId: string) => `${base}/customers/${enc(customerId)}/summary`,
  frontendErrors: (customerId: string) => `${base}/customers/${enc(customerId)}/frontend-errors`,
  events: `${base}/events`,
  audit: `${base}/audit`,
  auditEntry: (id: string) => `${base}/audit/${enc(id)}`,
  staff: `${base}/audit/staff`,
  resource: (entityType: string, entityId: string) => `${base}/audit/resources/${enc(entityType)}/${enc(entityId)}`,
  request: (requestId: string) => `${base}/requests/${enc(requestId)}`,
  trace: (traceId: string) => `${base}/traces/${enc(traceId)}`,
  traces: `${base}/traces`,
  logs: `${base}/logs`,
  health: `${base}/health`,
} as const;

export const getObsCustomerTimeline = (
  customerId: string,
  params: { kinds?: ObsTimelineKind[]; days?: number; before?: string; limit?: number } = {},
): Promise<ObsTimelinePage> => apiGet(observabilityPaths.timeline(customerId), { query: params });

export const getCustomerSessions = (customerId: string, days = 30): Promise<{ items: CustomerSession[] }> =>
  apiGet(observabilityPaths.sessions(customerId), { query: { days } });

export const getCustomerActivitySummary = (customerId: string, days = 30): Promise<CustomerActivitySummary> =>
  apiGet(observabilityPaths.summary(customerId), { query: { days } });

export const getCustomerFrontendErrors = (customerId: string, days = 7): Promise<Configured<LogLine>> =>
  apiGet(observabilityPaths.frontendErrors(customerId), { query: { days } });

export const searchObsAudit = (params: ObsAuditParams = {}): Promise<ObsAuditPage> =>
  apiGet(observabilityPaths.audit, { query: params });

export const getObsAuditEntry = (id: string): Promise<ObsAuditEntry> => apiGet(observabilityPaths.auditEntry(id));

export const getStaffActivity = (params: { days?: number; actor_id?: string; limit?: number } = {}): Promise<StaffActivity> =>
  apiGet(observabilityPaths.staff, { query: params });

export const getResourceHistory = (entityType: string, entityId: string): Promise<{ items: ObsAuditRow[] }> =>
  apiGet(observabilityPaths.resource(entityType, entityId));

export const lookupRequest = (requestId: string): Promise<RequestLookup> => apiGet(observabilityPaths.request(requestId));

export const getTrace = (traceId: string): Promise<TraceDetail> => apiGet(observabilityPaths.trace(traceId));

export const findTraces = (params: { request_id?: string; customer_id?: string; errors_only?: boolean; hours?: number }): Promise<Configured<TraceHit>> =>
  apiGet(observabilityPaths.traces, { query: params });

export const getLogs = (params: { request_id?: string; trace_id?: string; customer_id?: string; errors_only?: boolean; hours?: number; limit?: number }): Promise<Configured<LogLine>> =>
  apiGet(observabilityPaths.logs, { query: params });

export const getObsHealth = (): Promise<ObsHealth> => apiGet(observabilityPaths.health);

export const observabilityKeys = {
  all: ["observability"] as const,
  timeline: (customerId: string, kinds: ObsTimelineKind[], days: number) =>
    ["observability", "timeline", customerId, kinds.join(","), days] as const,
  sessions: (customerId: string, days: number) => ["observability", "sessions", customerId, days] as const,
  summary: (customerId: string, days: number) => ["observability", "summary", customerId, days] as const,
  frontendErrors: (customerId: string) => ["observability", "frontend-errors", customerId] as const,
  audit: (params: ObsAuditParams) => ["observability", "audit", params] as const,
  auditEntry: (id: string) => ["observability", "audit-entry", id] as const,
  staff: (days: number, actorId?: string) => ["observability", "staff", days, actorId ?? ""] as const,
  resource: (entityType: string, entityId: string) => ["observability", "resource", entityType, entityId] as const,
  request: (requestId: string) => ["observability", "request", requestId] as const,
  trace: (traceId: string) => ["observability", "trace", traceId] as const,
  health: ["observability", "health"] as const,
  traceLogs: (traceId: string) => ["observability", "trace-logs", traceId] as const,
};

// Event history does not change under the reader; avoid refetching on every focus.
const STALE = 60_000;

export const observabilityQueries = {
  sessions: (customerId: string, days = 30) =>
    queryOptions({ queryKey: observabilityKeys.sessions(customerId, days), queryFn: () => getCustomerSessions(customerId, days), staleTime: STALE }),
  summary: (customerId: string, days = 30) =>
    queryOptions({ queryKey: observabilityKeys.summary(customerId, days), queryFn: () => getCustomerActivitySummary(customerId, days), staleTime: STALE }),
  frontendErrors: (customerId: string) =>
    queryOptions({ queryKey: observabilityKeys.frontendErrors(customerId), queryFn: () => getCustomerFrontendErrors(customerId), staleTime: STALE }),
  audit: (params: ObsAuditParams) =>
    queryOptions({ queryKey: observabilityKeys.audit(params), queryFn: () => searchObsAudit(params), staleTime: STALE }),
  auditEntry: (id: string) =>
    queryOptions({ queryKey: observabilityKeys.auditEntry(id), queryFn: () => getObsAuditEntry(id), staleTime: STALE }),
  staff: (days: number, actorId?: string) =>
    queryOptions({ queryKey: observabilityKeys.staff(days, actorId), queryFn: () => getStaffActivity({ days, actor_id: actorId }), staleTime: STALE }),
  resource: (entityType: string, entityId: string) =>
    queryOptions({ queryKey: observabilityKeys.resource(entityType, entityId), queryFn: () => getResourceHistory(entityType, entityId), staleTime: STALE }),
  request: (requestId: string) =>
    queryOptions({ queryKey: observabilityKeys.request(requestId), queryFn: () => lookupRequest(requestId), staleTime: STALE }),
  trace: (traceId: string) =>
    queryOptions({ queryKey: observabilityKeys.trace(traceId), queryFn: () => getTrace(traceId), staleTime: STALE }),
  traceLogs: (traceId: string) =>
    queryOptions({ queryKey: observabilityKeys.traceLogs(traceId), queryFn: () => getLogs({ trace_id: traceId, hours: 168 }), staleTime: STALE }),
  health: () => queryOptions({ queryKey: observabilityKeys.health, queryFn: getObsHealth, refetchInterval: 30_000 }),
};
