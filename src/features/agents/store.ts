import { create } from "zustand";

import type { AttachmentChip } from "@/components/ai/attachment-chips";
import type { SourceItem } from "@/components/ai/sources";
import type {
  AgentAction,
  AgentEffort,
  AgentEffortInfo,
  AgentEvent,
  AgentFile,
  AgentResource,
  AgentQuestion,
  AgentThreadDetail,
  AgentVisual,
  ToolLabel,
} from "@/lib/api/agents/agents";
import type { CopilotMention } from "./mentions";

/**
 * Copilot panel state. It lives outside the page tree so the conversation survives navigation:
 * the admin can open a record the agent mentioned and keep talking.
 */

export type AgentStep = {
  id: string;
  name: string;
  /** What the step does, in the admin's words (sent by the API). */
  label?: ToolLabel;
  status: "running" | "ok" | "error";
  error?: string;
  count?: number;
  /** Not run, and not a failure: the same call was already made this turn, or the step budget ran out. */
  skipped?: "duplicate" | "skipped" | "reused";
  /** When this panel saw the call start and end (ms); absent for calls loaded from history. */
  startedAt?: number;
  endedAt?: number;
  /** Pages a web step used (web search / page read), shown as a Sources pill under the reply. */
  sources?: SourceItem[];
  /** What the step created or changed, linked under the reply. */
  resources?: AgentResource[];
};

/** A file or page attached to the next message: `sourceId` once uploaded / read (`status: ready`). */
export type CopilotAttachment = AttachmentChip & { sourceId?: string };

/** A message prepared by a page (the Studio's "write with AI"): the panel fills it in, and sends it. */
export type CopilotCompose = { text: string; send: boolean; nonce: number };

export type ChatItem =
  | {
      kind: "user";
      id: string;
      text: string;
      /** The earlier messages were folded into a summary: the agent reads them word for word from here on. */
      summarised?: boolean;
    }
  | {
      kind: "agent";
      id: string;
      specialist: string;
      status: "running" | "done" | "error";
      answer: string | null;
      thought?: string;
      steps: AgentStep[];
      proposals: AgentAction[];
      handoffs: { from: string; to: string; note?: string | null }[];
      /** The agent needs an answer before it can go on. */
      question?: AgentQuestion;
      error?: string;
      /** The thinking level, time and cost of the turn (the reply footer). */
      effort?: AgentEffortInfo;
      durationMs?: number;
      costUsd?: number;
      /** Next steps the agent offered with its answer. */
      suggestions?: string[];
      /** Charts, tables and KPI rows the agent showed (after the answer). */
      visuals?: AgentVisual[];
      /** Excel sheets and PDF reports the agent made (download cards). */
      files?: AgentFile[];
    };

export type AgentItem = Extract<ChatItem, { kind: "agent" }>;

/** Pairs each message with the reply it started (one chat turn each). */
export type ChatTurnItem = { id: string; user: string | null; agent: AgentItem | null; summarised?: boolean };

export function toTurns(items: ChatItem[]): ChatTurnItem[] {
  const turns: ChatTurnItem[] = [];
  for (const item of items) {
    if (item.kind === "user") turns.push({ id: item.id, user: item.text, agent: null, summarised: item.summarised });
    else if (turns.length && !turns[turns.length - 1].agent) turns[turns.length - 1].agent = item;
    else turns.push({ id: item.id, user: null, agent: item });
  }
  return turns;
}

type Session = { threadId: string | null; items: ChatItem[] };

type CopilotState = {
  open: boolean;
  threadId: string | null;
  /** Forced specialist for the next turn (null = routed by page and message). */
  specialist: string | null;
  items: ChatItem[];
  busy: boolean;
  /** The open conversation of every other agent, so switching agents never loses a chat. */
  sessions: Record<string, Session>;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  /** Talk to another agent (null = automatic): its own open conversation comes back. */
  setSpecialist: (key: string | null) => void;
  /** Open the panel on one agent (a page's agent button). */
  openWith: (key: string | null) => void;
  newThread: () => void;
  loadThread: (detail: AgentThreadDetail) => void;
  start: (text: string) => string;
  apply: (agentId: string, event: AgentEvent) => void;
  fail: (agentId: string, message: string) => void;
  updateAction: (action: AgentAction) => void;
  attachments: CopilotAttachment[];
  setAttachments: (update: (list: CopilotAttachment[]) => CopilotAttachment[]) => void;
  /** The thinking level the admin chose for each agent ("" = automatic mode); remembered in this browser. */
  efforts: Record<string, AgentEffort>;
  setEffort: (key: string | null, effort: AgentEffort) => void;
  /** Records picked from the `@` menu for the next message. */
  mentions: CopilotMention[];
  setMentions: (update: (list: CopilotMention[]) => CopilotMention[]) => void;
  compose: CopilotCompose | null;
  /** Open the panel on an agent with a message (and attachments) ready; `send` sends it at once. */
  openCompose: (options: { specialist: string | null; text: string; attachments?: CopilotAttachment[]; send?: boolean }) => void;
  clearCompose: () => void;
};

