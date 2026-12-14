import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPatch, apiPost, apiRaw } from "@/lib/api/client";
import type { RequestBody, SuccessResponse } from "@/lib/api/operation-types";
import type { AgentEvent, AgentTurn } from "./agents";
import { followTurnAt, readSse, type TurnFrame } from "./turn-stream";

/**
 * The Executive room (`/admin/executive/*`): the CEO agent, company KPIs and strategy decisions.
 *
 * KPIs are computed by the backend's KPI engine (code, never the model). The CEO proposes
 * strategies as drafts; approving, rejecting and editing them happen here, by a person. Needs
 * `admin:ai:executive` + `admin:ai:use` and `ADMIN_ORG_ENABLED` on the API (404 when off).
 */

type StrategiesOp = "admin_executive_strategies";
type StrategyOp = "admin_executive_strategy";
type MessagesOp = "admin_executive_messages";
type ObjectiveEditOp = "admin_executive_objective_update";
type SnapshotOp = "admin_executive_kpi_snapshot";
type TurnOp = "admin_executive_turn_stream";

export type Strategy = SuccessResponse<StrategiesOp>[number];
export type StrategyDetail = SuccessResponse<StrategyOp>;
export type Objective = StrategyDetail["objectives"][number];
export type OrgMessage = SuccessResponse<MessagesOp>[number];
export type ObjectiveEditInput = RequestBody<ObjectiveEditOp>;
export type KpiSnapshotResult = SuccessResponse<SnapshotOp>;
export type ExecutiveTurnInput = RequestBody<TurnOp>;

type PlansOp = "admin_executive_plans";
type PlanOp = "admin_executive_plan";
type MissionsOp = "admin_executive_missions";
type MissionOp = "admin_executive_mission";
type ReportsOp = "admin_executive_reports";
type CyclesOp = "admin_executive_cycles";
type CycleRunOp = "admin_executive_cycle_run";
type DepartmentsOp = "admin_executive_departments";
type PlanApproveOp = "admin_executive_plan_approve";

export type Plan = SuccessResponse<PlansOp>[number];
export type PlannedMission = Plan["missions"][number];
export type PlanDetail = SuccessResponse<PlanOp>;
export type Mission = SuccessResponse<MissionsOp>[number];
export type MissionDetail = SuccessResponse<MissionOp>;
export type OrgReport = SuccessResponse<ReportsOp>[number];
export type OrgCycle = SuccessResponse<CyclesOp>[number];
export type CycleKind = OrgCycle["kind"];
export type CycleRunResult = SuccessResponse<CycleRunOp>;
/** One department card: health (code-computed score), live missions, last report and agent cost. */
export type DepartmentCard = SuccessResponse<DepartmentsOp>[number];
/** Rewrites of proposed missions by position (brief / deliverable), sent with the approval. */
export type PlanEdits = NonNullable<RequestBody<PlanApproveOp>>["edits"];

type EvaluationsOp = "admin_executive_evaluations";
type MemoryOp = "admin_executive_memory";
type MemoryAddOp = "admin_executive_memory_add";

/** O4: performance scores computed by code (agents, managers, departments, the CEO). */
export type Evaluations = SuccessResponse<EvaluationsOp>;
export type Evaluation = Evaluations["evaluations"][number];
export type EvaluationDays = 7 | 30;
/** O4: what the organization remembers (decisions, instructions, policies, lessons). */
export type OrgMemoryItem = SuccessResponse<MemoryOp>[number];
export type OrgMemoryInput = RequestBody<MemoryAddOp>;
export type OrgMemoryKind = OrgMemoryItem["kind"];

export type KpiPeriod = "yesterday" | "7d" | "30d" | "90d" | "mtd";
export type Department = "revenue" | "product" | "customer" | "growth" | "trust";

/** One KPI from the engine (the endpoint returns a free-form object, typed here). */
export type KpiValue = {
  metric: string;
  label: string;
  unit: "money" | "count" | "percent" | "hours" | "score";
  direction: "up" | "down";
  department: Department;
  window: { start: string; end: string; days: number };
  value: number | null;
  source: string;
  detail?: Record<string, unknown>;
  previous?: number | null;
  change?: number | null;
  change_pct?: number | null;
  trend?: "better" | "worse" | "flat" | null;
  error?: string;
};

export type SeriesDays = 7 | 30 | 90;

/** Daily values of one trend metric, aligned with `KpiSeries.dates`. */
export type KpiSeriesItem = {
  metric: string;
  label: string;
  unit: KpiValue["unit"];
  direction: "up" | "down";
  department: Department;
  values: number[];
};

export type KpiSeries = {
  window: { start: string; end: string; days: number };
  currency: string;
  dates: string[];
  series: KpiSeriesItem[];
};

