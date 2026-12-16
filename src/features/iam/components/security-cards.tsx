import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { resetAdminMfa, securityKeys, securityQueries } from "@/lib/api";
import { AUTHENTICATOR_MFA_VISIBLE } from "@/config/features";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Bars, Button, Card, Dl, ErrorAlert, Loading } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";

import { severityBadge } from "./policy-utils";

export function RiskBadge({ level, score }: { level: string; score: number }) {
  return <Badge def={{ ...severityBadge(level), label: { ar: `خطورة ${score}`, en: `Risk ${score}` } }} />;
}

/** Employee audit for one admin: risk + reasons, activity by hour, refusals, unused permissions. */
export function AdminSecurityCard({ adminUserId, isSuper }: { adminUserId: string; isSuper: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const activity = useQuery(securityQueries.activity(adminUserId, 30));
  const unused = useQuery(securityQueries.unused(adminUserId));
  const [resetting, setResetting] = useState(false);
  const reset = useMutation({
    mutationFn: () => resetAdminMfa(adminUserId),
    onSuccess: () => {
      setResetting(false);
      queryClient.invalidateQueries({ queryKey: securityKeys.all });
    },
  });

  const data = activity.data;
  const signals = data?.signals ?? {};
  const num = (key: string) => Number(signals[key] ?? 0);

  return (
    <Card
      className="ma-section-gap"
      title={t("النشاط والأمن (30 يومًا)", "Activity & security (30 days)")}
      actions={
        data ? (
          <span className="ma-row" style={{ gap: 8 }}>
            <RiskBadge level={data.level} score={data.score} />
            {AUTHENTICATOR_MFA_VISIBLE ? (
              <Badge
                def={
                  data.admin.mfa_enabled
                    ? { label: { ar: "تحقق ثنائي مفعّل", en: "MFA on" }, tone: "success" }
                    : { label: { ar: "بلا تحقق ثنائي", en: "No MFA" }, tone: data.admin.privileged ? "danger" : "warning" }
                }
              />
            ) : null}
            {AUTHENTICATOR_MFA_VISIBLE && isSuper && data.admin.mfa_enabled ? (
              <Button sm kind="ghost" icon="refresh" label={t("إعادة ضبط التحقق الثنائي", "Reset MFA")} onClick={() => setResetting(true)} />
            ) : null}
          </span>
        ) : null
      }
    >
      {activity.isLoading ? (
        <Loading />
      ) : data ? (
        <div className="ma-stack">
          {data.reasons.length ? (
            <Alert kind={data.level === "high" ? "danger" : data.level === "medium" ? "warning" : "info"} title={t("لماذا هذه الدرجة", "Why this score")}>
              {data.reasons.map((reason) => t(reason.label.ar ?? reason.code, reason.label.en ?? reason.code)).join(" · ")}
            </Alert>
          ) : null}
          <div className="ma-cols ma-cols--2">
            <Dl
              rows={[
                [t("إجراءات كتابة", "Writes"), num("writes")],
                [t("قراءات حساسة", "Sensitive reads"), num("sensitive_reads")],
                [t("خارج ساعات العمل", "Off-hours actions"), num("off_hours_actions")],
                [t("تصديرات", "Exports"), num("exports")],
                [t("طلبات مرفوضة", "Refused requests"), num("denials")],
                [t("تغييرات على صلاحياته بنفسه", "Self privilege changes"), num("self_privilege_changes")],
                [t("أيام منذ آخر دخول", "Days since last sign-in"), data.admin.days_since_login ?? "—"],
              ]}
            />
            <div>
              <strong className="ma-cell-sub">{t("النشاط حسب الساعة (الرياض)", "Activity by hour (Riyadh)")}</strong>
              <Bars
                rows={data.hours_local
                  .filter((row) => row.count > 0)
                  .map((row) => ({ label: `${String(row.hour).padStart(2, "0")}:00`, value: row.count }))}
              />
            </div>
          </div>
          {unused.data ? (
            <div>
              <strong>{t("الصلاحيات غير المستخدمة (90 يومًا)", "Unused permissions (90 days)")}</strong>
              {unused.data.super_admin ? (
                <p className="ma-cell-sub" dir="ltr">
                  {t("مشرف عام. الصلاحيات التي يستخدمها فعلًا: ", "Super admin. Scopes actually used: ")}
                  {(unused.data.suggested_scopes ?? []).join(", ") || "—"}
                </p>
              ) : (
                <p className="ma-cell-sub" dir="ltr">{unused.data.unused.join(", ") || t("لا شيء", "None")}</p>
              )}
              <p className="ma-muted">{unused.data.note}</p>
            </div>
          ) : null}
        </div>
      ) : (
        <ErrorAlert error={activity.error} title={t("تعذّر تحميل النشاط", "Couldn't load activity")} />
      )}
      <ErrorAlert error={reset.error} />
      <ConfirmModal
        open={resetting}
        onOpenChange={setResetting}
        tone="danger"
        title={t("إعادة ضبط التحقق الثنائي", "Reset two-factor sign-in")}
        message={t(
          "يُلغى التحقق الثنائي لهذا المشرف (جهاز مفقود). سيدخل بكلمة المرور فقط حتى يفعّله من جديد.",
          "This admin's two-factor sign-in is removed (lost device). They sign in with the password only until they enrol again.",
        )}
        confirmLabel={t("إعادة الضبط", "Reset")}
        loading={reset.isPending}
        onConfirm={() => reset.mutate()}
      />
    </Card>
  );
}

/** Customer behaviour risk: score, level and the reasons behind it. */
export function CustomerRiskCard({ customerId }: { customerId: string }) {
  const t = useT();
  const risk = useQuery(securityQueries.customer(customerId));
  if (risk.isLoading || !risk.data) return null;
  const data = risk.data;
  return (
    <Card
      className="ma-section-gap"
      title={t("سلوك الحساب (30 يومًا)", "Account behaviour (30 days)")}
      actions={<RiskBadge level={data.level} score={data.score} />}
    >
      {data.reasons.length ? (
        <ul className="ma-stack" style={{ gap: 4 }}>
          {data.reasons.map((reason) => (
            <li key={reason.code} className="ma-row" style={{ justifyContent: "space-between" }}>
              <span>{t(reason.label.ar ?? reason.code, reason.label.en ?? reason.code)}</span>
              <span className="ma-num ma-muted">+{reason.points}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ma-muted">{t("لا مؤشرات خطر.", "No risk signals.")}</p>
      )}
      <p className="ma-muted">
        {t("الدرجة مؤشر للمراجعة وليست دليلًا.", "A score is a lead to review, not proof.")}
      </p>
    </Card>
  );
}
