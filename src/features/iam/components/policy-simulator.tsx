import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import {
  accessQueries,
  securityQueries,
  simulatePolicy,
  type PolicyDecision,
  type PolicyStatement,
  type SimulateResponse,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button, Card, ErrorAlert } from "@/components/ui/kit";
import { SearchSelect } from "@/components/ui/search-select";
import { SelectField } from "@/components/ui/select";

import { cleanStatements, reasonLabel, statementSummary } from "./policy-utils";

export function DecisionBadge({ decision }: { decision: PolicyDecision }) {
  return (
    <Badge
      def={{
        label: decision.allowed ? { ar: "مسموح", en: "Allowed" } : { ar: "مرفوض", en: "Denied" },
        tone: decision.allowed ? "success" : "danger",
      }}
    />
  );
}

/**
 * "Can this admin do X (on this record, from this country, at this time, with MFA)?" — and, with
 * `draftStatements`, the same question as if a policy's statements were already changed.
 */
export function PolicySimulator({
  draftPolicyId,
  draftStatements,
  defaultActions,
  compact,
}: {
  draftPolicyId?: string;
  draftStatements?: PolicyStatement[];
  defaultActions?: string[];
  compact?: boolean;
}) {
  const t = useT();
  const directory = useQuery(accessQueries.directory());
  const vocabulary = useQuery(securityQueries.vocabulary());
  const [adminId, setAdminId] = useState("");
  const [actions, setActions] = useState((defaultActions ?? []).join(", "));
  const [resourceType, setResourceType] = useState("");
  const [resourceId, setResourceId] = useState("");
  const [country, setCountry] = useState("");
  const [time, setTime] = useState("");
  const [mfa, setMfa] = useState<"" | "yes" | "no">("");
  const [useDraft, setUseDraft] = useState(Boolean(draftStatements));
  const [result, setResult] = useState<SimulateResponse | null>(null);

  const run = useMutation({
    mutationFn: () => {
      let now: string | undefined;
      if (time) {
        const today = new Date();
        const [hours, minutes] = time.split(":");
        today.setHours(Number(hours), Number(minutes), 0, 0);
        now = today.toISOString();
      }
      return simulatePolicy({
        admin_user_id: adminId,
        actions: actions.split(",").map((item) => item.trim()).filter(Boolean),
        resource_type: resourceType && resourceId ? resourceType : null,
        resource_id: resourceType && resourceId ? resourceId : null,
        context: {
          ...(country ? { country: country.toUpperCase() } : {}),
          ...(now ? { now } : {}),
          ...(mfa ? { mfa: mfa === "yes" } : {}),
        },
        ...(useDraft && draftStatements
          ? { draft_policy_id: draftPolicyId ?? null, draft_statements: cleanStatements(draftStatements) }
          : {}),
      });
    },
    onSuccess: setResult,
  });

  const valid = Boolean(adminId) && actions.trim().length > 0;

  const body = (
    <div className="ma-form">
      <div className="ma-cols ma-cols--2">
        <label className="ma-field">
          <span className="ma-label">{t("المشرف", "Admin")}</span>
          <SearchSelect
            label={t("المشرف", "Admin")}
            value={adminId}
            onChange={setAdminId}
            size="md"
            fullWidth
            placeholder={t("اختر مشرفًا", "Pick an admin")}
            options={(directory.data ?? []).map((user) => ({
              value: user.admin_user_id,
              label: user.full_name || user.email,
              description: user.email,
            }))}
          />
        </label>
        <label className="ma-field">
          <span className="ma-label">{t("الإجراءات", "Actions")}</span>
          <input
            className="ma-input"
            dir="ltr"
            value={actions}
            onChange={(event) => setActions(event.target.value)}
            placeholder="admin:payments:refund"
          />
        </label>
      </div>
      <div className="ma-cols ma-cols--4">
        <label className="ma-field">
          <span className="ma-label">{t("نوع السجل", "Record type")}</span>
          <SelectField
            label={t("نوع السجل", "Record type")}
            size="md"
            value={resourceType}
            onChange={setResourceType}
            options={[
              { value: "", label: t("بدون سجل", "No record") },
              ...(vocabulary.data?.resource_types ?? []).map((type) => ({
                value: type.key,
                label: t(type.label.ar ?? type.key, type.label.en ?? type.key),
              })),
            ]}
          />
        </label>
        <label className="ma-field">
          <span className="ma-label">{t("معرّف السجل", "Record id")}</span>
          <input className="ma-input" dir="ltr" value={resourceId} onChange={(event) => setResourceId(event.target.value)} disabled={!resourceType} />
        </label>
        <label className="ma-field">
          <span className="ma-label">{t("الدولة", "Country")}</span>
          <input className="ma-input" dir="ltr" maxLength={2} value={country} onChange={(event) => setCountry(event.target.value)} placeholder="SA" />
        </label>
        <label className="ma-field">
          <span className="ma-label">{t("الوقت (الرياض)", "Time (Riyadh)")}</span>
          <input className="ma-input" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
        </label>
      </div>
      <div className="ma-row" style={{ gap: 12, flexWrap: "wrap", justifyContent: "flex-start" }}>
        <SelectField
          label={t("التحقق الثنائي", "MFA")}
          value={mfa}
          onChange={setMfa}
          options={[
            { value: "", label: t("التحقق الثنائي: كما هو", "MFA: as is") },
            { value: "yes", label: t("بتحقق ثنائي", "With MFA") },
            { value: "no", label: t("بدون تحقق ثنائي", "Without MFA") },
          ]}
        />
        {draftStatements ? (
          <label className="ma-check">
            <input type="checkbox" checked={useDraft} onChange={(event) => setUseDraft(event.target.checked)} />
            <span>{t("اختبر التعديلات غير المحفوظة", "Test the unsaved changes")}</span>
          </label>
        ) : null}
        <Button
          kind="primary"
          icon="play"
          label={run.isPending ? t("جارٍ الفحص…", "Checking…") : t("افحص", "Check")}
          disabled={!valid || run.isPending}
          onClick={() => run.mutate()}
        />
      </div>
      <ErrorAlert error={run.error} title={t("تعذّر تشغيل المحاكاة", "Couldn't run the simulation")} />
      {result ? <SimulationResult result={result} /> : null}
    </div>
  );

  return compact ? body : <Card title={t("محاكي السياسات", "Policy simulator")}>{body}</Card>;
}

