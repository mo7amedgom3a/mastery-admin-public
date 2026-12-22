import { useMutation } from "@tanstack/react-query";

import { adminAiEmailCodeError, sendAdminAiEmailCode } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { useT } from "@/lib/i18n";
import { Alert, Button, Field } from "@/components/ui/kit";

/**
 * SEC-04: a full-access or never-expiring AI token / connection needs a short code emailed to the admin.
 * Send the code, type it, then submit the form with it as `email_code`. `submitError` is the form's last error:
 * a wrong or expired code is shown here.
 */
export function EmailCodeStep({
  id,
  code,
  onCodeChange,
  submitError,
  disabled,
}: {
  id: string;
  code: string;
  onCodeChange: (code: string) => void;
  submitError?: unknown;
  disabled?: boolean;
}) {
  const t = useT();
  const send = useMutation({ mutationFn: sendAdminAiEmailCode });
  const codeError = adminAiEmailCodeError(submitError);
  const sendStatus = send.error instanceof ApiError ? send.error.status : null;

  return (
    <div className="ma-field" style={{ gap: 6 }}>
      <Alert kind="info" title={t("تأكيد بالبريد مطلوب", "Email confirmation required")}>
        {t(
          "الوصول الكامل أو بلا انتهاء يحتاج رمزًا نرسله إلى بريدك. أرسل الرمز ثم اكتبه هنا.",
          "Full access or no end date needs a code we email you. Send the code, then type it here.",
        )}
      </Alert>
      <div className="ma-cell-flex" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 160px" }}>
          <Field
            id={id}
            label={t("رمز البريد", "Email code")}
            value={code}
            onChange={(value) => onCodeChange(value.trim())}
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={20}
            dir="ltr"
            disabled={disabled}
            error={
              codeError === "email_code_invalid"
                ? t("الرمز غير صحيح أو انتهت صلاحيته؛ اطلب رمزًا جديدًا.", "The code is wrong or expired; ask for a new one.")
                : codeError === "email_code_required"
                  ? t("أرسل الرمز واكتبه أولًا.", "Send the code and type it first.")
                  : undefined
            }
          />
        </div>
        <Button
          kind="secondary"
          icon="mail"
          label={
            send.isPending
              ? t("جارٍ الإرسال…", "Sending…")
              : send.isSuccess
                ? t("إعادة الإرسال", "Send again")
                : t("أرسل الرمز", "Send code")
          }
          disabled={disabled || send.isPending}
          onClick={() => send.mutate()}
        />
      </div>
      {send.isSuccess ? (
        <p className="ma-help" style={{ margin: 0 }} role="status">
          {t(`أُرسل الرمز إلى بريدك، صالح ${send.data.minutes} دقيقة.`, `Code sent to your email, valid for ${send.data.minutes} minutes.`)}
        </p>
      ) : null}
      {send.isError ? (
        <p className="ma-help ma-help--error" style={{ margin: 0 }} role="alert">
          {sendStatus === 429
            ? t("طلبت رموزًا كثيرة؛ انتظر قليلًا ثم أعد المحاولة.", "Too many codes requested; wait a little and try again.")
            : sendStatus === 503
              ? t("البريد غير متاح الآن، فلا يمكن إرسال الرمز.", "Email is unavailable right now, so the code can't be sent.")
              : t("تعذّر إرسال الرمز.", "Couldn't send the code.")}
        </p>
      ) : null}
    </div>
  );
}