let counter = 0;
const nextId = () => `i${Date.now().toString(36)}${(counter++).toString(36)}`;

function patchAgent(items: ChatItem[], agentId: string, patch: (item: AgentItem) => AgentItem): ChatItem[] {
  return items.map((item) => (item.kind === "agent" && item.id === agentId ? patch(item) : item));
}

function replaceAction(items: ChatItem[], action: AgentAction): ChatItem[] {
  return items.map((item) =>
    item.kind === "agent"
      ? { ...item, proposals: item.proposals.map((p) => (p.action_id === action.action_id ? action : p)) }
      : item,
  );
}

/** A stored run keeps only the level it ran at (in its usage). */
function effortFromUsage(usage: Record<string, unknown> | null | undefined): AgentEffortInfo | undefined {
  const effort = usage?.effort;
  return effort === "none" || effort === "low" || effort === "medium" || effort === "high"
    ? { effort, requested: effort, why: "stored" }
    : undefined;
}

const EFFORT_STORAGE = "mastery.copilot.effort";

function loadEfforts(): Record<string, AgentEffort> {
  try {
    return JSON.parse(localStorage.getItem(EFFORT_STORAGE) ?? "{}") as Record<string, AgentEffort>;
  } catch {
    return {};
  }
}

/** The run trace's `{visual: …}` / `{file: …}` entries (saved with the run, so a reload shows them again). */
function pick<T extends { id: string }>(trace: Record<string, unknown>[], key: "visual" | "file"): T[] | undefined {
  const found = trace
    .map((step) => step[key] as T | undefined)
    .filter((value): value is T => Boolean(value && typeof value === "object" && typeof value.id === "string"));
  return found.length ? found : undefined;
}

function withoutType<T extends { type: string }>(event: T): Omit<T, "type"> {
  const copy: Partial<T> = { ...event };
  delete copy.type;
  return copy as Omit<T, "type">;
}

/** Adds an output once (a re-sent event keeps its place). */
function withOutput<T extends { id: string }>(list: T[] | undefined, value: T): T[] {
  return list?.some((item) => item.id === value.id) ? list : [...(list ?? []), value];
}

/** Chat items rebuilt from a stored conversation (runs + their proposals). */
export function itemsFromThread(detail: AgentThreadDetail): ChatItem[] {
  const items: ChatItem[] = [];
  for (const run of detail.runs) {
    items.push({ kind: "user", id: `${run.run_id}-q`, text: run.message });
    const trace = (run.trace ?? []) as Record<string, unknown>[];
    const replied = run.outcome === "answered" || run.outcome === "asked";
    const asked = trace.map((step) => step.question as AgentQuestion | undefined).find(Boolean);
    items.push({
      kind: "agent",
      id: `${run.run_id}-a`,
      specialist: run.specialist,
      status: replied ? "done" : "error",
      answer: run.answer ?? null,
      question: asked,
      error: replied ? undefined : run.outcome,
      effort: effortFromUsage(run.usage),
      durationMs: run.duration_ms ?? undefined,
      costUsd: typeof run.usage?.cost_usd === "number" ? run.usage.cost_usd : undefined,
      suggestions: trace.map((step) => step.suggestions as string[] | undefined).find(Array.isArray),
      visuals: pick<AgentVisual>(trace, "visual"),
      files: pick<AgentFile>(trace, "file"),
      steps: trace
        .filter((step) => typeof step.tool === "string")
        .map((step, index) => ({
          id: `${run.run_id}-${index}`,
          name: String(step.tool),
          label: step.label as ToolLabel | undefined,
          status: step.ok ? ("ok" as const) : ("error" as const),
          error: typeof step.error === "string" ? step.error : undefined,
          resources: Array.isArray(step.resources) ? (step.resources as AgentResource[]) : undefined,
        })),
      proposals: detail.actions.filter((action) => action.run_id === run.run_id),
      handoffs: trace
        .map((step) => step.handoff as { from: string; to: string } | undefined)
        .filter((handoff): handoff is { from: string; to: string } => Boolean(handoff)),
    });
  }
  return markSummarised(items, detail.runs);
}

