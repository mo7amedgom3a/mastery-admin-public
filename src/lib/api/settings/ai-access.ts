import { queryOptions } from "@tanstack/react-query";

import { ApiError, apiDelete, apiGet, apiPost } from "@/lib/api/client";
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
  /** Required with `full_access` or `never_expires` (SEC-04): the code from `POST /admin/ai/tokens/email-code`. */
  email_code?: string | null;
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
  /** Required with `full_access` or `never_expires` (SEC-04). */
  email_code?: string | null;
};

/** `POST /admin/ai/tokens/email-code` (202): a code was emailed to the admin, valid for `minutes`. */
export type AdminAiEmailCodeSent = { sent: boolean; minutes: number };

/** 403 detail codes of a full-access / never-expiring request (SEC-04). */
export type AdminAiEmailCodeError = "email_code_required" | "email_code_invalid";

/** The SEC-04 email-code error of a token create / OAuth approve, or null for any other error. */
export function adminAiEmailCodeError(error: unknown): AdminAiEmailCodeError | null {
  if (!(error instanceof ApiError) || error.status !== 403) return null;
  const detail = error.details.detail as { code?: unknown } | undefined;
  const code = detail && typeof detail === "object" ? detail.code : undefined;
  return code === "email_code_required" || code === "email_code_invalid" ? code : null;
}

/** Super admin view (`GET /admin/ai/admin-access`): every admin's tokens and connected apps. */
export type AdminAiTokenOfAdmin = AdminAiToken & { admin_user_id: string };
export type AdminAiGrantOfAdmin = AdminAiGrant & { admin_user_id: string };
export type AdminAiAccessOverview = { tokens: AdminAiTokenOfAdmin[]; grants: AdminAiGrantOfAdmin[] };
export type AdminAiAccessParams = { admin_user_id?: string; active_only?: boolean };
export type AdminAiRevokeAllResult = { admin_user_id: string; token_epoch: number };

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
  emailCode: "admin/ai/tokens/email-code",
  adminAccess: "admin/ai/admin-access",
  adminAccessToken: "admin/ai/admin-access/tokens/{token_id}",
  adminAccessGrant: "admin/ai/admin-access/grants/{grant_id}",
  adminAccessRevokeAll: "admin/ai/admin-access/{admin_user_id}/revoke-all",
} as const;

export const adminAiKeys = {
  all: ["settings", "admin-ai"] as const,
  connection: () => [...adminAiKeys.all, "connection"] as const,
  tokens: () => [...adminAiKeys.all, "tokens"] as const,
  grants: () => [...adminAiKeys.all, "grants"] as const,
  oauthRequest: (id: string) => [...adminAiKeys.all, "oauth-request", id] as const,
  adminAccess: (params?: AdminAiAccessParams) => [...adminAiKeys.all, "admin-access", params ?? {}] as const,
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
  adminAccess: (params: AdminAiAccessParams = {}) =>
    queryOptions({
      queryKey: adminAiKeys.adminAccess(params),
      queryFn: () => apiGet<AdminAiAccessOverview>(adminAiPaths.adminAccess, { query: params }),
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

/** Emails the signed-in admin a short code for a full-access / never-expiring token or connection (SEC-04). 429 when throttled. */
export function sendAdminAiEmailCode(): Promise<AdminAiEmailCodeSent> {
  return apiPost<AdminAiEmailCodeSent>(adminAiPaths.emailCode);
}

/** Super admin: revoke any admin's AI token. */
export function revokeAnyAdminAiToken(tokenId: string): Promise<AdminAiTokenOfAdmin> {
  return apiDelete<AdminAiTokenOfAdmin>(adminAiPaths.adminAccessToken, { path: { token_id: tokenId } });
}

/** Super admin: disconnect any admin's AI app. */
export function revokeAnyAdminAiGrant(grantId: string): Promise<AdminAiGrantOfAdmin> {
  return apiDelete<AdminAiGrantOfAdmin>(adminAiPaths.adminAccessGrant, { path: { grant_id: grantId } });
}

/** Super admin: end every AI token and connected app of one admin (raises their token epoch). */
export function revokeAllAdminAiAccess(adminUserId: string): Promise<AdminAiRevokeAllResult> {
  return apiPost<AdminAiRevokeAllResult>(adminAiPaths.adminAccessRevokeAll, { path: { admin_user_id: adminUserId } });
}
