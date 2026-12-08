import { create } from "zustand";

import type { AgentAction, AgentEvent, AgentQuestion, AgentThreadDetail, ToolLabel } from "@/lib/api/agents/agents";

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
  /** When this panel saw the call start and end (ms); absent for calls loaded from history. */
  startedAt?: number;
  endedAt?: number;
};

export type ChatItem =
  | { kind: "user"; id: string; text: string }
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
    };

export type AgentItem = Extract<ChatItem, { kind: "agent" }>;

/** Pairs each message with the reply it started (one chat turn each). */
export function toTurns(items: ChatItem[]): { id: string; user: string | null; agent: AgentItem | null }[] {
  const turns: { id: string; user: string | null; agent: AgentItem | null }[] = [];
  for (const item of items) {
    if (item.kind === "user") turns.push({ id: item.id, user: item.text, agent: null });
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
      steps: trace
        .filter((step) => typeof step.tool === "string")
        .map((step, index) => ({
          id: `${run.run_id}-${index}`,
          name: String(step.tool),
          label: step.label as ToolLabel | undefined,
          status: step.ok ? ("ok" as const) : ("error" as const),
          error: typeof step.error === "string" ? step.error : undefined,
        })),
      proposals: detail.actions.filter((action) => action.run_id === run.run_id),
      handoffs: trace
        .map((step) => step.handoff as { from: string; to: string } | undefined)
        .filter((handoff): handoff is { from: string; to: string } => Boolean(handoff)),
    });
  }
  return items;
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
        items: patchAgent(items, agentId, (item) => ({ ...item, specialist: event.specialist })),
      };
    case "thought":
      return { items: patchAgent(items, agentId, (item) => ({ ...item, thought: event.text })) };
    case "tool_call":
      return {
        items: patchAgent(items, agentId, (item) => ({
          ...item,
          steps: [...item.steps, { id: event.id, name: event.name, label: event.label, status: "running", startedAt: Date.now() }],
        })),
      };
    case "tool_result":
      return {
        items: patchAgent(items, agentId, (item) => ({
          ...item,
          steps: item.steps.map((step) =>
            step.id === event.id
              ? { ...step, status: event.ok ? "ok" : "error", error: event.error, count: event.count ?? event.total, endedAt: Date.now() }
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
          proposals: event.proposals.length ? event.proposals : item.proposals,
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
  return { sessions, specialist: key, threadId: next.threadId, items: next.items };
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
  newThread: () => set({ threadId: null, items: [], busy: false }),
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
}));
