import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { useAdminAuth } from "@/lib/auth/store";
import { ApiError } from "@/lib/api/client";
import type { AdminLoginRequest } from "@/lib/api/auth/admin-auth";
import { useT } from "@/lib/i18n";
import { Alert, Button, Field } from "@/components/ui/kit";

/**
 * The API asks for the second step with a 401 whose detail names it: "emailed" = a code goes to the admin's
 * inbox, "required" = a code from their authenticator app. The API answers "emailed" for a wrong email or password
 * too (so a guess learns nothing) and sends no code, so the text here must never promise one.
 */
function mfaState(err: unknown): "emailed" | "required" | "invalid" | null {
  if (!(err instanceof ApiError) || err.status !== 401) return null;
  const detail = String(err.details.detail ?? err.message ?? "");
  if (detail.includes("Invalid two-factor code") || detail.includes("already used")) return "invalid";
  if (detail.includes("Two-factor code required")) return detail.includes("emailed") ? "emailed" : "required";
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
  const [emailed, setEmailed] = useState(false);
  const [resent, setResent] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const codeStep = mfaNeeded && !qaMode;

  /** Without a code: checks the password and has a code emailed (also how a new one is sent). */
  async function submit(code: string) {
    const resending = codeStep && !code;
    setBusy(true);
    setError(null);
    setResent(false);
    try {
      if (qaMode) await qaLogin({ email, key: password });
      else await login({ email, password, ...(code ? { mfa_code: code } : {}) } as AdminLoginRequest);
      navigate(safeNext(params.get("next")), { replace: true });
    } catch (err) {
      const mfa = qaMode ? null : mfaState(err);
      if (mfa) {
        setMfaNeeded(true);
        if (mfa !== "invalid") setEmailed(mfa === "emailed");
        setMfaCode("");
        setResent(resending && mfa === "emailed");
        setError(mfa === "invalid" ? t("الرمز أو كلمة المرور غير صحيحة، أو انتهت صلاحية الرمز.", "The code or the password is wrong, or the code expired.") : null);
        return;
      }
      const status = err instanceof ApiError ? err.status : 0;
      const detail = err instanceof ApiError ? String(err.details.detail ?? "") : "";
      setError(
        status === 429 && detail.includes("sign-in codes")
          ? t("طلبت رموزًا كثيرة. استخدم آخر رمز وصلك أو انتظر 10 دقائق.", "You asked for too many codes. Use the last one we sent, or wait 10 minutes.")
          : status === 429
            ? t("محاولات كثيرة فاشلة. انتظر 15 دقيقة ثم حاول مجددًا.", "Too many failed attempts. Wait 15 minutes and try again.")
            : status === 503
              ? t("تعذّر إرسال رمز الدخول أو التحقق منه الآن. حاول بعد دقيقة.", "We couldn't send or check the sign-in code right now. Try again in a minute.")
              : status === 401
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
  }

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
          onSubmit={(event) => {
            event.preventDefault();
            void submit(codeStep ? mfaCode.replace(/\s/g, "") : "");
          }}
        >
          {codeStep ? (
            <>
              <Field
                key="mfa-code"
                id="mfa-code"
                label={emailed ? t("رمز الدخول", "Sign-in code") : t("رمز التحقق من تطبيق المصادقة", "Code from your authenticator app")}
                hint={
                  emailed
                    ? t(
                        `إذا كان البريد وكلمة المرور صحيحين فسيصلك خلال دقيقة رمز من 6 أرقام على ${email}.`,
                        `If the email and password are right, a 6-digit code reaches ${email} within a minute.`,
                      )
                    : t(
                        "أدخل الرمز المكوّن من 6 أرقام، أو أحد رموز الاسترداد (XXXXX-XXXXX) إن فقدت جوالك. كل رمز يعمل مرة واحدة.",
                        "Enter the 6-digit code, or one of your recovery codes (XXXXX-XXXXX) if you lost your phone. Each code works once.",
                      )
                }
                autoComplete="one-time-code"
                inputMode={emailed ? "numeric" : undefined}
                dir="ltr"
                autoFocus
                required
                value={mfaCode}
                onChange={setMfaCode}
              />
              {emailed ? (
                <>
                  <Alert kind="info" title={t("لم يصلك الرمز؟", "No code?")}>
                    {t(
                      "ابحث في البريد غير المرغوب. إن لم تجده فالأغلب أن كلمة المرور غير صحيحة، ولا نرسل رمزًا في هذه الحالة: ",
                      "Check your spam folder. If it isn't there, the password is most likely wrong, and then we send no code: ",
                    )}
                    <Link className="ma-link" to="/forgot-password" state={{ email }}>{t("عيّن كلمة مرور جديدة", "set a new password")}</Link>
                  </Alert>
                  <button type="button" className="ma-link" disabled={busy} onClick={() => void submit("")}>
                    {t("إرسال رمز جديد", "Send a new code")}
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className="ma-link"
                disabled={busy}
                onClick={() => {
                  setMfaNeeded(false);
                  setMfaCode("");
                  setPassword("");
                  setError(null);
                  setResent(false);
                }}
              >
                {t("تعديل البريد أو كلمة المرور", "Change the email or password")}
              </button>
              {resent ? (
                <Alert kind="success" title={t("طلبنا رمزًا جديدًا", "New code requested")}>
                  {t("عند وصوله استخدمه وحده؛ الرمز السابق لن يعمل.", "When it arrives, use only that one; the previous code stops working.")}
                </Alert>
              ) : null}
            </>
          ) : (
            <>
              <Field key="email" id="email" type="email" label={t("البريد الإلكتروني", "Email")} autoComplete="email" dir="ltr" required value={email} onChange={setEmail} />
              <Field key="password" id="password" type="password" label={qaMode ? t("مفتاح QA", "QA key") : t("كلمة المرور", "Password")} autoComplete={qaMode ? "off" : "current-password"} dir="ltr" required value={password} onChange={setPassword} />
            </>
          )}
          {import.meta.env.VITE_QA_LOGIN_ENABLED === "true" && !codeStep ? (
            <button type="button" className="ma-link" onClick={() => { setQaMode(!qaMode); setPassword(""); }}>
              {qaMode ? t("الدخول بكلمة المرور", "Use password") : t("الدخول بحساب QA", "Use QA account")}
            </button>
          ) : null}
          {!qaMode && !codeStep ? (
            <Link className="ma-link" to="/forgot-password" state={{ email }}>{t("نسيت كلمة المرور؟", "Forgot password?")}</Link>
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
