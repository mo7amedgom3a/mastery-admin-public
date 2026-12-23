import { useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { adminForgotPassword } from "@/lib/api/auth/admin-auth";
import { useT } from "@/lib/i18n";
import { Alert, Button, Field } from "@/components/ui/kit";

/** Public: ask for a reset link. The answer is the same whether or not the email has an account. */
export default function ForgotPasswordPage() {
  const t = useT();
  // The sign-in page hands over the email typed there.
  const typed = (useLocation().state as { email?: string } | null)?.email;
  const [email, setEmail] = useState(typed ?? "");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <main className="ma-login">
      <div className="ma-login__card">
        <header>
          <svg className="ma-logo" width="168" height="19" role="img" aria-label={t("ماستري أكاديمي", "Mastery Academy")}>
            <use href="#ma-logo" />
          </svg>
          <h1 className="ma-login__title">{t("نسيت كلمة المرور؟", "Forgot your password?")}</h1>
          <p className="ma-login__lead">
            {t("أدخل بريدك في لوحة الإدارة وسنرسل لك رابطًا لتعيين كلمة مرور جديدة.", "Enter your admin email and we'll send you a link to set a new password.")}
          </p>
        </header>
        {sent ? (
          <div className="ma-form">
            <Alert kind="success" title={t("تحقق من بريدك", "Check your inbox")}>
              {t(
                "إذا كان البريد مسجّلًا في لوحة الإدارة فستصلك رسالة خلال دقائق. الرابط صالح لمدة ساعة ولمرة واحدة.",
                "If the email belongs to an admin account, a message arrives within minutes. The link works once, for one hour.",
              )}
            </Alert>
            <Link className="ma-link" to="/login">{t("العودة لتسجيل الدخول", "Back to sign in")}</Link>
          </div>
        ) : (
          <form
            className="ma-form"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError(null);
              try {
                await adminForgotPassword(email.trim());
                setSent(true);
              } catch {
                setError(t("محاولات كثيرة. انتظر قليلًا ثم حاول مجددًا.", "Too many attempts. Wait a little and try again."));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field id="email" type="email" label={t("البريد الإلكتروني", "Email")} autoComplete="email" dir="ltr" required value={email} onChange={setEmail} />
            {error ? <Alert kind="danger" title={t("تعذّر الإرسال", "Couldn't send")}>{error}</Alert> : null}
            <Button kind="primary" block type="submit" disabled={busy} aria-busy={busy || undefined} label={busy ? t("جارٍ الإرسال…", "Sending…") : t("أرسل الرابط", "Send the link")} />
            <Link className="ma-link" to="/login">{t("العودة لتسجيل الدخول", "Back to sign in")}</Link>
          </form>
        )}
      </div>
    </main>
  );
}
