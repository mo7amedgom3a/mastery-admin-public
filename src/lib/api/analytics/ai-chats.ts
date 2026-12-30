import { queryOptions } from "@tanstack/react-query";

import { apiGet } from "@/lib/api/client";

/**
 * Customers' chats with the AI assistants (`/admin/ai-insights`). `start`/`end` are Riyadh days, both included, at most
 * 366 of them. A chat counts on the day of its last message.
 */
export type AiChatAgent = "advisor" | "study" | "learning_path";
export type AiChatPeriod = { start: string; end: string };
export type AiChatProduct = { product_id: string; slug: string; product_type: string; title: string | null };
type Counts = { chats: number; customers: number; guests: number; messages: number; tokens: number; unanswered_chats: number; reviewed: number } & Partial<AskedCounts>;
/**
 * Questions customers wrote themselves, apart from the ready questions they clicked. Known for reviewed chats only, and
 * missing while the API is older than this page.
 */
type AskedCounts = {
  typed_messages: number;
  typed_chats: number;
  /** Of `typed_chats`: the written questions got a full answer. */
  typed_answered: number;
  /** Chats of clicks alone, and how many of them were answered. */
  button_chats: number;
  button_answered: number;
  /** Chats where a price, a discount or a plan rule was stated wrong. */
  wrong_claims: number;
};
export type AiChatsOverview = {
  start: string;
  end: string;
  /** Whether chats are being reviewed by AI at the moment. */
  reviews_on: boolean;
  totals: Counts;
  agents: ({ agent: AiChatAgent } & Counts)[];
  days: { day: string; agent: AiChatAgent; chats: number; messages: number }[];
  moods: Record<string, number>;
  interest: Record<string, number>;
  objections: Record<string, number>;
  products: (AiChatProduct & { chats: number })[];
  /** Everything each AI feature ran, not only the chats. */
  cost: { agent: string; runs: number; tokens: number; cost_usd: number }[];
};
export type AiChat = {
  agent: AiChatAgent;
  conversation_id: string;
  /** Null for a guest. */
  customer_id: string | null;
  customer_email: string | null;
  customer_name?: string | null;
  started_at: string;
  last_at: string;
  messages: number;
  tokens: number;
  unanswered: boolean;
  summary: string | null;
  mood: string | null;
  buying_interest: string | null;
  answered: string | null;
  /** Messages the customer wrote themselves; null until the chat is reviewed. */
  typed_messages?: number | null;
  typed_answered?: string | null;
  /** What the assistant stated that the live prices and plans contradict. */
  wrong_claim?: string | null;
  objection: string | null;
  reviewed_at: string | null;
  review_model: string | null;
  /** The customer wrote again after the review. */
  review_is_old: boolean;
  /** `on_page`: the chat was opened from this product's page; otherwise the assistant brought it up. */
  products: (AiChatProduct & { on_page: boolean })[];
};
export type AiChatMessage = {
  id: string;
  role: "customer" | "agent";
  text: string;
  /** A ready question the customer clicked. */
  button?: boolean;
  at: string;
  tokens?: number;
  models?: string[];
  cost_usd?: number;
  latency_ms?: number;
  options?: unknown[];
  citations?: { title: string | null; lesson: string | null }[];
  /** `running`, `cancelled`, `failed`… when no full reply was given. */
  failed?: string;
};
export type AiChatDetail = {
  chat: AiChat;
  messages: AiChatMessage[];
  /** Paid between the first message and a week after the last one. */
  bought_after: { order_id: string; status: string; total_amount: number | string; currency_code: string; at: string; product_id: string; title: string | null }[];
};
export type AiChatSessions = {
  available: boolean;
  items: { session_id: string; started_at: string; country_code: string | null; country: string | null; os: string | null; browser: string | null; device: string | null; recording_url: string | null }[];
};
export type AiChatFilters = AiChatPeriod & {
  agent?: string;
  customer_id?: string;
  /** Part of the customer's email. */
  q?: string;
  product_id?: string;
  mood?: string;
  interest?: string;
  unanswered?: boolean;
  guest?: boolean;
  asked?: "typed" | "buttons";
  wrong_claim?: boolean;
};

const BASE = "admin/ai-insights";
const one = (agent: string, id: string) => `${BASE}/conversations/${encodeURIComponent(agent)}/${encodeURIComponent(id)}`;

export const aiChatsKeys = {
  all: ["analytics", "ai-chats"] as const,
  list: ["analytics", "ai-chats", "list"] as const,
};

export function listAiChats(query: AiChatFilters & { limit: number; offset: number }): Promise<{ items: AiChat[]; total: number; limit: number; offset: number }> {
  return apiGet(`${BASE}/conversations`, { query });
}

export const aiChatsQueries = {
  overview: (period: AiChatPeriod) =>
    queryOptions({
      queryKey: [...aiChatsKeys.all, "overview", period],
      queryFn: () => apiGet<AiChatsOverview>(`${BASE}/overview`, { query: period }),
      staleTime: 60_000,
    }),
  /** Every request is written to the audit log as an opening, so it is not repeated in the background. */
  chat: (agent: string, id: string) =>
    queryOptions({
      queryKey: [...aiChatsKeys.all, "chat", agent, id],
      queryFn: () => apiGet<AiChatDetail>(one(agent, id)),
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    }),
  sessions: (agent: string, id: string) =>
    queryOptions({
      queryKey: [...aiChatsKeys.all, "sessions", agent, id],
      queryFn: () => apiGet<AiChatSessions>(`${one(agent, id)}/sessions`),
      staleTime: 60_000,
    }),
};
