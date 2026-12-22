import { queryOptions } from "@tanstack/react-query";

import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api/client";

/**
 * Webhooks hub (`/admin/webhooks`): outbound subscriptions (signed event POSTs to partner URLs), their
 * delivery log and event queue, and the inbound receivers (Stripe, Tamara, ...) with their stored events.
 * Types are handwritten (like retention) because the surface is small and stable.
 *
 * Secrets: a subscription's signing secret is returned only by create and rotate. Receiver secrets are
 * never returned (`secret_set` only).
 */

export type WebhookEventInfo = { name: string; description: string };

export type WebhookEventsCatalog = {
  enabled: boolean;
  events: WebhookEventInfo[];
  headers: string[];
  signature: string;
};

export type WebhookSubscription = {
  subscription_id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  secret_version: number;
  created_at: string | null;
  updated_at: string | null;
};

export type WebhookSubscriptionWithSecret = WebhookSubscription & { signing_secret: string };

export type WebhookSubscriptionInput = {
  name: string;
  url: string;
  events: string[];
  active?: boolean;
};

export type WebhookSubscriptionPatch = Partial<WebhookSubscriptionInput>;

export type WebhookTestResult = {
  ok: boolean;
  response_status: number | null;
  error: string | null;
  duration_ms: number;
  event_key: string;
};

export type WebhookDelivery = {
  delivery_id: number;
  subscription_id: string;
  event_name: string;
  event_key: string;
  status: "done" | "failed";
  attempts: number;
  response_status: number | null;
  error: string | null;
  duration_ms: number | null;
  created_at: string;
  updated_at: string;
};

export type WebhookQueueItem = {
  event_id: number;
  event_name: string;
  event_key: string;
  status: "pending" | "done" | "dead";
  attempts: number;
  next_attempt_at: string | null;
  last_error: string | null;
  occurred_at: string;
  created_at: string;
  updated_at: string;
};

export type WebhookQueuePage = { items: WebhookQueueItem[]; counts: Record<string, number> };

export type WebhookReceiver = {
  source: string;
  path: string;
  purpose: string;
  secret_set: boolean;
  secret_env: string[];
  stored: boolean;
  replayable: boolean | "per event";
  replay_rule: string;
  last_24h: Record<string, number>;
  last_received_at: string | null;
};

export type InboundEvent = {
  webhook_id: string;
  source: "stripe" | "tamara";
  event_type: string;
  external_event_id: string;
  status: "received" | "processing" | "processed" | "failed";
  received_at: string;
  processed_at: string | null;
  replayable: boolean;
  replay_reason: string;
};

export type InboundEventDetail = InboundEvent & {
  payload: Record<string, unknown>;
  /** SEC-31: customer personal data was masked in `payload` (the viewer lacks the customer-data scope). */
  personal_data_hidden?: boolean;
};

export type InboundEventPage = { items: InboundEvent[]; total: number; limit: number; offset: number };

export type InboundEventsParams = {
  source?: "stripe" | "tamara";
  status?: InboundEvent["status"];
  event_type?: string;
  limit?: number;
  offset?: number;
};

export type WebhookDeliveriesParams = { subscription_id?: string; status?: "done" | "failed"; limit?: number };

export type WebhookQueueParams = { status?: WebhookQueueItem["status"]; event_name?: string; limit?: number };

export const webhookPaths = {
  events: "admin/webhooks/events",
  subscriptions: "admin/webhooks/subscriptions",
  subscription: (id: string) => `admin/webhooks/subscriptions/${id}`,
  rotate: (id: string) => `admin/webhooks/subscriptions/${id}/rotate`,
  test: (id: string) => `admin/webhooks/subscriptions/${id}/test`,
  deliveries: "admin/webhooks/deliveries",
  queue: "admin/webhooks/queue",
  queueRetry: (eventId: number) => `admin/webhooks/queue/${eventId}/retry`,
  receivers: "admin/webhooks/inbound/receivers",
  inboundEvents: "admin/webhooks/inbound/events",
  inboundEvent: (id: string) => `admin/webhooks/inbound/events/${id}`,
  inboundReplay: (id: string) => `admin/webhooks/inbound/events/${id}/replay`,
} as const;

