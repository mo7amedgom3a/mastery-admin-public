import { create } from "zustand";

import type { AgentEvent, AgentThreadDetail } from "@/lib/api/agents/agents";
import { applyAgentEvent, failItems, itemsFromThread, startItems, type ChatItem } from "@/features/agents/store";

/** The CEO conversation in the Executive room; same event handling as the copilot, its own thread. */
type ExecutiveChatState = {
  threadId: string | null;
  items: ChatItem[];
  busy: boolean;
  reset: () => void;
  load: (detail: AgentThreadDetail) => void;
  start: (text: string) => string;
  apply: (agentId: string, event: AgentEvent) => void;
  fail: (agentId: string, message: string) => void;
};

export const useExecutiveChat = create<ExecutiveChatState>((set, get) => ({
  threadId: null,
  items: [],
  busy: false,
  reset: () => set({ threadId: null, items: [], busy: false }),
  load: (detail) => set({ threadId: detail.thread.thread_id, items: itemsFromThread(detail), busy: false }),
  start: (text) => {
    const { items, agentId } = startItems(get().items, text, "ceo");
    set({ busy: true, items });
    return agentId;
  },
  apply: (agentId, event) => set((state) => applyAgentEvent(state.items, agentId, event)),
  fail: (agentId, message) => set((state) => ({ busy: false, items: failItems(state.items, agentId, message) })),
}));
