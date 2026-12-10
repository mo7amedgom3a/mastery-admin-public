import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost } from "@/lib/api/client";
import type { QueryParams, SuccessResponse } from "@/lib/api/operation-types";

type ListOp = "list_changes_api_v1_admin_experts_changes_get";
type GetOp = "get_change_api_v1_admin_experts_changes__change_request_id__get";
type CountOp = "pending_count_api_v1_admin_experts_changes_pending_count_get";

/** Expert drafts (profile, page, blog post…) that only go live once an admin approves them. */
export type ExpertChangePage = SuccessResponse<ListOp>;
export type ExpertChange = ExpertChangePage["items"][number];
export type ExpertChangeDetail = SuccessResponse<GetOp>;
export type ExpertChangesParams = QueryParams<ListOp>;

export const expertChangesPaths = {
  list: "admin/experts/changes",
  pending: "admin/experts/changes/pending-count",
  one: "admin/experts/changes/{change_request_id}",
  approve: "admin/experts/changes/{change_request_id}/approve",
  reject: "admin/experts/changes/{change_request_id}/reject",
} as const;

export const expertChangesKeys = {
  all: ["learning", "expert-changes"] as const,
  list: (params?: ExpertChangesParams) => [...expertChangesKeys.all, "list", params ?? {}] as const,
  pending: () => [...expertChangesKeys.all, "pending"] as const,
  detail: (id: string) => [...expertChangesKeys.all, "detail", id] as const,
};

export function listExpertChanges(params: ExpertChangesParams = {}): Promise<ExpertChangePage> {
  return apiGet(expertChangesPaths.list, { query: params });
}

export function expertChangesPendingCount(): Promise<SuccessResponse<CountOp>> {
  return apiGet(expertChangesPaths.pending);
}

export function getExpertChange(change_request_id: string): Promise<ExpertChangeDetail> {
  return apiGet(expertChangesPaths.one, { path: { change_request_id } });
}

/** Applies the draft as you. 409 `stale` when the live record changed since the expert started. */
export function approveExpertChange(change_request_id: string, note?: string | null): Promise<ExpertChangeDetail> {
  return apiPost(expertChangesPaths.approve, { path: { change_request_id }, body: { note: note || null } });
}

/** Sends the draft back; the note is shown to the expert and their AI helper. */
export function rejectExpertChange(change_request_id: string, note: string): Promise<ExpertChangeDetail> {
  return apiPost(expertChangesPaths.reject, { path: { change_request_id }, body: { note } });
}

export const expertChangesQueries = {
  list: (params?: ExpertChangesParams) =>
    queryOptions({ queryKey: expertChangesKeys.list(params), queryFn: () => listExpertChanges(params) }),
  pending: () =>
    queryOptions({ queryKey: expertChangesKeys.pending(), queryFn: expertChangesPendingCount, refetchInterval: 60_000 }),
  detail: (id: string) => queryOptions({ queryKey: expertChangesKeys.detail(id), queryFn: () => getExpertChange(id) }),
};
