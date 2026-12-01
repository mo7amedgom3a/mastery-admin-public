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

export type AdminAiConnection = SuccessResponse<ConnectionOp>;
export type AdminAiToken = SuccessResponse<TokenListOp>[number];
export type AdminAiTokenInput = RequestBody<TokenCreateOp>;
export type AdminAiTokenCreated = SuccessResponse<TokenCreateOp>;
export type AdminAiScopeGroup = NonNullable<AdminAiConnection["scope_catalog"]>[number];

type TokenId = PathParams<TokenRevokeOp>["token_id"];

export const adminAiPaths = {
  connection: "admin/ai/connection",
  tokens: "admin/ai/tokens",
  token: "admin/ai/tokens/{token_id}",
} as const;

export const adminAiKeys = {
  all: ["settings", "admin-ai"] as const,
  connection: () => [...adminAiKeys.all, "connection"] as const,
  tokens: () => [...adminAiKeys.all, "tokens"] as const,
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
};

export function createAdminAiToken(input: AdminAiTokenInput): Promise<AdminAiTokenCreated> {
  return apiPost<AdminAiTokenCreated>(adminAiPaths.tokens, { body: input });
}

export function revokeAdminAiToken(tokenId: TokenId): Promise<AdminAiToken> {
  return apiDelete<AdminAiToken>(adminAiPaths.token, { path: { token_id: tokenId } });
}
