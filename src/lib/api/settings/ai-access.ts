import { queryOptions } from "@tanstack/react-query";

import { apiDelete, apiGet, apiPost } from "@/lib/api/client";
import type { PathParams, RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/**
 * Mastery admin MCP (`/admin/ai/*`, endpoint `/mcp/admin`).
 *
 * Personal AI access tokens let AI clients (Claude Code, Cursor, Claude Desktop, scripts) operate the
 * back office as the admin who created them. A token is the intersection of its own scopes, the
 * admin's current scopes, its capability flags and its tool groups — never more. Lifecycle,
 * destructive and financial tools additionally need `publish` / `destructive` / `finance` and a
 * dry-run confirm; hard deletes are not exposed at all.
 */

type ConnectionOp = "admin_ai_connection";
type TokenListOp = "admin_ai_tokens_list";
type TokenCreateOp = "admin_ai_tokens_create";
type TokenRevokeOp = "admin_ai_tokens_revoke";

/** Fields added with OAuth connectors, full access and "never expires" (hand-typed: see openapi.json). */
type ConnectionExtra = {
  connector_url?: string;
  resource_metadata_url?: string | null;
  can_full_access?: boolean;
  can_never_expire?: boolean;
};
type TokenExtra = { expires_at: string | null; never_expires?: boolean; full_access?: boolean };

export type AdminAiConnection = SuccessResponse<ConnectionOp> & ConnectionExtra;
export type AdminAiToken = Omit<SuccessResponse<TokenListOp>[number], "expires_at"> & TokenExtra;
export type AdminAiTokenInput = Omit<RequestBody<TokenCreateOp>, "days" | "scopes"> & {
  scopes?: string[];
  days?: number | null;
  never_expires?: boolean;
  full_access?: boolean;
};
export type AdminAiTokenCreated = Omit<SuccessResponse<TokenCreateOp>, "expires_at"> & TokenExtra;
export type AdminAiScopeGroup = NonNullable<SuccessResponse<ConnectionOp>["scope_catalog"]>[number];

/** OAuth connected app (`/admin/ai/oauth/grants`): an AI app the admin approved in the browser. */
export type AdminAiGrant = {
  grant_id: string;
  client_id: string;
  client_name: string;
  resource_key: string;
  scopes: string[];
  capabilities: string[];
  groups: string[];
  full_access: boolean;
  never_expires: boolean;
  status: "active" | "revoked";
  created_at: string;
  last_used_at?: string | null;
  revoked_at?: string | null;
  revoked_reason?: string | null;
};

/** The consent screen for any MCP endpoint (`/mcp/admin` or labs `/mcp`). */
export type AdminAiOAuthRequest = {
  request_id: string;
  client_id: string;
  client_name: string;
  client_uri?: string | null;
  source: "dcr" | "cimd";
  redirect_host: string;
  redirect_kind: "web" | "loopback" | "app" | "unknown";
  verified: boolean;
  requested_scopes: string[];
  offered_scopes: string[];
  already_connected: boolean;
  expires_at: string;
  resource_key: string;
  resource_name: string;
  resource_url: string;
  offered_capabilities: string[];
  offered_groups: string[];
  can_full_access: boolean;
  can_never_expire: boolean;
  scope_catalog: AdminAiScopeGroup[];
  capability_labels: Record<string, { ar: string; en: string }>;
};

export type AdminAiOAuthApproveInput = {
  scopes: string[];
  capabilities?: string[];
  groups?: string[];
  full_access?: boolean;
  never_expires?: boolean;
};

type TokenId = PathParams<TokenRevokeOp>["token_id"];

export const adminAiPaths = {
  connection: "admin/ai/connection",
  tokens: "admin/ai/tokens",
  token: "admin/ai/tokens/{token_id}",
  grants: "admin/ai/oauth/grants",
  grant: "admin/ai/oauth/grants/{grant_id}",
  oauthRequest: "admin/ai/oauth/requests/{request_id}",
  oauthApprove: "admin/ai/oauth/requests/{request_id}/approve",
  oauthDeny: "admin/ai/oauth/requests/{request_id}/deny",
} as const;

export const adminAiKeys = {
  all: ["settings", "admin-ai"] as const,
  connection: () => [...adminAiKeys.all, "connection"] as const,
  tokens: () => [...adminAiKeys.all, "tokens"] as const,
  grants: () => [...adminAiKeys.all, "grants"] as const,
  oauthRequest: (id: string) => [...adminAiKeys.all, "oauth-request", id] as const,
};

export const adminAiQueries = {
  connection: () =>
    queryOptions({
      queryKey: adminAiKeys.connection(),
      queryFn: () => apiGet<AdminAiConnection>(adminAiPaths.connection),
      staleTime: 5 * 60_000,
    }),
  tokens: () =>
    queryOptions({
      queryKey: adminAiKeys.tokens(),
      queryFn: () => apiGet<AdminAiToken[]>(adminAiPaths.tokens),
    }),
  grants: () =>
    queryOptions({
      queryKey: adminAiKeys.grants(),
      queryFn: () => apiGet<AdminAiGrant[]>(adminAiPaths.grants),
    }),
  oauthRequest: (id: string) =>
    queryOptions({
      queryKey: adminAiKeys.oauthRequest(id),
      queryFn: () => apiGet<AdminAiOAuthRequest>(adminAiPaths.oauthRequest, { path: { request_id: id } }),
      retry: false,
    }),
};

export function createAdminAiToken(input: AdminAiTokenInput): Promise<AdminAiTokenCreated> {
  return apiPost<AdminAiTokenCreated>(adminAiPaths.tokens, { body: input });
}

export function revokeAdminAiToken(tokenId: TokenId): Promise<AdminAiToken> {
  return apiDelete<AdminAiToken>(adminAiPaths.token, { path: { token_id: tokenId } });
}

export function revokeAdminAiGrant(grantId: string): Promise<AdminAiGrant> {
  return apiDelete<AdminAiGrant>(adminAiPaths.grant, { path: { grant_id: grantId } });
}

export function approveAdminAiOAuth(requestId: string, input: AdminAiOAuthApproveInput): Promise<{ redirect_to: string }> {
  return apiPost<{ redirect_to: string }>(adminAiPaths.oauthApprove, { path: { request_id: requestId }, body: input });
}

export function denyAdminAiOAuth(requestId: string): Promise<{ redirect_to: string }> {
  return apiPost<{ redirect_to: string }>(adminAiPaths.oauthDeny, { path: { request_id: requestId } });
}
