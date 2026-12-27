import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost } from "@/lib/api/client";

/**
 * LMS sync page (`/admin/lms-sync`): the Temporal workflows that keep B2C and the LMS in step, their
 * runs, and what was synced. Types are handwritten (like content indexing) because the surface is small.
 */

export type LmsSyncKey = "catalog" | "learners" | "delivery" | "certificate_notices";
export type LmsSyncStatus =
  | "running" | "completed" | "failed" | "canceled" | "terminated" | "continued_as_new" | "timed_out" | "unknown";

export type LmsSyncRun = {
  workflow_id: string;
  run_id: string;
  status: LmsSyncStatus;
  started_at: string | null;
  closed_at: string | null;
};

export type LmsSyncWorkflow = {
  key: LmsSyncKey;
  direction: "lms_to_b2c" | "b2c_to_lms" | "internal";
  enabled: boolean;
  schedule: { every_minutes: number | null; paused: boolean; note: string | null; next_run_at: string | null } | null;
  runs: LmsSyncRun[];
};

export type LmsSyncResource = {
  key: string;
  workflow: LmsSyncKey;
  total: number;
  waiting: number;
  problems: number;
  changed_at: string | null;
};

export type LmsSyncIssue = { issue_type: string; severity: string; total: number; first_at: string; last_at: string };

export type LmsSyncOverview = {
  temporal_available: boolean;
  workflows: LmsSyncWorkflow[];
  resources: LmsSyncResource[];
  issues: LmsSyncIssue[];
};

export type LmsSyncStep = {
  name: string;
  status: LmsSyncStatus;
  started_at: string | null;
  closed_at: string | null;
  attempts: number;
  result: Record<string, number | boolean> | null;
  error: string | null;
};
export type LmsSyncRunDetail = LmsSyncRun & { key: LmsSyncKey; steps: LmsSyncStep[]; error: string | null };

export type LmsSyncDelivery = {
  fulfillment_id: string;
  operation: "enroll" | "set_expiry" | "revoke";
  status: string;
  retry_count: number;
  updated_at: string | null;
  lms_course_id: string | null;
  expires_at: string | null;
  customer_id: string;
  product_title: string | null;
};

export type LmsSyncEvent = {
  event_id: string;
  product_id: string | null;
  product_title: string | null;
  direction: string;
  action: string;
  outcome: string;
  legacy_table: string | null;
  legacy_id: number | null;
  created_at: string;
  details: Record<string, number | boolean>;
};

export type LmsSyncRunRef = { key: LmsSyncKey; workflowId: string; runId: string };

export const getLmsSyncOverview = (): Promise<LmsSyncOverview> => apiGet("admin/lms-sync/overview");
export const listLmsSyncDeliveries = (): Promise<LmsSyncDelivery[]> => apiGet("admin/lms-sync/deliveries");
export const listLmsSyncEvents = (): Promise<LmsSyncEvent[]> => apiGet("admin/lms-sync/events");
export const getLmsSyncRun = ({ key, workflowId, runId }: LmsSyncRunRef): Promise<LmsSyncRunDetail> =>
  apiGet(`admin/lms-sync/workflows/${key}/runs/${encodeURIComponent(workflowId)}/${encodeURIComponent(runId)}`);
/** Starts a sync without waiting for its schedule. Audited; nothing starts while a run is open. */
export const runLmsSync = (key: LmsSyncKey): Promise<{ key: string }> => apiPost(`admin/lms-sync/workflows/${key}/run`);

export const lmsSyncKeys = {
  all: ["lms-sync"] as const,
  overview: () => [...lmsSyncKeys.all, "overview"] as const,
  deliveries: () => [...lmsSyncKeys.all, "deliveries"] as const,
  events: () => [...lmsSyncKeys.all, "events"] as const,
  run: (ref: LmsSyncRunRef | null) => [...lmsSyncKeys.all, "run", ref?.key, ref?.workflowId, ref?.runId] as const,
};

export const lmsSyncQueries = {
  overview: () => queryOptions({ queryKey: lmsSyncKeys.overview(), queryFn: getLmsSyncOverview }),
  deliveries: () => queryOptions({ queryKey: lmsSyncKeys.deliveries(), queryFn: listLmsSyncDeliveries }),
  events: () => queryOptions({ queryKey: lmsSyncKeys.events(), queryFn: listLmsSyncEvents }),
  run: (ref: LmsSyncRunRef | null) =>
    queryOptions({
      queryKey: lmsSyncKeys.run(ref),
      queryFn: () => getLmsSyncRun(ref as LmsSyncRunRef),
      enabled: Boolean(ref),
    }),
};
