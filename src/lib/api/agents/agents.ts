import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPatch, apiPost, apiRaw } from "@/lib/api/client";
import type { QueryParams, RequestBody, SuccessResponse } from "@/lib/api/operation-types";
import { followTurnAt, readSse, type TurnFrame } from "@/lib/api/agents/turn-stream";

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
type RunsOp = "admin_agents_runs";
type RunOp = "admin_agents_run";
type InboxOp = "admin_agents_inbox";
type InboxSummaryOp = "admin_agents_inbox_summary";
type InboxUpdateOp = "admin_agents_inbox_update";
type MentionPartsOp = "admin_agents_mention_parts";
type PageMentionOp = "admin_agents_page_mention";
type FileLinkOp = "admin_agents_file_link";
type TurnStatusOp = "admin_agents_turn";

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

/**
 * Something an agent step created or changed, from the step's audit entries (never the model's text):
 * `kind` names the admin page (`blog_post`, `course_page` + `ref`, `product`, `coupon`, …). People and
 * money records carry no `title`.
 */
export type AgentResource = {
  kind: string;
  id: string;
  ref?: string;
  title?: string;
  action: "created" | "updated" | "published" | "restored" | "deleted";
};
export type AgentRunSummary = SuccessResponse<RunsOp>[number];
export type AgentRunDetail = SuccessResponse<RunOp>;
export type AgentRunsQuery = QueryParams<RunsOp>;
export type InboxItem = SuccessResponse<InboxOp>[number];
export type InboxQuery = QueryParams<InboxOp>;
export type InboxSummary = SuccessResponse<InboxSummaryOp>;
export type InboxItemPatch = RequestBody<InboxUpdateOp>;
/** The parts of a record the `@` menu can point at (Studio header and sections, curriculum, pricing…). */
export type MentionParts = SuccessResponse<MentionPartsOp>;
export type MentionPart = MentionParts["parts"][number];
/** The record the current page is about (null on list pages): the composer's default mention. */
export type PageMention = SuccessResponse<PageMentionOp>;

export const agentPaths = {
  specialists: "admin/agents/specialists",
  threads: "admin/agents/threads",
  thread: "admin/agents/threads/{thread_id}",
  archive: "admin/agents/threads/{thread_id}/archive",
  turns: "admin/agents/turns",
  turnsActive: "admin/agents/turns/active",
  turn: "admin/agents/turns/{run_id}",
  turnCancel: "admin/agents/turns/{run_id}/cancel",
  actions: "admin/agents/actions",
  approve: "admin/agents/actions/{action_id}/approve",
  reject: "admin/agents/actions/{action_id}/reject",
  runs: "admin/agents/runs",
  run: "admin/agents/runs/{run_id}",
  inbox: "admin/agents/inbox",
  inboxSummary: "admin/agents/inbox/summary",
  inboxItem: "admin/agents/inbox/{item_id}",
  mentionParts: "admin/agents/mentions/parts",
  pageMention: "admin/agents/page-mention",
} as const;

export const agentKeys = {
  all: ["agents"] as const,
  specialists: (locale: string) => [...agentKeys.all, "specialists", locale] as const,
  threads: () => [...agentKeys.all, "threads"] as const,
  thread: (threadId: string) => [...agentKeys.all, "thread", threadId] as const,
  actions: (query: AgentActionsQuery = {}) => [...agentKeys.all, "actions", query] as const,
  runs: (query: AgentRunsQuery = {}) => [...agentKeys.all, "runs", query] as const,
  run: (runId: string) => [...agentKeys.all, "run", runId] as const,
  inbox: (query: InboxQuery = {}) => [...agentKeys.all, "inbox", query] as const,
  inboxSummary: () => [...agentKeys.all, "inbox-summary"] as const,
  mentionParts: (kind: string, ref: string, locale: string) => [...agentKeys.all, "mention-parts", kind, ref, locale] as const,
  pageMention: (route: string, locale: string) => [...agentKeys.all, "page-mention", route, locale] as const,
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
  /** Run history: your own runs plus the background ones (missions, cycles, triggers). */
  runs: (query: AgentRunsQuery = {}) =>
    queryOptions({
      queryKey: agentKeys.runs(query),
      queryFn: () => apiGet<AgentRunSummary[]>(agentPaths.runs, { query }),
    }),
  run: (runId: string) =>
    queryOptions({
      queryKey: agentKeys.run(runId),
      queryFn: () => apiGet<AgentRunDetail>(agentPaths.run, { path: { run_id: runId } }),
    }),
  /** What background agents left for people: reports, digests, triage, alerts, failures. */
  inbox: (query: InboxQuery = {}) =>
    queryOptions({
      queryKey: agentKeys.inbox(query),
      queryFn: () => apiGet<InboxItem[]>(agentPaths.inbox, { query }),
      refetchInterval: 60_000,
    }),
  inboxSummary: () =>
    queryOptions({
      queryKey: agentKeys.inboxSummary(),
      queryFn: () => apiGet<InboxSummary>(agentPaths.inboxSummary),
      refetchInterval: 60_000,
      retry: false,
    }),
  mentionParts: (kind: string, ref: string, locale: "ar" | "en") =>
    queryOptions({
      queryKey: agentKeys.mentionParts(kind, ref, locale),
      queryFn: () => apiGet<MentionParts>(agentPaths.mentionParts, { query: { kind, ref, locale } }),
      staleTime: 60_000,
      retry: false,
    }),
  pageMention: (route: string, locale: "ar" | "en") =>
    queryOptions({
      queryKey: agentKeys.pageMention(route, locale),
      queryFn: () => apiGet<PageMention>(agentPaths.pageMention, { query: { route, locale } }),
      staleTime: 60_000,
      retry: false,
    }),
};