export type KpiSet = {
  window: { start: string; end: string; days: number };
  currency: string;
  values: KpiValue[];
};

export type OrgChart = {
  ceo: { key: string; title: string };
  departments: { key: Department; title: string; mission: string; specialists: string[]; kpis: string[] }[];
};

export type KpiAlert = {
  metric: string;
  kind: "ratio_above" | "drop_pct" | "above" | "below";
  rule: string;
  severity: "warning" | "serious" | "critical";
  value: number;
  baseline: number | null;
  threshold: number | null;
  window: { start: string; end: string };
};

export const executivePaths = {
  org: "admin/executive/org",
  kpis: "admin/executive/kpis",
  snapshot: "admin/executive/kpis/snapshot",
  alerts: "admin/executive/alerts",
  strategies: "admin/executive/strategies",
  strategy: "admin/executive/strategies/{strategy_id}",
  approve: "admin/executive/strategies/{strategy_id}/approve",
  reject: "admin/executive/strategies/{strategy_id}/reject",
  objective: "admin/executive/objectives/{objective_id}",
  messages: "admin/executive/messages",
  turns: "admin/executive/turns",
  turnsActive: "admin/executive/turns/active",
  turn: "admin/executive/turns/{run_id}",
  turnCancel: "admin/executive/turns/{run_id}/cancel",
  threads: "admin/executive/threads",
  thread: "admin/executive/threads/{thread_id}",
  plans: "admin/executive/plans",
  plan: "admin/executive/plans/{plan_id}",
  planApprove: "admin/executive/plans/{plan_id}/approve",
  planReject: "admin/executive/plans/{plan_id}/reject",
  planResume: "admin/executive/plans/{plan_id}/resume",
  missions: "admin/executive/missions",
  mission: "admin/executive/missions/{mission_id}",
  missionRetry: "admin/executive/missions/{mission_id}/retry",
  missionCancel: "admin/executive/missions/{mission_id}/cancel",
  departments: "admin/executive/departments",
  departmentAsk: "admin/executive/departments/{department}/ask",
  reports: "admin/executive/reports",
  cycles: "admin/executive/cycles",
  cycleRun: "admin/executive/cycles/{kind}/run",
  evaluations: "admin/executive/evaluations",
  evaluationsRefresh: "admin/executive/evaluations/refresh",
  memory: "admin/executive/memory",
  memoryArchive: "admin/executive/memory/{memory_id}/archive",
  series: "admin/executive/kpis/series",
  threadArchive: "admin/executive/threads/{thread_id}/archive",
} as const;

export const executiveKeys = {
  all: ["executive"] as const,
  org: (locale: string) => [...executiveKeys.all, "org", locale] as const,
  kpis: (period: KpiPeriod, locale: string) => [...executiveKeys.all, "kpis", period, locale] as const,
  alerts: () => [...executiveKeys.all, "alerts"] as const,
  strategies: () => [...executiveKeys.all, "strategies"] as const,
  strategy: (id: string) => [...executiveKeys.all, "strategy", id] as const,
  messages: () => [...executiveKeys.all, "messages"] as const,
  threads: () => [...executiveKeys.all, "threads"] as const,
  series: (days: SeriesDays, locale: string) => [...executiveKeys.all, "series", days, locale] as const,
  thread: (id: string) => [...executiveKeys.all, "thread", id] as const,
  plans: (strategyId: string) => [...executiveKeys.all, "plans", strategyId] as const,
  plan: (id: string) => [...executiveKeys.all, "plan", id] as const,
  reviews: () => [...executiveKeys.all, "missions", "review"] as const,
  mission: (id: string) => [...executiveKeys.all, "mission", id] as const,
  reports: () => [...executiveKeys.all, "reports"] as const,
  cycles: () => [...executiveKeys.all, "cycles"] as const,
  departments: () => [...executiveKeys.all, "departments"] as const,
  evaluations: (days: EvaluationDays) => [...executiveKeys.all, "evaluations", days] as const,
  memory: (scope: string, kind: string) => [...executiveKeys.all, "memory", scope, kind] as const,
};

/** Poll while the organization is working: missions run in the background for minutes. */
const WORKING_POLL_MS = 10_000;

