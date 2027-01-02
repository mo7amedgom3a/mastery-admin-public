import { queryOptions } from "@tanstack/react-query";

import type { AgentFormField } from "@/lib/api/agents/agents";
import { apiGet, apiPost } from "@/lib/api/client";

/**
 * Background lab builds (`/admin/agents/lab-builds`): the labs agent builds a whole lab in a durable
 * workflow (engine, people, lab, scenarios, check, review request) while staff follow its timeline, answer
 * its questions and cancel it. Started from the copilot (`labs_build_start`) or from a written brief here.
 * Needs the agents scopes plus admin:labs:read (answer / cancel / start: admin:labs:write).
 * Typed by hand (the route is newer than openapi.json).
 */

export type LabBuildStatus = "queued" | "running" | "needs_input" | "waiting_review" | "succeeded" | "failed" | "cancelled";
export type LabBuildPhase = "design" | "engine" | "personas" | "build" | "verify" | "review" | "done";

export type LabBuildChangeRequest = {
  change_request_id: string;
  target_type: "lab" | "engine" | string;
  target_id?: string | null;
  status: string;
  note?: string | null;
};

export type LabBuildIssue = { path?: string; message?: string };

export type LabBuild = {
  build_id: string;
  number: number;
  title: string;
  status: LabBuildStatus;
  phase: LabBuildPhase | string;
  progress: number;
  rounds: number;
  admin_id: string;
  thread_id?: string | null;
  lab_id?: string | null;
  engine_id?: string | null;
  change_requests: LabBuildChangeRequest[];
  question?: string | null;
  /** `agent`: the agent's own words. The others are asked by the build itself and worded by the page. */
  question_kind?: "agent" | "no_lab" | "check_errors" | "no_change_request" | null;
  /** The agent's questions as a form; `question` says the same in words. */
  question_form?: { intro: string; fields: AgentFormField[] } | null;
  answer?: string | null;
  summary?: string | null;
  error?: string | null;
  runner?: string | null;
  brief?: string | null;
  last_check?: { ok?: boolean; errors?: LabBuildIssue[]; warnings?: number } | null;
  created_at: string;
  updated_at: string;
  started_at?: string | null;
  finished_at?: string | null;
};

export type LabBuildEvent = {
  event_id: number;
  kind: "status" | "phase" | "step" | "question" | "answer" | "check" | "error" | "note";
  phase?: string | null;
  message: string;
  data: Record<string, unknown>;
  created_at?: string | null;
};

export type LabBuildList = { items: LabBuild[]; total: number };
export type LabBuildDetail = { build: LabBuild; events: LabBuildEvent[] };
export type LabBuildListParams = { status?: LabBuildStatus; active?: boolean; mine?: boolean; limit?: number; offset?: number };
export type LabBuildStart = { title: string; brief: string; locale?: "ar" | "en" };

const base = "admin/agents/lab-builds";

/** Builds still working or waiting for people: the pages poll while one is. */
export const LAB_BUILD_ACTIVE: readonly LabBuildStatus[] = ["queued", "running", "needs_input", "waiting_review"];

export const labBuildKeys = {
  all: ["lab-builds"] as const,
  list: (params: LabBuildListParams) => ["lab-builds", "list", params] as const,
  detail: (buildId: string) => ["lab-builds", "detail", buildId] as const,
};

export const labBuildQueries = {
  list: (params: LabBuildListParams = {}) =>
    queryOptions({
      queryKey: labBuildKeys.list(params),
      queryFn: () => apiGet<LabBuildList>(base, { query: params }),
      refetchInterval: (query) => (query.state.data?.items.some((item) => LAB_BUILD_ACTIVE.includes(item.status)) ? 10_000 : false),
    }),
  detail: (buildId: string) =>
    queryOptions({
      queryKey: labBuildKeys.detail(buildId),
      queryFn: () => apiGet<LabBuildDetail>(`${base}/{build_id}`, { path: { build_id: buildId } }),
      refetchInterval: (query) => {
        const status = query.state.data?.build.status;
        if (!status || !LAB_BUILD_ACTIVE.includes(status)) return false;
        return status === "running" || status === "queued" ? 4_000 : 20_000;
      },
    }),
};

export function startLabBuild(body: LabBuildStart): Promise<LabBuild> {
  return apiPost<LabBuild>(base, { body });
}

export function answerLabBuild(buildId: string, answer: string): Promise<LabBuild> {
  return apiPost<LabBuild>(`${base}/{build_id}/answer`, { path: { build_id: buildId }, body: { answer } });
}

export function cancelLabBuild(buildId: string): Promise<LabBuild> {
  return apiPost<LabBuild>(`${base}/{build_id}/cancel`, { path: { build_id: buildId } });
}