export function updateInboxItem(itemId: string, patch: InboxItemPatch): Promise<InboxItem> {
  return apiPatch<InboxItem>(agentPaths.inboxItem, { path: { item_id: itemId }, body: patch });
}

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

/** The copilot's thinking level for one message ("auto" lets the server pick from the request). */
export type AgentEffort = "auto" | "none" | "low" | "medium" | "high";
/** The level a turn ran at: `lowered` says why it is below the request (deployment ceiling, daily cap). */
export type AgentEffortInfo = {
  effort: Exclude<AgentEffort, "auto">;
  requested: AgentEffort;
  why: string;
  lowered?: "ceiling" | "daily_cap" | null;
};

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
  effort?: AgentEffortInfo | null;
  duration_ms?: number;
  /** Next steps the agent offered with its answer (already checked by the server). */
  suggestions?: string[];
  visuals?: AgentVisual[];
  files?: AgentFile[];
};

/** A cell of a chart / table row as the agent's tool returned it. */
export type VisualCell = string | number | boolean | null;

export type ChartVisualSpec = {
  kind: "line" | "area" | "bar" | "stacked_bar" | "pie" | "donut";
  title: string;
  subtitle?: string | null;
  x_key: string;
  series: { key: string; label: string }[];
  rows: Record<string, VisualCell>[];
  unit?: string | null;
};

export type TableColumnType = "text" | "number" | "money" | "percent" | "date";

export type TableVisualSpec = {
  title: string;
  subtitle?: string | null;
  /** `percent` values are in % (12.5 = 12.5 %), `date` values ISO dates. */
  columns: { key: string; label: string; type: TableColumnType }[];
  rows: Record<string, VisualCell>[];
  currency?: string | null;
};

export type KpiVisualSpec = {
  title?: string | null;
  items: {
    label: string;
    value: number | string;
    unit?: string | null;
    delta_percent?: number | null;
    trend?: number[];
    hint?: string | null;
  }[];
};

/**
 * A chart, table or KPI row the agent showed in its reply (`present.*` tools). The numbers come from a
 * data tool of the same conversation (`source`, its agent name); the API refuses specs without one.
 */
export type AgentVisual =
  | { id: string; kind: "chart"; spec: ChartVisualSpec; source: string }
  | { id: string; kind: "table"; spec: TableVisualSpec; source: string }
  | { id: string; kind: "kpis"; spec: KpiVisualSpec; source: string };

/** A Mastery-styled file the agent made (`files.*` tools): private to the admin, downloaded by link. */
export type AgentFile = {
  id: string;
  kind: "xlsx" | "pdf";
  title: string;
  filename: string;
  size: number;
  meta?: Record<string, unknown>;
  expires_at?: string | null;
  download_path?: string;
};

/** `GET /admin/agents/files/{id}`: a short-lived download link (owner only). */
export type AgentFileLink = SuccessResponse<FileLinkOp>;

export function agentFileLink(fileId: string): Promise<AgentFileLink> {
  return apiGet<AgentFileLink>("admin/agents/files/{file_id}", { path: { file_id: fileId } });
}