export const executiveQueries = {
  org: (locale: "ar" | "en") =>
    queryOptions({
      queryKey: executiveKeys.org(locale),
      queryFn: () => apiGet<OrgChart>(executivePaths.org, { query: { locale } }),
      staleTime: 30 * 60_000,
      // 404 = the room is switched off on the API, 403 = no permission: don't retry.
      retry: false,
    }),
  kpis: (period: KpiPeriod, locale: "ar" | "en") =>
    queryOptions({
      queryKey: executiveKeys.kpis(period, locale),
      queryFn: () => apiGet<KpiSet>(executivePaths.kpis, { query: { period, locale, compare: true } }),
      staleTime: 5 * 60_000,
    }),
  alerts: () =>
    queryOptions({
      queryKey: executiveKeys.alerts(),
      queryFn: () => apiGet<{ window: { start: string; end: string }; alerts: KpiAlert[] }>(executivePaths.alerts),
      staleTime: 5 * 60_000,
    }),
  strategies: () =>
    queryOptions({
      queryKey: executiveKeys.strategies(),
      queryFn: () => apiGet<Strategy[]>(executivePaths.strategies, { query: { limit: 20 } }),
    }),
  strategy: (id: string) =>
    queryOptions({
      queryKey: executiveKeys.strategy(id),
      queryFn: () => apiGet<StrategyDetail>(executivePaths.strategy, { path: { strategy_id: id } }),
    }),
  messages: () =>
    queryOptions({
      queryKey: executiveKeys.messages(),
      queryFn: () => apiGet<OrgMessage[]>(executivePaths.messages, { query: { limit: 30 } }),
    }),
  /** Per-day values of the trend metrics for `2 × days` days (each period has one to compare with). */
  series: (days: SeriesDays, locale: "ar" | "en") =>
    queryOptions({
      queryKey: executiveKeys.series(days, locale),
      queryFn: () => apiGet<KpiSeries>(executivePaths.series, { query: { days, locale } }),
      staleTime: 10 * 60_000,
    }),
  threads: () =>
    queryOptions({
      queryKey: executiveKeys.threads(),
      queryFn: () => apiGet<SuccessResponse<"admin_executive_threads">>(executivePaths.threads, { query: { limit: 30 } }),
    }),
  thread: (id: string) =>
    queryOptions({
      queryKey: executiveKeys.thread(id),
      queryFn: () => apiGet<SuccessResponse<"admin_executive_thread">>(executivePaths.thread, { path: { thread_id: id } }),
    }),
};

export const missionQueries = {
  plans: (strategyId: string) =>
    queryOptions({
      queryKey: executiveKeys.plans(strategyId),
      queryFn: () => apiGet<Plan[]>(executivePaths.plans, { query: { strategy_id: strategyId, limit: 10 } }),
    }),
  plan: (id: string) =>
    queryOptions({
      queryKey: executiveKeys.plan(id),
      queryFn: () => apiGet<PlanDetail>(executivePaths.plan, { path: { plan_id: id } }),
      refetchInterval: (query) => (query.state.data?.running ? WORKING_POLL_MS : false),
    }),
  reviews: () =>
    queryOptions({
      queryKey: executiveKeys.reviews(),
      queryFn: () => apiGet<Mission[]>(executivePaths.missions, { query: { kind: "review", limit: 60 } }),
      refetchInterval: (query) =>
        (query.state.data ?? []).some((m) => m.status === "queued" || m.status === "running") ? WORKING_POLL_MS : false,
    }),
  mission: (id: string) =>
    queryOptions({
      queryKey: executiveKeys.mission(id),
      queryFn: () => apiGet<MissionDetail>(executivePaths.mission, { path: { mission_id: id } }),
      refetchInterval: (query) => {
        const data = query.state.data;
        const busy = [data?.mission, ...(data?.children ?? [])].some((m) => m && (m.status === "queued" || m.status === "running"));
        return busy ? WORKING_POLL_MS : false;
      },
    }),
  reports: () =>
    queryOptions({
      queryKey: executiveKeys.reports(),
      queryFn: () => apiGet<OrgReport[]>(executivePaths.reports, { query: { limit: 20 } }),
      refetchInterval: 60_000,
    }),
  cycles: () =>
    queryOptions({
      queryKey: executiveKeys.cycles(),
      queryFn: () => apiGet<OrgCycle[]>(executivePaths.cycles),
      refetchInterval: 60_000,
    }),
  departments: () =>
    queryOptions({
      queryKey: executiveKeys.departments(),
      queryFn: () => apiGet<DepartmentCard[]>(executivePaths.departments, { query: { days: 30 } }),
      refetchInterval: (query) =>
        (query.state.data ?? []).some((d) => d.active_missions.length > 0) ? WORKING_POLL_MS : 60_000,
    }),
};

export const performanceQueries = {
  evaluations: (days: EvaluationDays) =>
    queryOptions({
      queryKey: executiveKeys.evaluations(days),
      queryFn: () => apiGet<Evaluations>(executivePaths.evaluations, { query: { days } }),
    }),
  memory: (scope: string, kind: string) =>
    queryOptions({
      queryKey: executiveKeys.memory(scope, kind),
      queryFn: () =>
        apiGet<OrgMemoryItem[]>(executivePaths.memory, {
          query: { limit: 100, ...(scope ? { scope } : {}), ...(kind ? { kind } : {}) },
        }),
    }),
};

