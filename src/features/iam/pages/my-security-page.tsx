import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import {
  adminRevokeAllSessions,
  activateMfa,
  disableMfa,
  enrollMfa,
  regenerateRecoveryCodes,
  securityKeys,
  securityQueries,
  type MfaEnrollment,
} from "@/lib/api";
import { useAdminAuth } from "@/lib/auth/store";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button, Card, Dl, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { MyNumberCard } from "@/features/whatsapp/components/my-number-card";

/** The signed-in admin's own two-factor sign-in (TOTP authenticator app). */
export default function MySecurityPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const status = useQuery(securityQueries.mfa());
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const logout = useAdminAuth((state) => state.logout);
  const refresh = () => queryClient.invalidateQueries({ queryKey: securityKeys.mfa() });
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);
  const signOutAll = useMutation({
    mutationFn: adminRevokeAllSessions,
    onSuccess: async () => {
      setConfirmSignOutAll(false);
      // The cookies are already cleared; this only resets the session store and the other tabs.
      await logout().catch(() => undefined);
      navigate("/login", { replace: true });
    },
  });

  const enroll = useMutation({ mutationFn: enrollMfa, onSuccess: setEnrollment });
  const activate = useMutation({
    mutationFn: () => activateMfa(code.replace(/\s/g, "")),
    onSuccess: (result) => {
      setEnrollment(null);
      setCode("");
      setRecoveryCodes(result.recovery_codes ?? null);
      refresh();
    },
  });
  const regenerate = useMutation({
    mutationFn: () => regenerateRecoveryCodes(code.replace(/\s/g, "")),
    onSuccess: (result) => {
      setCode("");
      setRecoveryCodes(result.recovery_codes ?? null);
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
  const required = Boolean(data?.required) || params.get("required") === "1";

  return (
    <>
      <PageHead
        title={t("أمان حسابي", "My sign-in security")}
        sub={t(
          "التحقق الثنائي يطلب رمزًا من تطبيق المصادقة (Google Authenticator، Microsoft Authenticator، 1Password…) عند الدخول. بعض السياسات تشترطه للإجراءات الحساسة.",
          "Two-factor sign-in asks for a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…) when you sign in. Some policies require it for sensitive actions.",
        )}
      />
      {required && data && !data.enabled ? (
        <Alert kind="warning" title={t("التحقق الثنائي مطلوب لدورك", "Your role requires two-factor sign-in")}>
          {t(
            "لديك صلاحيات حساسة (الصلاحيات أو المبالغ أو الإعدادات). فعّل التحقق الثنائي أدناه لتعود إلى بقية صفحات اللوحة.",
            "You hold sensitive permissions (access, money or settings). Turn on two-factor sign-in below to use the rest of the dashboard.",
          )}
        </Alert>
      ) : null}
      {data?.required && data.enabled && !data.session_verified ? (
        // Turned on from another device: this older session never passed a code, so other APIs answer 403.
        <Alert kind="warning" title={t("سجّل الدخول من جديد", "Sign in again")}>
          <p>
            {t(
              "التحقق الثنائي مفعّل على حسابك، لكن هذه الجلسة بدأت بدون رمز. سجّل الدخول مجددًا بالرمز لتفتح بقية صفحات اللوحة.",
              "Two-factor sign-in is on, but this session started without a code. Sign in again with a code to open the rest of the dashboard.",
            )}
          </p>
          <Button
            kind="primary"
            label={t("تسجيل الدخول من جديد", "Sign in again")}
            onClick={() => void logout().catch(() => undefined).finally(() => navigate("/login", { replace: true }))}
          />
        </Alert>
      ) : null}
      {recoveryCodes?.length ? (
        <Card title={t("رموز الاسترداد", "Recovery codes")}>
          <div className="ma-form">
            <Alert kind="info" title={t("احفظها الآن، لن تظهر مرة أخرى", "Save them now: they will not be shown again")}>
              {t(
                "إذا فقدت جوالك فادخل بأحد هذه الرموز بدل رمز التطبيق. كل رمز يعمل مرة واحدة.",
                "If you lose your phone, sign in with one of these instead of an app code. Each works once.",
              )}
            </Alert>
            <pre dir="ltr" style={{ fontSize: 15, letterSpacing: 1, userSelect: "all", columns: 2 }}>
              {recoveryCodes.join("\n")}
            </pre>
            <div>
              <Button label={t("حفظتها", "I saved them")} onClick={() => setRecoveryCodes(null)} />
            </div>
          </div>
        </Card>
      ) : null}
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
                [t("رموز الاسترداد المتبقية", "Recovery codes left"), String(data.recovery_codes_left ?? 0)],
              ]}
            />
            <Field
              id="mfa-manage-code"
              label={t("أدخل رمزًا حاليًا من التطبيق", "Enter a current code from the app")}
              hint={data.required ? t("دورك يتطلب التحقق الثنائي، فلا يمكن إيقافه.", "Your role requires two-factor sign-in, so it cannot be turned off.") : undefined}
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={setCode}
            />
            <div className="ma-row" style={{ gap: 8, justifyContent: "flex-start" }}>
              <Button icon="refresh" label={t("رموز استرداد جديدة", "New recovery codes")} disabled={code.length < 6 || regenerate.isPending} onClick={() => regenerate.mutate()} />
              {data.required ? null : (
                <Button kind="danger" label={t("إيقاف التحقق الثنائي", "Turn off")} disabled={code.length < 6 || disable.isPending} onClick={() => disable.mutate()} />
              )}
            </div>
            <ErrorAlert error={disable.error ?? regenerate.error} title={t("الرمز غير صحيح", "Wrong code")} />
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

      <Card title={t("الجلسات", "Sessions")}>
        <div className="ma-form">
          <p className="ma-muted">
            {t(
              "يُنهي كل جلساتك على كل الأجهزة (وهذه منها)، وكل رموز الذكاء الاصطناعي والتطبيقات المرتبطة باسمك. ستحتاج إلى تسجيل الدخول من جديد.",
              "Ends all your sessions on every device (this one included), and every AI token and connected AI app of yours. You will need to sign in again.",
            )}
          </p>
          <div>
            <Button kind="danger" icon="logout" label={t("تسجيل الخروج من كل الأجهزة", "Sign out from all devices")} onClick={() => setConfirmSignOutAll(true)} />
          </div>
          <ErrorAlert error={signOutAll.error} />
        </div>
      </Card>
      <MyNumberCard />
      <ConfirmModal
        open={confirmSignOutAll}
        onOpenChange={setConfirmSignOutAll}
        title={t("تسجيل الخروج من كل الأجهزة", "Sign out from all devices")}
        message={t(
          "ستنتهي كل جلساتك فورًا، ويتوقف كل رمز ذكاء اصطناعي وكل تطبيق مرتبط باسمك.",
          "All your sessions end now, and every AI token and connected app of yours stops working.",
        )}
        confirmLabel={t("الخروج من الكل", "Sign out everywhere")}
        tone="danger"
        loading={signOutAll.isPending}
        onConfirm={() => signOutAll.mutate()}
      />
    </>
  );
}
