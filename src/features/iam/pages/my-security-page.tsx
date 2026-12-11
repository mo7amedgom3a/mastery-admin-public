import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { activateMfa, disableMfa, enrollMfa, securityKeys, securityQueries, type MfaEnrollment } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button, Card, Dl, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";

/** The signed-in admin's own two-factor sign-in (TOTP authenticator app). */
export default function MySecurityPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const status = useQuery(securityQueries.mfa());
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [code, setCode] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: securityKeys.mfa() });

  const enroll = useMutation({ mutationFn: enrollMfa, onSuccess: setEnrollment });
  const activate = useMutation({
    mutationFn: () => activateMfa(code.replace(/\s/g, "")),
    onSuccess: () => {
      setEnrollment(null);
      setCode("");
      refresh();
    },
  });
  const disable = useMutation({
    mutationFn: () => disableMfa(code.replace(/\s/g, "")),
    onSuccess: () => {
      setCode("");
      refresh();
    },
  });

  const data = status.data;

  return (
    <>
      <PageHead
        title={t("أمان حسابي", "My sign-in security")}
        sub={t(
          "التحقق الثنائي يطلب رمزًا من تطبيق المصادقة (Google Authenticator، Microsoft Authenticator، 1Password…) عند الدخول. بعض السياسات تشترطه للإجراءات الحساسة.",
          "Two-factor sign-in asks for a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…) when you sign in. Some policies require it for sensitive actions.",
        )}
      />
      <Card
        title={t("التحقق الثنائي", "Two-factor sign-in")}
        actions={
          data ? (
            <Badge
              def={
                data.enabled
                  ? { label: { ar: "مفعّل", en: "On" }, tone: "success" }
                  : { label: { ar: "غير مفعّل", en: "Off" }, tone: "warning" }
              }
            />
          ) : null
        }
      >
        {status.isLoading ? (
          <Loading />
        ) : !data ? (
          <ErrorAlert error={status.error} />
        ) : !data.supported ? (
          <Alert kind="info" title={t("غير متاح بعد", "Not available yet")}>
            {t("لم تُفعّل هذه الميزة على الخادم بعد.", "This feature is not enabled on the server yet.")}
          </Alert>
        ) : data.enabled ? (
          <div className="ma-form">
            <Dl
              rows={[
                [t("الجلسة الحالية", "This session"), data.session_verified ? t("تحققت بالرمز", "Verified with a code") : t("بدون رمز", "Without a code")],
              ]}
            />
            <Field
              id="mfa-disable-code"
              label={t("لإيقافه أدخل رمزًا حاليًا", "To turn it off, enter a current code")}
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={setCode}
            />
            <div>
              <Button kind="danger" label={t("إيقاف التحقق الثنائي", "Turn off")} disabled={code.length < 6 || disable.isPending} onClick={() => disable.mutate()} />
            </div>
            <ErrorAlert error={disable.error} title={t("الرمز غير صحيح", "Wrong code")} />
          </div>
        ) : enrollment ? (
          <div className="ma-form">
            <ol className="ma-stack" style={{ gap: 6, paddingInlineStart: 20 }}>
              <li>
                {t("افتح تطبيق المصادقة وأضف حسابًا بالمفتاح التالي، أو ", "Open your authenticator app and add an account with this key, or ")}
                <a href={enrollment.otpauth_uri}>{t("افتح الرابط على جوالك", "open this link on your phone")}</a>.
              </li>
              <li>
                <code dir="ltr" style={{ fontSize: 16, letterSpacing: 2, userSelect: "all" }}>
                  {enrollment.secret.replace(/(.{4})/g, "$1 ").trim()}
                </code>
              </li>
              <li>{t("أدخل الرمز المكوّن من 6 أرقام لتأكيد الإعداد.", "Enter the 6-digit code to confirm.")}</li>
            </ol>
            <Field
              id="mfa-activate-code"
              label={t("الرمز", "Code")}
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onChange={setCode}
            />
            <div className="ma-row" style={{ gap: 8, justifyContent: "flex-start" }}>
              <Button kind="primary" icon="check" label={t("تفعيل", "Turn on")} disabled={code.length < 6 || activate.isPending} onClick={() => activate.mutate()} />
              <Button label={t("إلغاء", "Cancel")} onClick={() => setEnrollment(null)} />
            </div>
            <ErrorAlert error={activate.error} title={t("الرمز غير صحيح", "Wrong code")} />
          </div>
        ) : (
          <div className="ma-form">
            <p className="ma-muted">
              {t(
                "بعد التفعيل ستُطلب منك كلمة المرور ثم رمز من التطبيق عند كل دخول.",
                "Once on, you sign in with your password and then a code from the app.",
              )}
            </p>
            <div>
              <Button kind="primary" icon="lock" label={t("إعداد التحقق الثنائي", "Set up two-factor sign-in")} disabled={enroll.isPending} onClick={() => enroll.mutate()} />
            </div>
            <ErrorAlert error={enroll.error} />
          </div>
        )}
      </Card>
    </>
  );
}