/** The latest turn's memory trace names the first run the agent still reads word for word. */
function markSummarised(items: ChatItem[], runs: AgentThreadDetail["runs"]): ChatItem[] {
  let firstKept: string | undefined;
  for (const run of runs) {
    for (const step of (run.trace ?? []) as Record<string, unknown>[]) {
      const memory = step.memory as { first_kept?: unknown } | undefined;
      if (memory && typeof memory.first_kept === "string") firstKept = memory.first_kept;
    }
  }
  if (!firstKept) return items;
  const id = `${firstKept}-q`;
  return items.map((item) => (item.kind === "user" && item.id === id ? { ...item, summarised: true } : item));
}

/** A new user message and the running agent reply it starts. */
export function startItems(items: ChatItem[], text: string, specialist: string): { items: ChatItem[]; agentId: string } {
  const agentId = nextId();
  return {
    agentId,
    items: [
      ...items,
      { kind: "user", id: nextId(), text },
      { kind: "agent", id: agentId, specialist, status: "running", answer: null, steps: [], proposals: [], handoffs: [] },
    ],
  };
}

/** How one streamed event changes the chat (shared by the copilot panel and the Executive room). */
export function applyAgentEvent(
  items: ChatItem[],
  agentId: string,
  event: AgentEvent,
): { items?: ChatItem[]; threadId?: string; busy?: boolean } {
  switch (event.type) {
    case "run_started":
      return {
        threadId: event.thread_id,
        items: patchAgent(items, agentId, (item) => ({ ...item, specialist: event.specialist, effort: event.effort })),
      };
    case "thought":
      return { items: patchAgent(items, agentId, (item) => ({ ...item, thought: event.text })) };
    case "tool_call":
      return {
        items: patchAgent(items, agentId, (item) => ({
          ...item,
          // A reconnected stream can repeat a step it already showed: keep one row per call id.
          steps: item.steps.some((step) => step.id === event.id)
            ? item.steps
            : [...item.steps, { id: event.id, name: event.name, label: event.label, status: "running", startedAt: Date.now() }],
        })),
      };
    case "tool_result":
      return {
        items: patchAgent(items, agentId, (item) => ({
          ...item,
          steps: item.steps.map((step) =>
            step.id === event.id
              ? {
                  ...step,
                  status: event.ok ? "ok" : "error",
                  error: event.error,
                  count: event.count ?? event.total,
                  skipped: event.reused
                    ? "reused"
                    : event.status === "duplicate" || event.status === "skipped"
                      ? event.status
                      : undefined,
                  endedAt: Date.now(),
                  sources: event.sources?.length ? event.sources : undefined,
                  resources: event.resources?.length ? event.resources : undefined,
                }
              : step,
          ),
        })),
      };
    case "proposal": {
      // A redraft re-sends the card it replaced (now "superseded"), which may sit in an earlier turn.
      const known = items.some(
        (item) => item.kind === "agent" && item.proposals.some((p) => p.action_id === event.action.action_id),
      );
      if (known) return { items: replaceAction(items, event.action) };
      return {
        items: patchAgent(items, agentId, (item) => ({ ...item, proposals: [...item.proposals, event.action] })),
      };
    }
    case "question":
      return {
        items: patchAgent(items, agentId, (item) => ({
          ...item,
          question: { question: event.question, options: event.options },
        })),
      };
    case "suggestions":
      return { items: patchAgent(items, agentId, (item) => ({ ...item, suggestions: event.items })) };
    case "visual":
      return {
        items: patchAgent(items, agentId, (item) => ({ ...item, visuals: withOutput(item.visuals, withoutType(event) as AgentVisual) })),
      };
    case "file":
      return {
        items: patchAgent(items, agentId, (item) => ({ ...item, files: withOutput(item.files, withoutType(event) as AgentFile) })),
      };
    case "context_compacted": {
      // The older messages were folded into a summary for this turn: one marker, above this message.
      const at = items.findIndex((item) => item.id === agentId);
      const userIndex = at > 0 && items[at - 1].kind === "user" ? at - 1 : -1;
      if (userIndex < 0) return {};
      return {
        items: items.map((item, index) =>
          item.kind === "user" ? { ...item, summarised: index === userIndex } : item,
        ),
      };
    }
    case "handoff":
      return {
        items: patchAgent(items, agentId, (item) => ({
          ...item,
          specialist: event.to,
          handoffs: [...item.handoffs, { from: event.from, to: event.to, note: event.note }],
        })),
      };
    case "final":
      return {
        busy: false,
        threadId: event.thread_id,
        items: patchAgent(items, agentId, (item) => ({
          ...item,
          specialist: event.specialist,
          status: event.answer ? "done" : "error",
          answer: event.answer,
          thought: undefined,
          error: event.answer ? undefined : event.outcome,
          question: event.question ?? item.question,
          effort: event.effort ?? item.effort,
          durationMs: event.duration_ms,
          suggestions: event.suggestions ?? item.suggestions,
          costUsd: typeof event.usage?.cost_usd === "number" ? event.usage.cost_usd : undefined,
          proposals: event.proposals.length ? event.proposals : item.proposals,
          visuals: event.visuals?.length ? event.visuals : item.visuals,
          files: event.files?.length ? event.files : item.files,
        })),
      };
    case "error":
      return {
        busy: false,
        items: patchAgent(items, agentId, (item) => ({ ...item, status: "error", thought: undefined, error: event.code })),
      };
    default:
      return {};
  }
}

