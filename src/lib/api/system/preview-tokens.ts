import { queryOptions } from "@tanstack/react-query";

import { apiPost } from "@/lib/api/client";
import type { PreviewKind } from "@/lib/api/contract";
import type { SuccessResponse } from "@/lib/api/operation-types";

type CreatePreviewTokenOp = "create_preview_token_api_v1_admin_preview_tokens_post";

/**
 * Storefront preview tokens (audit v4 SEC-15). Every storefront `/preview/*` page (framed or opened in a tab)
 * needs `?token=`: a signed 30-minute token bound to one draft, from `POST /admin/preview-tokens`.
 * Errors: 403 (no read scope for the kind), 422 (unknown kind), 503 (the backend has no preview secret).
 */
export type PreviewTokenKind =
  | "blog"
  | "expert"
  | "product"
  | "bundle"
  | "package"
  | "consultation"
  | "lab"
  | "subscription"
  | "announcement_bar";

/** The draft a token is for: `blog` → post slug, `expert` → the `/catalog/experts/{key}` key, others → the item's id/ref. */
export type PreviewTarget = { kind: PreviewTokenKind; key: string };

export type PreviewToken = SuccessResponse<CreatePreviewTokenOp>;

/** Tokens live 30 minutes; refresh a little before that so an opened preview never starts with a dying token. */
export const PREVIEW_TOKEN_REFRESH_MS = 25 * 60_000;

export const previewTokenPaths = { create: "admin/preview-tokens" } as const;

export const previewTokenKeys = {
  all: ["system", "preview-tokens"] as const,
  token: (target: PreviewTarget) => [...previewTokenKeys.all, target.kind, target.key] as const,
};

export function createPreviewToken(target: PreviewTarget): Promise<PreviewToken> {
  return apiPost(previewTokenPaths.create, { body: { kind: target.kind, key: target.key } });
}

export const previewTokenQueries = {
  token: (target: PreviewTarget) =>
    queryOptions({
      queryKey: previewTokenKeys.token(target),
      queryFn: () => createPreviewToken(target),
      staleTime: PREVIEW_TOKEN_REFRESH_MS,
      gcTime: PREVIEW_TOKEN_REFRESH_MS,
      retry: false,
      refetchOnWindowFocus: false,
    }),
};

/** The preview-token kind of a studio product type: courses, diplomas and live diplomas are `product`. */
export function previewTokenKind(kind: PreviewKind): PreviewTokenKind {
  if (kind === "package" || kind === "bundle" || kind === "consultation") return kind;
  return "product";
}

/** `url` with `token` set as a query parameter (keeps any query it already has). */
export function withPreviewToken(url: string, token: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set("token", token);
  return parsed.toString();
}
