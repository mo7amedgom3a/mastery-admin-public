/**
 * Authenticator-app two-factor sign-in (TOTP). Hidden for now: admins get a code by email after their
 * password (backend `ADMIN_LOGIN_SECOND_FACTOR=email`). Set to true together with
 * `ADMIN_LOGIN_SECOND_FACTOR=authenticator` to bring its screens back.
 */
export const AUTHENTICATOR_MFA_VISIBLE: boolean = false;