/** The running reply ends with an error code (stopped, rate_limited…). */
export function failItems(items: ChatItem[], agentId: string, message: string): ChatItem[] {
  return patchAgent(items, agentId, (item) => ({ ...item, status: "error", thought: undefined, error: message }));
}

const sessionKey = (key: string | null) => key ?? "";

/** The state after switching to `key`: the current chat is kept, `key`'s own chat comes back. */
function switched(state: CopilotState, key: string | null): Partial<CopilotState> {
  if (state.busy || key === state.specialist) return {};
  const sessions = { ...state.sessions, [sessionKey(state.specialist)]: { threadId: state.threadId, items: state.items } };
  const next = sessions[sessionKey(key)] ?? { threadId: null, items: [] };
  // Another agent offers other record kinds: the picked records stay with the draft they were typed in.
  return { sessions, specialist: key, threadId: next.threadId, items: next.items, mentions: [] };
}

export const useCopilot = create<CopilotState>((set, get) => ({
  open: false,
  threadId: null,
  specialist: null,
  items: [],
  busy: false,
  sessions: {},
  setOpen: (open) => set({ open }),
  toggle: () => set({ open: !get().open }),
  setSpecialist: (specialist) => set((state) => switched(state, specialist)),
  openWith: (key) => set((state) => ({ ...switched(state, key), open: true })),
  newThread: () => set({ threadId: null, items: [], busy: false, mentions: [] }),
  loadThread: (detail) => {
    // On an agent's own chat the conversation stays with that agent; in automatic mode it stays automatic.
    set((state) => ({
      threadId: detail.thread.thread_id,
      specialist: state.specialist === null ? null : detail.thread.specialist,
      items: itemsFromThread(detail),
      busy: false,
    }));
  },
  start: (text) => {
    const { items, agentId } = startItems(get().items, text, get().specialist ?? "");
    set({ busy: true, items });
    return agentId;
  },
  apply: (agentId, event) => set((state) => applyAgentEvent(state.items, agentId, event)),
  fail: (agentId, message) => set((state) => ({ busy: false, items: failItems(state.items, agentId, message) })),
  updateAction: (action) => set((state) => ({ items: replaceAction(state.items, action) })),
  attachments: [],
  setAttachments: (update) => set((state) => ({ attachments: update(state.attachments) })),
  efforts: loadEfforts(),
  setEffort: (key, effort) =>
    set((state) => {
      const efforts = { ...state.efforts, [sessionKey(key)]: effort };
      try {
        localStorage.setItem(EFFORT_STORAGE, JSON.stringify(efforts));
      } catch {
        // Private mode or a full quota: the choice still holds for this session.
      }
      return { efforts };
    }),
  mentions: [],
  setMentions: (update) => set((state) => ({ mentions: update(state.mentions) })),
  compose: null,
  openCompose: ({ specialist, text, attachments, send = false }) =>
    set((state) => {
      if (state.busy) return { open: true };
      // A fresh conversation on that agent: the prepared message is about the page, not the old chat.
      const moved = switched(state, specialist);
      return {
        ...moved,
        open: true,
        threadId: null,
        items: [],
        attachments: attachments ?? [],
        mentions: [],
        compose: { text, send, nonce: Date.now() },
      };
    }),
  clearCompose: () => set({ compose: null }),
}));
