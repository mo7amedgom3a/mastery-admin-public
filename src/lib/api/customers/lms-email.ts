import { apiGet, apiPut } from "@/lib/api/client";
import type { QueryParams, SuccessResponse } from "@/lib/api/operation-types";

/*
 * LMS e-mail confirmation (`/admin/lms-accounts/…`): the LMS refuses to sign in an account whose e-mail is
 * not confirmed (`AspNetUsers.EmailConfirmed = 0`) and the customer only sees the generic sign-in error.
 * Accounts are addressed by their LMS user id (= the legacy user id). Writes go to the live LMS; audited.
 */

type ListOp = "list_unconfirmed_api_v1_admin_lms_accounts_unconfirmed_emails_get";
type GetOp = "get_email_confirmation_api_v1_admin_lms_accounts__lms_user_id__email_confirmation_get";
type ConfirmManyOp = "confirm_many_api_v1_admin_lms_accounts_email_confirmation_put";

export type LmsEmailAccount = SuccessResponse<GetOp>;
export type LmsEmailAccountPage = SuccessResponse<ListOp>;
export type LmsUnconfirmedParams = QueryParams<ListOp>;
export type LmsEmailConfirmResult = SuccessResponse<ConfirmManyOp>;

const base = "admin/lms-accounts";

export const lmsEmailKeys = {
  all: ["lms-email"] as const,
  list: (params: LmsUnconfirmedParams) => [...lmsEmailKeys.all, "list", params] as const,
  account: (lmsUserId: number) => [...lmsEmailKeys.all, "account", lmsUserId] as const,
};

/** `GET /admin/lms-accounts/unconfirmed-emails` — accounts the LMS will not sign in (learners only by default). */
export function listLmsUnconfirmedEmails(params: LmsUnconfirmedParams = {}): Promise<LmsEmailAccountPage> {
  return apiGet(`${base}/unconfirmed-emails`, { query: params });
}

export function getLmsEmailConfirmation(lmsUserId: number): Promise<LmsEmailAccount> {
  return apiGet(`${base}/{lms_user_id}/email-confirmation`, { path: { lms_user_id: lmsUserId } });
}

/** `PUT /admin/lms-accounts/{id}/email-confirmation` — writes `EmailConfirmed` on the live LMS. Audited. */
export function setLmsEmailConfirmation(lmsUserId: number, confirmed: boolean): Promise<LmsEmailAccount> {
  return apiPut(`${base}/{lms_user_id}/email-confirmation`, { path: { lms_user_id: lmsUserId }, body: { confirmed } });
}

/** `PUT /admin/lms-accounts/email-confirmation` — up to 200 accounts at once. Audited per account. */
export function confirmLmsEmails(lmsUserIds: number[]): Promise<LmsEmailConfirmResult> {
  return apiPut(`${base}/email-confirmation`, { body: { lms_user_ids: lmsUserIds } });
}
