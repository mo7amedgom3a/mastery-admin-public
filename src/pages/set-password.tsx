import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { ApiError } from "@/lib/api/client";
import { adminPasswordLink, adminSetPassword } from "@/lib/api/auth/admin-auth";
import { useT } from "@/lib/i18n";
import { Alert, Button, Field } from "@/components/ui/kit";

/** Rough strength hint for the new password (the API enforces the real policy). */
function strength(password: string, min: number): 0 | 1 | 2 | 3 {
  if (!password) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  if (password.length < min || kinds < 3) return 1;
  return password.length >= min + 4 && kinds === 4 ? 3 : 2;
}

/**
 * Public page behind the staff welcome email and the forgot-password email: choose a password
 * with a single-use link (`?token=`), then sign in.
 */
export default function SetPasswordPage() {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const link = useQuery({
    queryKey: ["admin-password-link", token],
    queryFn: () => adminPasswordLink(token),
    enabled: token.length >= 20,
    retry: false,
  });
  const info = link.data;
  const min = info?.min_length ?? 12;
  const level = strength(password, min);
  const labels = [
    "",
    t("ضعيفة", "Weak"),
    t("جيدة", "Good"),
    t("قوية جدًا", "Very strong"),
  ];

  const invalid = token.length < 20 || link.isError;

  return (
    <main className="ma-login">
      <div className="ma-login__card">
        <header>
          <svg className="ma-logo" width="168" height="19" role="img" aria-label={t("ماستري أكاديمي", "Mastery Academy")}>
            <use href="#ma-logo" />
          </svg>
          <h1 className="ma-login__title">
            {info?.purpose === "invite"
              ? t(`أهلاً بك ${info.first_name} 🎉`, `Welcome, ${info.first_name} 🎉`)
              : t("تعيين كلمة مرور جديدة", "Set a new password")}
          </h1>
          <p className="ma-login__lead">
            {info?.purpose === "invite"
              ? t("اختر كلمة المرور الخاصة بك لتبدأ استخدام لوحة التحكم الجديدة.", "Choose your password to start using the new dashboard.")
              : t("اختر كلمة مرور جديدة لحسابك في لوحة الإدارة.", "Choose a new password for your admin account.")}
          </p>
        </header>

        {invalid ? (
          <div className="ma-form">
            <Alert kind="danger" title={t("الرابط غير صالح", "This link doesn't work")}>
              {t(
                "انتهت صلاحية الرابط أو استُخدم من قبل. اطلب رابطًا جديدًا من صفحة «نسيت كلمة المرور» أو من المدير العام.",
                "The link has expired or was already used. Ask for a new one from “Forgot password” or from a super admin.",
              )}
            </Alert>
            <Link className="ma-link" to="/forgot-password">{t("نسيت كلمة المرور", "Forgot password")}</Link>
          </div>
        ) : link.isLoading ? (
          <p className="ma-muted">{t("جارٍ التحقق من الرابط…", "Checking the link…")}</p>
        ) : (
          <form
            className="ma-form"
            onSubmit={async (event) => {
              event.preventDefault();
              setError(null);
              if (password !== confirm) {
                setError(t("كلمتا المرور غير متطابقتين.", "The passwords don't match."));
                return;
              }
              setBusy(true);
              try {
                await adminSetPassword(token, password);
                navigate("/login?password=set", { replace: true });
              } catch (err) {
                setError(
                  err instanceof ApiError && err.status === 422
                    ? t(
                        `استخدم ${min} حرفًا على الأقل، مع أحرف كبيرة وصغيرة وأرقام أو رموز، ودون اسم بريدك.`,
                        `Use at least ${min} characters, with upper and lower case letters and numbers or symbols, and not your email name.`,
                      )
                    : err instanceof ApiError && err.status === 404
                      ? t("انتهت صلاحية الرابط أو استُخدم من قبل.", "The link has expired or was already used.")
                      : t("تعذّر حفظ كلمة المرور. حاول مرة أخرى.", "Couldn't save the password. Try again."),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field id="email" type="email" label={t("البريد الإلكتروني", "Email")} dir="ltr" value={info?.email ?? ""} onChange={() => undefined} disabled autoComplete="username" />
            <Field
              id="new-password"
              type="password"
              label={t("كلمة المرور الجديدة", "New password")}
              hint={t(`${min} حرفًا على الأقل، مع أحرف كبيرة وصغيرة وأرقام أو رموز.`, `At least ${min} characters, mixing upper and lower case, numbers or symbols.`)}
              autoComplete="new-password"
              dir="ltr"
              required
              value={password}
              onChange={setPassword}
            />
            {password ? (
              <p className="ma-muted" aria-live="polite">
                {t("قوة كلمة المرور: ", "Strength: ")}
                <strong>{labels[level]}</strong>
              </p>
            ) : null}
            <Field id="confirm-password" type="password" label={t("أعد كتابة كلمة المرور", "Repeat the password")} autoComplete="new-password" dir="ltr" required value={confirm} onChange={setConfirm} />
            {error ? <Alert kind="danger" title={t("تعذّر الحفظ", "Couldn't save")}>{error}</Alert> : null}
            <Button
              kind="primary"
              block
              type="submit"
              disabled={busy}
              aria-busy={busy || undefined}
              label={busy ? t("جارٍ الحفظ…", "Saving…") : t("حفظ والمتابعة لتسجيل الدخول", "Save and go to sign in")}
            />
          </form>
        )}
      </div>
    </main>
  );
}
