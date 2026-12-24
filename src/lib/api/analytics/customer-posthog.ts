import { queryOptions } from "@tanstack/react-query";

import { apiGet } from "@/lib/api/client";

/**
 * One customer in PostHog (`/admin/analytics/posthog/customers/{id}/*`), read by the backend. `available` is false
 * when PostHog can't be reached. Lists page by cursor: send `next` back to get the following rows.
 */
type Device = {
  country_code: string | null;
  country: string | null;
  city: string | null;
  os: string | null;
  os_version: string | null;
  browser: string | null;
  device: string | null;
};
export type PostHogCustomerProfile = { available: boolean; found: boolean } & Partial<
  Device & {
    events: number;
    sessions: number;
    first_seen: string;
    last_seen: string;
    language: string | null;
    timezone: string | null;
    countries: { code: string; name: string }[];
    first_referrer: string | null;
    first_utm_source: string | null;
    first_utm_medium: string | null;
    first_utm_campaign: string | null;
    first_page: string | null;
  }
>;
export type PostHogCustomerSession = Device & {
  session_id: string;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  events: number;
  pages: number;
  errors: number;
  rage_clicks: number;
  console_errors: number;
  first_page: string | null;
  active_seconds: number | null;
  recording_url: string | null;
};
export type PostHogCustomerEvent = {
  id: string;
  timestamp: string;
  name: string;
  page: string | null;
  product: string | null;
  agent: string | null;
  status: string | null;
  country_code: string | null;
  os: string | null;
  browser: string | null;
  device: string | null;
  session_id: string | null;
};
export type PostHogCustomerError = {
  type: string;
  message: string;
  seen: number;
  sessions: number;
  last_seen: string;
  page: string | null;
  session_id: string | null;
  recording_url: string | null;
};
export type PostHogCursor = { before: string; before_id?: string };
export type PostHogCustomerSessions = { available: boolean; items: PostHogCustomerSession[]; total: number; next: PostHogCursor | null };
export type PostHogCustomerEvents = { available: boolean; items: PostHogCustomerEvent[]; total: number; event_names: string[]; next: PostHogCursor | null };
export type PostHogCustomerErrors = { available: boolean; items: PostHogCustomerError[] };
export type PostHogEventFilters = { event?: string; page?: string; country?: string; device?: string; session_id?: string; start?: string; end?: string; days?: number };

const path = (customerId: string, name: string) => `admin/analytics/posthog/customers/${encodeURIComponent(customerId)}/${name}`;

export const customerPosthogKeys = {
  all: (customerId: string) => ["analytics", "posthog", "customer", customerId] as const,
  sessions: (customerId: string, days: number) => [...customerPosthogKeys.all(customerId), "sessions", days] as const,
  events: (customerId: string, filters: PostHogEventFilters) => [...customerPosthogKeys.all(customerId), "events", filters] as const,
};

export function customerPosthogSessions(customerId: string, query: { days: number } & Partial<PostHogCursor>): Promise<PostHogCustomerSessions> {
  return apiGet(path(customerId, "sessions"), { query });
}

export function customerPosthogEvents(customerId: string, query: PostHogEventFilters & Partial<PostHogCursor>): Promise<PostHogCustomerEvents> {
  return apiGet(path(customerId, "events"), { query });
}

export const customerPosthogQueries = {
  profile: (customerId: string) =>
    queryOptions({
      queryKey: [...customerPosthogKeys.all(customerId), "profile"],
      queryFn: () => apiGet<PostHogCustomerProfile>(path(customerId, "profile")),
      staleTime: 60_000,
    }),
  errors: (customerId: string, days: number) =>
    queryOptions({
      queryKey: [...customerPosthogKeys.all(customerId), "errors", days],
      queryFn: () => apiGet<PostHogCustomerErrors>(path(customerId, "errors"), { query: { days } }),
      staleTime: 60_000,
    }),
};