/** An answer shown as a card: a ready sample (`preview`) or the agent's own static HTML drawing (`sketch`). */
export type AgentFormOption = { label: string; description?: string | null; preview?: string | null; sketch?: string | null };
/** One question of a form the agent asks with (`ask_form`). `cards` holds the same answers as `options`, with their pictures. */
export type AgentFormField = {
  question: string;
  section?: string | null;
  options: string[];
  cards?: AgentFormOption[] | null;
  multiple: boolean;
  suggested?: string | null;
  /** Several defaults, for a question that takes several answers. */
  suggestions?: string[] | null;
  required: boolean;
};
/** A clarifying question: the admin's next message (or a picked option) answers it. With `fields`, several at once. */
export type AgentQuestion = { question: string; options: string[]; fields?: AgentFormField[] };
/** What a tool step does, in both languages. */
export type ToolLabel = { ar: string; en: string };

export type AgentEvent =
  /** The turn exists (first event): its id finds it again after a reload or a closed browser. */
  | { type: "accepted"; run_id: string; thread_id?: string | null }
  | {
      type: "run_started";
      thread_id: string;
      specialist: string;
      routed_by: string;
      effort?: AgentEffortInfo;
      /** The output engines Jev (or the rules) gave this turn: chart, table, kpis, sheets, xlsx, pdf. */
      engines?: string[];
    }
  | { type: "thought"; step: number; text: string }
  | { type: "tool_call"; id: string; name: string; label?: ToolLabel; arguments: Record<string, unknown>; step: number }
  | ({ type: "question"; specialist: string } & AgentQuestion)
  | {
      type: "tool_result";
      id: string;
      name: string;
      ok: boolean;
      step: number;
      error?: string;
      message?: string;
      count?: number;
      total?: number;
      status?: string;
      /** Served from the conversation's saved results: the same data, not fetched again. */
      reused?: boolean;
      changed?: boolean;
      /** Pages a web step used (web.search / web.scrape / sources.read). */
      sources?: { url: string; title: string; snippet?: string }[];
      /** What the step created or changed (from its audit entries), linked under the reply. */
      resources?: AgentResource[];
    }
  | { type: "proposal"; action: AgentAction }
  | ({ type: "visual" } & AgentVisual)
  | ({ type: "file" } & AgentFile)
  | { type: "suggestions"; specialist: string; items: string[] }
  | { type: "handoff"; from: string; to: string; note?: string | null }
  | { type: "step"; stage: string; status: string; detail?: Record<string, unknown> }
  /** The older messages were folded into a summary before this turn (memory harness auto-compact). */
  | { type: "context_compacted"; summary_version: number }
  | ({ type: "final" } & AgentFinal)
  | { type: "error"; code: string; message: string };

/** A durable turn as the server keeps it (status, conversation, the message, the final result once done). */
export type AgentTurn = SuccessResponse<TurnStatusOp>;

/**
 * Send one message and stream the agent's events. The turn runs on the server and outlives this stream;
 * `onFrame` gets each event with its SSE id (resume point). `apiRaw` refreshes an expired session once and
 * throws `ApiError` on 4xx/5xx (429 = rate limit).
 */
export async function streamAgentTurn(
  input: AgentTurnInput,
  onFrame: (frame: TurnFrame<AgentEvent>) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await apiRaw("POST", agentPaths.turns, { body: input, signal, headers: { Accept: "text/event-stream" } });
  await readSse<AgentEvent>(response, onFrame);
}

/** Follow a copilot turn's events (from the start, or after an event id). */
export const followAgentTurn = followTurnAt<AgentEvent>("admin/agents");

export function agentTurn(runId: string): Promise<AgentTurn> {
  return apiGet<AgentTurn>(agentPaths.turn, { path: { run_id: runId } });
}

/** Your copilot turns still running (one conversation's, with `threadId`). */
export function activeAgentTurns(threadId?: string | null): Promise<AgentTurn[]> {
  return apiGet<AgentTurn[]>(agentPaths.turnsActive, { query: threadId ? { thread_id: threadId } : undefined });
}

/** The Stop button: the turn ends with an `error` event (code `stopped`) within seconds. */
export function cancelAgentTurn(runId: string): Promise<AgentTurn> {
  return apiPost<AgentTurn>(agentPaths.turnCancel, { path: { run_id: runId } });
}