/** Compute the evaluations of the last 7 or 30 complete days now (code only, no model call). */
export function refreshEvaluations(days: EvaluationDays): Promise<Evaluations> {
  return apiPost<Evaluations>(executivePaths.evaluationsRefresh, { body: { days } });
}

/** A standing instruction or policy the CEO (and a department's manager) reads in every turn. */
export function addMemory(input: OrgMemoryInput): Promise<OrgMemoryItem> {
  return apiPost<OrgMemoryItem>(executivePaths.memory, { body: input });
}

/** The agents stop reading the item; nothing is deleted. */
export function archiveMemory(id: string): Promise<OrgMemoryItem> {
  return apiPost<OrgMemoryItem>(executivePaths.memoryArchive, { path: { memory_id: id } });
}

/** Hide a conversation with the CEO from the history (kept on record). */
export function archiveExecutiveThread(id: string): Promise<void> {
  return apiPost<void>(executivePaths.threadArchive, { path: { thread_id: id } });
}

/** Run an operating cycle now (once per period: a cycle that already reported does nothing). */
export function runCycle(kind: CycleKind): Promise<CycleRunResult> {
  return apiPost<CycleRunResult>(executivePaths.cycleRun, { path: { kind } });
}

export function approvePlan(id: string, removed: number[], reason?: string, edits?: PlanEdits): Promise<PlanDetail> {
  return apiPost<PlanDetail>(executivePaths.planApprove, {
    path: { plan_id: id },
    body: { removed, ...(reason ? { reason } : {}), ...(edits && Object.keys(edits).length ? { edits } : {}) },
  });
}

export function rejectPlan(id: string, reason: string): Promise<PlanDetail> {
  return apiPost<PlanDetail>(executivePaths.planReject, { path: { plan_id: id }, body: { reason } });
}

export function resumePlan(id: string): Promise<PlanDetail> {
  return apiPost<PlanDetail>(executivePaths.planResume, { path: { plan_id: id } });
}

export function retryMission(id: string): Promise<Mission> {
  return apiPost<Mission>(executivePaths.missionRetry, { path: { mission_id: id } });
}

/** Stop a queued/running/blocked mission and its open tasks; proposals it made stay in the queue. */
export function cancelMission(id: string, reason?: string): Promise<Mission> {
  return apiPost<Mission>(executivePaths.missionCancel, { path: { mission_id: id }, body: reason ? { reason } : {} });
}

/** Ask a department directly: a read-only review whose report lands in Reports and the inbox. */
export function askDepartment(department: string, question: string): Promise<Mission> {
  return apiPost<Mission>(executivePaths.departmentAsk, { path: { department }, body: { question } });
}

export function approveStrategy(id: string, reason?: string): Promise<StrategyDetail> {
  return apiPost<StrategyDetail>(executivePaths.approve, { path: { strategy_id: id }, ...(reason ? { body: { reason } } : {}) });
}

export function rejectStrategy(id: string, reason: string): Promise<StrategyDetail> {
  return apiPost<StrategyDetail>(executivePaths.reject, { path: { strategy_id: id }, body: { reason } });
}

export function editObjective(id: string, input: ObjectiveEditInput): Promise<Objective> {
  return apiPatch<Objective>(executivePaths.objective, { path: { objective_id: id }, body: input });
}

export function takeKpiSnapshot(): Promise<KpiSnapshotResult> {
  return apiPost<KpiSnapshotResult>(executivePaths.snapshot);
}

/** One message to the CEO, streamed with the same events as the copilot (durable: it outlives the stream). */
export async function streamExecutiveTurn(
  input: ExecutiveTurnInput,
  onFrame: (frame: TurnFrame<AgentEvent>) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await apiRaw("POST", executivePaths.turns, { body: input, signal, headers: { Accept: "text/event-stream" } });
  await readSse<AgentEvent>(response, onFrame);
}

/** Follow a CEO turn's events (from the start, or after an event id). */
export const followExecutiveTurn = followTurnAt<AgentEvent>("admin/executive");

export function executiveTurn(runId: string): Promise<AgentTurn> {
  return apiGet<AgentTurn>(executivePaths.turn, { path: { run_id: runId } });
}

export function activeExecutiveTurns(threadId?: string | null): Promise<AgentTurn[]> {
  return apiGet<AgentTurn[]>(executivePaths.turnsActive, { query: threadId ? { thread_id: threadId } : undefined });
}

export function cancelExecutiveTurn(runId: string): Promise<AgentTurn> {
  return apiPost<AgentTurn>(executivePaths.turnCancel, { path: { run_id: runId } });
}