export const getWebhookEvents = (): Promise<WebhookEventsCatalog> => apiGet(webhookPaths.events);

export const listWebhookSubscriptions = (): Promise<WebhookSubscription[]> => apiGet(webhookPaths.subscriptions);

export const createWebhookSubscription = (body: WebhookSubscriptionInput): Promise<WebhookSubscriptionWithSecret> =>
  apiPost(webhookPaths.subscriptions, { body });

export const updateWebhookSubscription = (id: string, body: WebhookSubscriptionPatch): Promise<WebhookSubscription> =>
  apiPatch(webhookPaths.subscription(id), { body });

export const rotateWebhookSecret = (id: string): Promise<WebhookSubscriptionWithSecret> => apiPost(webhookPaths.rotate(id));

export const testWebhookSubscription = (id: string): Promise<WebhookTestResult> => apiPost(webhookPaths.test(id));

export const deleteWebhookSubscription = (id: string): Promise<void> => apiDelete(webhookPaths.subscription(id));

export const listWebhookDeliveries = (params: WebhookDeliveriesParams = {}): Promise<WebhookDelivery[]> =>
  apiGet(webhookPaths.deliveries, { query: params });

export const listWebhookQueue = (params: WebhookQueueParams = {}): Promise<WebhookQueuePage> =>
  apiGet(webhookPaths.queue, { query: params });

export const retryWebhookQueueItem = (eventId: number): Promise<{ status: string; event_id: number }> =>
  apiPost(webhookPaths.queueRetry(eventId));

export const listWebhookReceivers = (): Promise<WebhookReceiver[]> => apiGet(webhookPaths.receivers);

export const listInboundEvents = (params: InboundEventsParams = {}): Promise<InboundEventPage> =>
  apiGet(webhookPaths.inboundEvents, { query: params });

export const getInboundEvent = (id: string): Promise<InboundEventDetail> => apiGet(webhookPaths.inboundEvent(id));

export const replayInboundEvent = (id: string): Promise<{ status: string; webhook_id: string; note: string }> =>
  apiPost(webhookPaths.inboundReplay(id));

export const webhookKeys = {
  all: ["webhooks"] as const,
  events: () => [...webhookKeys.all, "events"] as const,
  subscriptions: () => [...webhookKeys.all, "subscriptions"] as const,
  deliveries: (params?: WebhookDeliveriesParams) => [...webhookKeys.all, "deliveries", params ?? {}] as const,
  queue: (params?: WebhookQueueParams) => [...webhookKeys.all, "queue", params ?? {}] as const,
  receivers: () => [...webhookKeys.all, "receivers"] as const,
  inbound: (params?: InboundEventsParams) => [...webhookKeys.all, "inbound", params ?? {}] as const,
  inboundEvent: (id: string) => [...webhookKeys.all, "inbound-event", id] as const,
};

export const webhookQueries = {
  events: () => queryOptions({ queryKey: webhookKeys.events(), queryFn: getWebhookEvents }),
  subscriptions: () => queryOptions({ queryKey: webhookKeys.subscriptions(), queryFn: listWebhookSubscriptions }),
  deliveries: (params?: WebhookDeliveriesParams) =>
    queryOptions({ queryKey: webhookKeys.deliveries(params), queryFn: () => listWebhookDeliveries(params) }),
  queue: (params?: WebhookQueueParams) =>
    queryOptions({ queryKey: webhookKeys.queue(params), queryFn: () => listWebhookQueue(params) }),
  receivers: () => queryOptions({ queryKey: webhookKeys.receivers(), queryFn: listWebhookReceivers }),
  inbound: (params?: InboundEventsParams) =>
    queryOptions({ queryKey: webhookKeys.inbound(params), queryFn: () => listInboundEvents(params) }),
  inboundEvent: (id: string) =>
    queryOptions({ queryKey: webhookKeys.inboundEvent(id), queryFn: () => getInboundEvent(id), enabled: Boolean(id) }),
};
