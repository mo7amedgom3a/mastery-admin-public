import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { emailKeys, emailQueries, setCustomerEmailPref, type CustomerEmailPref } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Badge, Button, Card, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { LOG_STATUS, studioError } from "@/features/emails/lib";
import { LogDetailModal } from "@/features/emails/pages/email-log-page";

const SOURCE: Record<CustomerEmailPref["source"], { ar: string; en: string }> = {
  customer: { ar: "العميل", en: "the customer" },
  admin: { ar: "الفريق", en: "staff" },
  unsubscribe: { ar: "رابط إلغاء الاشتراك", en: "the unsubscribe link" },
};

/**
 * A customer's e-mail settings: which learning and marketing e-mails are stopped (and by whom), the last ten
 * e-mails they got, and stop / allow with a reason. Transactional and security e-mails always go out. Staff
 * can lift only a stop staff set: a customer's own opt-out or unsubscribe is theirs to undo.
 */
export function CustomerEmailsCard({ customerId }: { customerId: string }) {
  const t = useT();
  const queryClient = useQueryClient();
  const canWrite = useCan("emails.write");
  const settings = useQuery(emailQueries.customer(customerId));
  const [editing, setEditing] = useState<{ scope: string; label: string; allowed: boolean } | null>(null);
  const [reason, setReason] = useState("");
  const [openLog, setOpenLog] = useState<string | null>(null);

  const change = useMutation({
    mutationFn: (body: { scope_key: string; allowed: boolean | null; reason?: string | null }) => setCustomerEmailPref(customerId, body),
    onSuccess: (next) => {
      queryClient.setQueryData(emailKeys.customer(customerId), next);
      setEditing(null);
      setReason("");
      toast.success(t("حُفظ", "Saved"));
    },
    onError: (error) => toast.error(t("تعذّر الحفظ", "Couldn't save"), studioError(error)?.message),
  });

  const data = settings.data;
  const prefs = new Map((data?.prefs ?? []).map((pref) => [pref.scope_key, pref]));
  const stopped = data?.scopes.filter((scope) => prefs.get(scope.scope_key)?.allowed === false) ?? [];
  const others = data?.scopes.filter((scope) => prefs.get(scope.scope_key)?.allowed !== false) ?? [];

  return (
    <Card
      title={t("الرسائل", "E-mails")}
      actions={<Button sm kind="ghost" icon="history" href={`/emails/log?customer_id=${customerId}`} label={t("كل الرسائل", "All e-mails")} />}
    >
      {settings.isLoading ? <Loading /> : null}
      <ErrorAlert error={settings.error} />
      {data ? (
        <div className="ma-em-stack">
          <p className="ma-em-stat">
            {t(`${formatNumber(data.total_sent)} رسالة في السجل.`, `${formatNumber(data.total_sent)} e-mails in the log.`)}{" "}
            {t("رسائل الطلبات والأمان تصل دائمًا.", "Order and security e-mails always go out.")}
          </p>

          {stopped.length ? (
            <ul className="ma-em-findings">
              {stopped.map((scope) => {
                const pref = prefs.get(scope.scope_key)!;
                return (
                  <li key={scope.scope_key} className="is-warning">
                    <div className="ma-em-row" style={{ justifyContent: "space-between" }}>
                      <span>
                        <strong>{scope.label}</strong> · {t("أوقفها", "Stopped by")} {t(SOURCE[pref.source].ar, SOURCE[pref.source].en)}
                        {pref.updated_by_name ? ` (${pref.updated_by_name})` : ""} · {formatDateTime(pref.updated_at)}
                        {pref.reason ? ` — ${pref.reason}` : ""}
                      </span>
                      {pref.source !== "admin" ? (
                        <span className="ma-em-stat">{t("يعيدها العميل من إعداداته فقط.", "Only the customer can turn it back on.")}</span>
                      ) : canWrite ? (
                        <Button sm label={t("السماح", "Allow")} disabled={change.isPending} onClick={() => setEditing({ scope: scope.scope_key, label: scope.label, allowed: true })} />
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="ma-em-stat">{t("كل الرسائل مفعّلة لهذا العميل.", "Every e-mail is on for this customer.")}</p>
          )}

          {canWrite && others.length ? (
            <StopPicker
              options={others.map((scope) => [scope.scope_key, scope.label])}
              onPick={(scope, label) => setEditing({ scope, label, allowed: false })}
            />
          ) : null}

          {data.recent.length ? (
            <ul className="ma-em-findings">
              {data.recent.map((row) => (
                <li key={row.log_id}>
                  <div className="ma-em-row" style={{ justifyContent: "space-between" }}>
                    <div className="ma-em-type">
                      <button type="button" className="ma-link" onClick={() => setOpenLog(row.log_id)}>
                        {row.subject}
                      </button>
                      <small>
                        {row.type_title} · {formatDateTime(row.sent_at ?? row.created_at)}
                      </small>
                    </div>
                    <Badge def={LOG_STATUS[row.status]} />
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <Modal
        open={editing !== null}
        onOpenChange={(open) => (open ? null : setEditing(null))}
        title={editing?.allowed ? t("السماح بهذه الرسائل؟", "Allow these e-mails?") : t("إيقاف هذه الرسائل؟", "Stop these e-mails?")}
        description={editing?.label}
        footer={
          <>
            <Button
              kind="primary"
              label={editing?.allowed ? t("السماح", "Allow") : t("إيقاف", "Stop")}
              disabled={change.isPending || (!editing?.allowed && !reason.trim())}
              onClick={() =>
                editing &&
                change.mutate(
                  editing.allowed
                    ? { scope_key: editing.scope, allowed: null }
                    : { scope_key: editing.scope, allowed: false, reason: reason.trim() },
                )
              }
            />
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setEditing(null)} />
          </>
        }
      >
        <Field
          id="pref-reason"
          type="textarea"
          rows={3}
          label={t("السبب", "Reason")}
          hint={editing?.allowed ? t("اختياري.", "Optional.") : t("مثال: طلب العميل عبر الدعم.", "E.g. the customer asked through support.")}
          value={reason}
          onChange={setReason}
          required={!editing?.allowed}
          maxLength={300}
        />
      </Modal>
      {openLog ? <LogDetailModal logId={openLog} onClose={() => setOpenLog(null)} /> : null}
    </Card>
  );
}

function StopPicker({ options, onPick }: { options: [string, string][]; onPick: (scope: string, label: string) => void }) {
  const t = useT();
  const [scope, setScope] = useState(options[0][0]);
  const current = options.find(([key]) => key === scope) ?? options[0];
  return (
    <div className="ma-em-row" style={{ alignItems: "flex-end" }}>
      <div style={{ flex: "1 1 220px" }}>
        <Field id="stop-scope" label={t("إيقاف رسائل", "Stop e-mails")} value={current[0]} onChange={setScope} options={options} />
      </div>
      <Button kind="secondary" label={t("إيقاف…", "Stop…")} onClick={() => onPick(current[0], current[1])} />
    </div>
  );
}
