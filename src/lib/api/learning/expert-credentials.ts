import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPatch, apiPost } from "@/lib/api/client";
import type { QueryParams, RequestBody, SuccessResponse } from "@/lib/api/operation-types";

type BatchesOp = "list_batches_api_v1_admin_experts_credentials_batches_get";
type BatchOp = "get_batch_api_v1_admin_experts_credentials_batches__batch_id__get";
type CreateOp = "create_batch_api_v1_admin_experts_credentials_batches_post";
type ItemOp = "update_item_api_v1_admin_experts_credentials_batches__batch_id__items__item_id__patch";
type AccountsOp = "list_accounts_api_v1_admin_experts_accounts_get";

/** Batches of expert sign-ins to email. Nothing is sent until a super admin approves a batch. */
export type CredentialBatchPage = SuccessResponse<BatchesOp>;
export type CredentialBatch = CredentialBatchPage["items"][number];
export type CredentialBatchDetail = SuccessResponse<BatchOp>;
export type CredentialItem = CredentialBatchDetail["items"][number];
export type CreateCredentialBatch = RequestBody<CreateOp>;
export type UpdateCredentialItem = RequestBody<ItemOp>;
export type ExpertAccountPage = SuccessResponse<AccountsOp>;
export type ExpertAccount = ExpertAccountPage["items"][number];
export type ExpertAccountsParams = QueryParams<AccountsOp>;

export const expertCredentialsPaths = {
  batches: "admin/experts/credentials/batches",
  batch: "admin/experts/credentials/batches/{batch_id}",
  item: "admin/experts/credentials/batches/{batch_id}/items/{item_id}",
  approve: "admin/experts/credentials/batches/{batch_id}/approve",
  cancel: "admin/experts/credentials/batches/{batch_id}/cancel",
  accounts: "admin/experts/accounts",
  account: "admin/experts/accounts/{expert_account_id}",
  resend: "admin/experts/accounts/by-instructor/{instructor_id}/resend",
} as const;

export const expertCredentialsKeys = {
  all: ["learning", "expert-credentials"] as const,
  batches: () => [...expertCredentialsKeys.all, "batches"] as const,
  batch: (id: string) => [...expertCredentialsKeys.all, "batch", id] as const,
  accounts: (params?: ExpertAccountsParams) => [...expertCredentialsKeys.all, "accounts", params ?? {}] as const,
};

export function listCredentialBatches(): Promise<CredentialBatchPage> {
  return apiGet(expertCredentialsPaths.batches, { query: { limit: 50 } });
}

export function getCredentialBatch(batch_id: string): Promise<CredentialBatchDetail> {
  return apiGet(expertCredentialsPaths.batch, { path: { batch_id } });
}

/** Lists every active expert without a sign-in, with the best email found. Sends nothing. */
export function createCredentialBatch(body: CreateCredentialBatch): Promise<CredentialBatchDetail> {
  return apiPost(expertCredentialsPaths.batches, { body });
}

export function updateCredentialItem(batch_id: string, item_id: string, body: UpdateCredentialItem): Promise<CredentialBatchDetail> {
  return apiPatch(expertCredentialsPaths.item, { path: { batch_id, item_id }, body });
}

/** Super admin only: the worker then emails each included expert a sign-in invite (no password). */
export function approveCredentialBatch(batch_id: string): Promise<CredentialBatchDetail> {
  return apiPost(expertCredentialsPaths.approve, { path: { batch_id } });
}

export function cancelCredentialBatch(batch_id: string): Promise<CredentialBatchDetail> {
  return apiPost(expertCredentialsPaths.cancel, { path: { batch_id } });
}

export function listExpertAccounts(params: ExpertAccountsParams = {}): Promise<ExpertAccountPage> {
  return apiGet(expertCredentialsPaths.accounts, { query: params });
}

/** Disabling signs the expert out everywhere at once. */
export function setExpertAccountStatus(expert_account_id: string, status: "active" | "disabled"): Promise<void> {
  return apiPatch(expertCredentialsPaths.account, { path: { expert_account_id }, body: { status } });
}

/** Super admin only: a one-expert batch, approved at once. The expert's open sessions end when it is sent. */
export function resendExpertCredentials(instructor_id: string, email?: string | null): Promise<CredentialBatchDetail> {
  return apiPost(expertCredentialsPaths.resend, { path: { instructor_id }, body: email ? { email } : {} });
}

export const expertCredentialsQueries = {
  batches: () => queryOptions({ queryKey: expertCredentialsKeys.batches(), queryFn: listCredentialBatches }),
  batch: (id: string) =>
    queryOptions({
      queryKey: expertCredentialsKeys.batch(id),
      queryFn: () => getCredentialBatch(id),
      // While the worker sends, keep the counts moving.
      refetchInterval: (query) => (query.state.data?.status === "approved" ? 5_000 : false),
    }),
  accounts: (params?: ExpertAccountsParams) =>
    queryOptions({ queryKey: expertCredentialsKeys.accounts(params), queryFn: () => listExpertAccounts(params) }),
};
