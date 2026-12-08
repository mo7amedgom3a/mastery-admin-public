import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost, apiRaw } from "@/lib/api/client";
import type { QueryParams, RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/**
 * Operations agents (`/admin/agents/*`): the copilot panel's backend.
 *
 * Specialists act as the signed-in admin, never beyond their scopes, through the admin MCP toolkit.
 * Publish / destructive / finance tools never run from the agent: they come back as proposals the
 * admin approves here; approving re-runs the dry run and executes only when the preview is unchanged
 * (`changed` = review the new preview and approve again). Needs `admin:ai:agents` + `admin:ai:use`
 * and `ADMIN_AGENTS_ENABLED` on the API (404 when off).
 */

type SpecialistsOp = "admin_agents_specialists";
type ThreadsOp = "admin_agents_threads";
type ThreadOp = "admin_agents_thread";
type ActionsOp = "admin_agents_actions";
type ApproveOp = "admin_agents_action_approve";
type RejectOp = "admin_agents_action_reject";
type TurnOp = "admin_agents_turn_stream";

export type AgentSpecialist = SuccessResponse<SpecialistsOp>[number];
export type AgentThread = SuccessResponse<ThreadsOp>[number];
export type AgentThreadDetail = SuccessResponse<ThreadOp>;
export type AgentRun = AgentThreadDetail["runs"][number];
export type AgentAction = SuccessResponse<ActionsOp>[number];
export type AgentDecision = SuccessResponse<ApproveOp>;
export type AgentRejectInput = RequestBody<RejectOp>;
export type AgentTurnInput = RequestBody<TurnOp>;
export type AgentActionStatus = AgentAction["status"] | "all";
export type AgentActionsQuery = QueryParams<ActionsOp>;

export const agentPaths = {
  specialists: "admin/agents/specialists",
  threads: "admin/agents/threads",
  thread: "admin/agents/threads/{thread_id}",
  archive: "admin/agents/threads/{thread_id}/archive",
  turns: "admin/agents/turns",
  actions: "admin/agents/actions",
  approve: "admin/agents/actions/{action_id}/approve",
  reject: "admin/agents/actions/{action_id}/reject",
} as const;

export const agentKeys = {
  all: ["agents"] as const,
  specialists: (locale: string) => [...agentKeys.all, "specialists", locale] as const,
  threads: () => [...agentKeys.all, "threads"] as const,
  thread: (threadId: string) => [...agentKeys.all, "thread", threadId] as const,
  actions: (query: AgentActionsQuery = {}) => [...agentKeys.all, "actions", query] as const,
};

export const agentQueries = {
  specialists: (locale: "ar" | "en") =>
    queryOptions({
      queryKey: agentKeys.specialists(locale),
      queryFn: () => apiGet<AgentSpecialist[]>(agentPaths.specialists, { query: { locale } }),
      staleTime: 10 * 60_000,
      // 404 = agents switched off on the API, 403 = no permission: hide the panel, don't retry.
      retry: false,
    }),
  /** The admin's conversations; with `specialist`, only that agent's (its own chat history). */
  threads: (specialist?: string | null) =>
    queryOptions({
      queryKey: [...agentKeys.threads(), specialist ?? "all"] as const,
      queryFn: () =>
        apiGet<AgentThread[]>(agentPaths.threads, { query: { limit: 30, ...(specialist ? { specialist } : {}) } }),
    }),
  thread: (threadId: string) =>
    queryOptions({
      queryKey: agentKeys.thread(threadId),
      queryFn: () => apiGet<AgentThreadDetail>(agentPaths.thread, { path: { thread_id: threadId } }),
    }),
  actions: (query: AgentActionsQuery = {}) =>
    queryOptions({
      queryKey: agentKeys.actions(query),
      queryFn: () => apiGet<AgentAction[]>(agentPaths.actions, { query }),
    }),
};

/** `edits` rewrites the action's `editable` fields (e.g. the reply text) before it runs. */
export function approveAgentAction(actionId: string, edits?: Record<string, unknown>): Promise<AgentDecision> {
  return apiPost<AgentDecision>(agentPaths.approve, {
    path: { action_id: actionId },
    ...(edits && Object.keys(edits).length ? { body: { edits } } : {}),
  });
}

export function rejectAgentAction(actionId: string, input: AgentRejectInput): Promise<AgentDecision> {
  return apiPost<AgentDecision>(agentPaths.reject, { path: { action_id: actionId }, body: input });
}

export function archiveAgentThread(threadId: string): Promise<void> {
  return apiPost<void>(agentPaths.archive, { path: { thread_id: threadId } });
}

// ---------------------------------------------------------------- streaming turn (SSE)

export type AgentFinal = {
  thread_id: string;
  run_id: string;
  specialist: string;
  outcome: "answered" | "asked" | "no_answer" | "unavailable" | "failed";
  answer: string | null;
  stop_reason: string | null;
  tool_calls: number;
  usage: Record<string, unknown>;
  proposals: AgentAction[];
  /** Set when the agent asked a clarifying question instead of answering. */
  question?: AgentQuestion | null;
};

/** A clarifying question: the admin's next message (or a picked option) answers it. */
export type AgentQuestion = { question: string; options: string[] };
/** What a tool step does, in both languages. */
export type ToolLabel = { ar: string; en: string };

export type AgentEvent =
  | { type: "run_started"; thread_id: string; specialist: string; routed_by: string }
  | { type: "thought"; step: number; text: string }
  | { type: "tool_call"; id: string; name: string; label?: ToolLabel; arguments: Record<string, unknown>; step: number }
  | ({ type: "question"; specialist: string } & AgentQuestion)
  | { type: "tool_result"; id: string; name: string; ok: boolean; step: number; error?: string; message?: string; count?: number; total?: number; status?: string; changed?: boolean }
  | { type: "proposal"; action: AgentAction }
  | { type: "handoff"; from: string; to: string; note?: string | null }
  | { type: "step"; stage: string; status: string; detail?: Record<string, unknown> }
  | ({ type: "final" } & AgentFinal)
  | { type: "error"; code: string; message: string };

/**
 * Send one message and stream the agent's events. Resolves when the stream ends (after `final` or
 * `error`). `apiRaw` refreshes an expired session once and throws `ApiError` on 4xx/5xx (429 = rate limit).
 */
export async function streamAgentTurn(
  input: AgentTurnInput,
  onEvent: (event: AgentEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await apiRaw("POST", agentPaths.turns, { body: input, signal, headers: { Accept: "text/event-stream" } });
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const chunk = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const data = chunk
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (data) {
        try {
          onEvent(JSON.parse(data) as AgentEvent);
        } catch {
          // A malformed frame is skipped; the stream keeps going.
        }
      }
      boundary = buffer.indexOf("\n\n");
    }
  }
}
