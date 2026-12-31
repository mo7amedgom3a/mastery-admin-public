import { queryOptions } from "@tanstack/react-query";

import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api/client";
import type { CampaignMessage } from "@/lib/api/emails/campaigns";
import type { WaValues } from "@/lib/api/whatsapp";

/**
 * «الأتمتة» (`/admin/sales-flow`): customer tags, the sales pipeline, and the automations that run on them.
 * Automatic tags follow the customer's orders; the team's own are given and taken by hand or by an automation.
 */

export type FlowColor = "neutral" | "info" | "success" | "warning" | "danger";

export type FlowTag = {
  tag_id: string;
  /** Set on automatic tags only. */
  code: string | null;
  name: string;
  description: string | null;
  color: FlowColor;
  kind: "system" | "manual";
  customers: number;
};

export type FlowStage = {
  stage_id: string;
  code: string | null;
  name: string;
  color: FlowColor;
  kind: "open" | "won" | "lost";
  position: number;
  customers: number;
};

export type CustomerTag = Pick<FlowTag, "tag_id" | "code" | "name" | "color" | "kind"> & { source: "system" | "staff" | "workflow"; added_at: string };

export type FlowCustomer = {
  customer_id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  whatsapp: string | null;
  stage_id: string | null;
  moved_at: string | null;
  at: string | null;
  tags: CustomerTag[];
  /** Their newest order that is still unpaid. */
  order: { order_id: string; title: string | null; amount: number; currency_code: string; usd_rate?: number | null; status: string } | null;
};

export type FlowEvent = {
  kind: "tag_added" | "tag_removed" | "moved" | "step_sent" | "step_skipped" | "step_done";
  at: string;
  /** The tag, the stage moved to (null = off the board), or the automation. */
  name: string | null;
  /** The tag's source, the stage before, or the step's action. */
  detail: string | null;
  reason: string | null;
  actor: string | null;
  actor_name: string | null;
};

export type CustomerFlow = { customer_id: string; stage_id: string | null; moved_at: string | null; tags: CustomerTag[]; history: FlowEvent[] };

export type FlowAction = "email" | "whatsapp" | "add_tag" | "remove_tag" | "move_stage";

export type FlowStep = {
  /** Counted from the step before it; from the tag or the move for the first one. */
  wait_hours: number;
  action: FlowAction;
  message?: CampaignMessage;
  template_name?: string;
  language?: string;
  values?: WaValues;
  tag_id?: string;
  stage_id?: string;
};

export type WorkflowInput = {
  name: string;
  trigger_kind: "tag" | "stage";
  trigger_id: string;
  steps: FlowStep[];
  stop_on_purchase: boolean;
  repeat_days: number;
};

export type Workflow = WorkflowInput & {
  workflow_id: string;
  status: "draft" | "active" | "paused" | "archived";
  revision: number;
  updated_at: string;
  /** What must be fixed before it can be turned on. */
  problems: string[];
  results: { customers: number; running: number; written: number; bought: number };
  /** Customers who would enter at once if it were turned on for everyone (only on the single read). */
  waiting?: number;
};

export type WorkflowStarter = { key: string; name: string; description: string; tag_id: string; steps: FlowStep[] };
export type WorkflowList = { items: Workflow[]; starters: WorkflowStarter[]; placeholders: Record<string, string> };

export type WorkflowRun = {
  run_id: string;
  customer_id: string;
  full_name: string | null;
  email: string;
  status: "running" | "done" | "stopped" | "failed";
  reason: string | null;
  step_index: number;
  messages_sent: number;
  due_at: string | null;
  started_at: string;
  ended_at: string | null;
  last_action: FlowAction | null;
  last_status: "sent" | "skipped" | "done" | null;
  last_reason: string | null;
};

type Page<T> = { items: T[]; total: number; limit: number; offset: number };
export type FlowCustomerParams = { tag_id?: string; stage_id?: string; q?: string; limit?: number; offset?: number };
export type FlowLabelInput = { name: string; color: FlowColor };
export type FlowTagInput = FlowLabelInput & { description: string | null };

