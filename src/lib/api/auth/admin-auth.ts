import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost } from "@/lib/api/client";
import type { RequestBody, SuccessResponse } from "@/lib/api/operation-types";

type LoginOp = "admin_login_api_v1_admin_auth_login_post";
type RefreshOp = "admin_refresh_api_v1_admin_auth_refresh_post";
type LogoutOp = "admin_logout_api_v1_admin_auth_logout_post";
type MeOp = "admin_me_api_v1_admin_me_get";

export type AdminLoginRequest = RequestBody<LoginOp>;
export type AdminRefreshRequest = RequestBody<RefreshOp>;
export type AdminLogoutRequest = RequestBody<LogoutOp>;
export type AdminAuthResponse = SuccessResponse<LoginOp>;
export type AdminTokenPair = AdminAuthResponse["tokens"];
/** The signed-in admin's profile (also `GET /admin/me`). */
export type AdminProfile = SuccessResponse<MeOp>;
export type AdminWho = AdminProfile;

export const authPaths = {
  login: "admin/auth/login",
  qaLogin: "admin/auth/qa/login",
  refresh: "admin/auth/refresh",
  logout: "admin/auth/logout",
  me: "admin/me",
  forgotPassword: "admin/auth/password/forgot",
  passwordLink: "admin/auth/password/link",
  setPassword: "admin/auth/password/set",
  revokeAllSessions: "admin/auth/sessions/revoke-all",
} as const;

export const authKeys = {
  all: ["auth"] as const,
  me: () => [...authKeys.all, "me"] as const,
};

export function adminLogin(body: AdminLoginRequest): Promise<AdminAuthResponse> {
  return apiPost(authPaths.login, { body });
}

export function adminQALogin(body: { email: string; key: string }): Promise<AdminAuthResponse> {
  return apiPost(authPaths.qaLogin, { body });
}

export function adminRefresh(body: AdminRefreshRequest = {}): Promise<AdminAuthResponse> {
  return apiPost(authPaths.refresh, { body });
}

export function adminLogout(body: AdminLogoutRequest = {}): Promise<void> {
  return apiPost(authPaths.logout, { body });
}

/** What a set-password link is for (welcome invite or reset). 404 when invalid, used or expired. */
export type AdminPasswordLinkInfo = {
  purpose: "invite" | "reset";
  email: string;
  first_name: string;
  expires_at: string;
  min_length: number;
};

/** Always 202: the API never says whether the email has an admin account. */
export function adminForgotPassword(email: string): Promise<{ accepted: boolean }> {
  return apiPost(authPaths.forgotPassword, { body: { email } });
}

export function adminPasswordLink(token: string): Promise<AdminPasswordLinkInfo> {
  return apiPost(authPaths.passwordLink, { body: { token } });
}

export function adminSetPassword(token: string, password: string): Promise<void> {
  return apiPost(authPaths.setPassword, { body: { token, password } });
}

/**
 * Sign out from all devices (204): ends every session of the signed-in admin, this one included, and every AI token
 * and connected AI app of theirs (SEC-04). The admin cookies are cleared.
 */
export function adminRevokeAllSessions(): Promise<void> {
  return apiPost(authPaths.revokeAllSessions);
}

export function adminMe(): Promise<AdminProfile> {
  return apiGet(authPaths.me);
}

export const authQueries = {
  me: () => queryOptions({ queryKey: authKeys.me(), queryFn: adminMe, staleTime: 60_000 }),
};
