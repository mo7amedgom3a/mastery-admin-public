import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { useAdminAuth } from "@/lib/auth/store";
import { ApiError } from "@/lib/api/client";
import type { AdminLoginRequest } from "@/lib/api/auth/admin-auth";
import { useT } from "@/lib/i18n";
import { Alert, Button, Field } from "@/components/ui/kit";

/** The API asks for the second factor with a 401 whose detail names it (also header `X-Admin-MFA`). */
function mfaState(err: unknown): "required" | "invalid" | null {
  if (!(err instanceof ApiError) || err.status !== 401) return null;
  const detail = String(err.details.detail ?? err.message ?? "");
  if (detail.includes("Invalid two-factor code") || detail.includes("already used")) return "invalid";
  if (detail.includes("Two-factor code required")) return "required";
  return null;
}

/** Only same-app paths (`/oauth/consent?…`), never `//host` or absolute URLs. */
function safeNext(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/";
}

export default function LoginPage() {
  const { login, qaLogin } = useAdminAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [qaMode, setQaMode] = useState(false);
  const [mfaNeeded, setMfaNeeded] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <main className="ma-login">
      <div className="ma-login__card">
        <header>
          <svg className="ma-logo" width="168" height="19" role="img" aria-label={t("ماستري أكاديمي", "Mastery Academy")}>
            <use href="#ma-logo" />
          </svg>
          <h1 className="ma-login__title">{t("تسجيل الدخول إلى لوحة الإدارة", "Sign in to the admin")}</h1>
          <p className="ma-login__lead">
            {t("لمشرفي لوحة الإدارة فقط. حسابات العملاء لا تعمل هنا.", "Back-office admins only. Customer accounts don't work here.")}
          </p>
        </header>
        {params.get("password") === "set" ? (
          <Alert kind="success" title={t("تم حفظ كلمة المرور 🎉", "Password saved 🎉")}>
            {t("سجّل الدخول الآن بكلمة المرور الجديدة.", "Sign in now with your new password.")}
          </Alert>
        ) : null}
        <form
          className="ma-form"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError(null);
            try {
              if (qaMode) await qaLogin({ email, key: password });
              else
                await login({
                  email,
                  password,
                  ...(mfaNeeded && mfaCode ? { mfa_code: mfaCode.replace(/\s/g, "") } : {}),
                } as AdminLoginRequest);
              navigate(safeNext(params.get("next")), { replace: true });
            } catch (err) {
              const mfa = qaMode ? null : mfaState(err);
              if (mfa) {
                setMfaNeeded(true);
                setError(
                  mfa === "invalid" && mfaCode
                    ? t("رمز التحقق غير صحيح أو انتهت صلاحيته.", "The code is wrong or expired.")
                    : null,
                );
                return;
              }
              setError(
                err instanceof ApiError && err.status === 429
                  ? t("محاولات كثيرة فاشلة. انتظر 15 دقيقة ثم حاول مجددًا.", "Too many failed attempts. Wait 15 minutes and try again.")
                  : err instanceof ApiError && err.status === 401
                  ? qaMode
                    ? t("البريد الإلكتروني أو مفتاح QA غير صحيح.", "Wrong QA email or key.")
                    : t("البريد الإلكتروني أو كلمة المرور غير صحيحة. تحقق منهما وحاول مرة أخرى.", "Wrong email or password. Check both and try again.")
                  : err instanceof Error
                    ? err.message
                    : t("فشل تسجيل الدخول.", "Sign-in failed."),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field id="email" type="email" label={t("البريد الإلكتروني", "Email")} autoComplete="email" dir="ltr" required value={email} onChange={setEmail} />
          <Field id="password" type="password" label={qaMode ? t("مفتاح QA", "QA key") : t("كلمة المرور", "Password")} autoComplete={qaMode ? "off" : "current-password"} dir="ltr" required value={password} onChange={setPassword} />
          {mfaNeeded && !qaMode ? (
            <Field
              id="mfa-code"
              label={t("رمز التحقق من تطبيق المصادقة", "Code from your authenticator app")}
              hint={t(
                "أدخل الرمز المكوّن من 6 أرقام، أو أحد رموز الاسترداد (XXXXX-XXXXX) إن فقدت جوالك. كل رمز يعمل مرة واحدة.",
                "Enter the 6-digit code, or one of your recovery codes (XXXXX-XXXXX) if you lost your phone. Each code works once.",
              )}
              autoComplete="one-time-code"
              dir="ltr"
              autoFocus
              required
              value={mfaCode}
              onChange={setMfaCode}
            />
          ) : null}
          {import.meta.env.VITE_QA_LOGIN_ENABLED === "true" ? (
            <button type="button" className="ma-link" onClick={() => { setQaMode(!qaMode); setPassword(""); }}>
              {qaMode ? t("الدخول بكلمة المرور", "Use password") : t("الدخول بحساب QA", "Use QA account")}
            </button>
          ) : null}
          {!qaMode ? (
            <Link className="ma-link" to="/forgot-password">{t("نسيت كلمة المرور؟", "Forgot password?")}</Link>
          ) : null}
          {error ? <Alert kind="danger" title={t("تعذّر تسجيل الدخول", "Couldn't sign in")}>{error}</Alert> : null}
          <Button
            kind="primary"
            block
            type="submit"
            disabled={busy}
            className={busy ? "is-loading" : undefined}
            aria-busy={busy || undefined}
            label={busy ? t("جارٍ الدخول…", "Signing in…") : t("دخول", "Sign in")}
          />
        </form>
      </div>
    </main>
  );
}