function SimulationResult({ result }: { result: SimulateResponse }) {
  const t = useT();
  const reason = reasonLabel(result.decision.reason);
  return (
    <div className="ma-stack">
      <Alert
        kind={result.decision.allowed ? "success" : "danger"}
        title={`${result.decision.allowed ? t("مسموح", "Allowed") : t("مرفوض", "Denied")} — ${t(reason.ar, reason.en)}`}
      >
        {result.decision.resource ? <span dir="ltr">{result.decision.resource}</span> : null}
      </Alert>
      {result.per_action.length > 1 ? (
        <ul className="ma-stack" style={{ gap: 4 }}>
          {result.per_action.map((decision) => (
            <li key={decision.action} className="ma-row" style={{ justifyContent: "flex-start", gap: 8 }}>
              <DecisionBadge decision={decision} />
              <span dir="ltr">{decision.action}</span>
              <span className="ma-muted">{t(reasonLabel(decision.reason).ar, reasonLabel(decision.reason).en)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {result.decision.matched.length ? (
        <div>
          <strong>{t("البنود التي حسمت القرار", "Statements that decided it")}</strong>
          <ul>
            {result.decision.matched.map((statement, index) => (
              <li key={index} dir="ltr" className="ma-cell-sub">
                {statement.source_name ? `[${statement.source_name}] ` : ""}
                {statementSummary(statement)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