const base = "admin/sales-flow";

export const flowKeys = {
  all: ["sales", "flow"] as const,
  tags: () => [...flowKeys.all, "tags"] as const,
  stages: () => [...flowKeys.all, "stages"] as const,
  customers: () => [...flowKeys.all, "customers"] as const,
  customer: (id: string) => [...flowKeys.all, "customer", id] as const,
  workflows: () => [...flowKeys.all, "workflows"] as const,
  workflow: (id: string) => [...flowKeys.all, "workflow", id] as const,
  runs: (id: string) => [...flowKeys.all, "runs", id] as const,
};

export const flowQueries = {
  tags: () => queryOptions({ queryKey: flowKeys.tags(), queryFn: () => apiGet<{ items: FlowTag[] }>(`${base}/tags`) }),
  stages: () => queryOptions({ queryKey: flowKeys.stages(), queryFn: () => apiGet<{ items: FlowStage[] }>(`${base}/stages`) }),
  customer: (id: string) =>
    queryOptions({ queryKey: flowKeys.customer(id), queryFn: () => apiGet<CustomerFlow>(`${base}/customers/{id}`, { path: { id } }) }),
  workflows: () => queryOptions({ queryKey: flowKeys.workflows(), queryFn: () => apiGet<WorkflowList>(`${base}/workflows`) }),
  workflow: (id: string) =>
    queryOptions({ queryKey: flowKeys.workflow(id), queryFn: () => apiGet<Workflow>(`${base}/workflows/{id}`, { path: { id } }), staleTime: 0 }),
};

export const listFlowCustomers = (params: FlowCustomerParams) => apiGet<Page<FlowCustomer>>(`${base}/customers`, { query: params });
export const moveCustomer = (id: string, stage_id: string | null) => apiPut<CustomerFlow>(`${base}/customers/{id}/stage`, { path: { id }, body: { stage_id } });
export const tagCustomer = (id: string, tag_id: string) => apiPost<CustomerFlow>(`${base}/customers/{id}/tags`, { path: { id }, body: { tag_id } });
export const untagCustomer = (id: string, tag_id: string) => apiDelete<CustomerFlow>(`${base}/customers/{id}/tags/{tag_id}`, { path: { id, tag_id } });

export const createFlowTag = (body: FlowTagInput) => apiPost<FlowTag>(`${base}/tags`, { body });
export const updateFlowTag = (id: string, body: FlowTagInput) => apiPut<FlowTag>(`${base}/tags/{id}`, { path: { id }, body });
export const deleteFlowTag = (id: string) => apiDelete<{ deleted: boolean }>(`${base}/tags/{id}`, { path: { id } });

export const createStage = (body: FlowLabelInput) => apiPost<FlowStage>(`${base}/stages`, { body });
export const updateStage = (id: string, body: FlowLabelInput) => apiPut<FlowStage>(`${base}/stages/{id}`, { path: { id }, body });
export const orderStages = (stage_ids: string[]) => apiPut<{ items: FlowStage[] }>(`${base}/stages/order`, { body: { stage_ids } });
export const deleteStage = (id: string) => apiDelete<{ deleted: boolean }>(`${base}/stages/{id}`, { path: { id } });

export const createWorkflow = (body: WorkflowInput) => apiPost<Workflow>(`${base}/workflows`, { body });
export const saveWorkflow = (id: string, body: WorkflowInput & { revision: number }) => apiPut<Workflow>(`${base}/workflows/{id}`, { path: { id }, body });
export const setWorkflowStatus = (id: string, body: { status: "active" | "paused" | "archived"; revision: number; everyone?: boolean }) =>
  apiPost<Workflow>(`${base}/workflows/{id}/status`, { path: { id }, body });
export const listWorkflowRuns = (id: string, query: { limit: number; offset: number }) => apiGet<Page<WorkflowRun>>(`${base}/workflows/{id}/runs`, { path: { id }, query });
