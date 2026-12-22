import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { createEmailRule, emailKeys, emailQueries, type EmailRuleCategory, type EmailRuleRow } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { CATEGORY_TONE, RULE_STATUS, studioError } from "@/features/emails/lib";

/** Staff rules: "when <event> happens (and conditions hold), send our message". */
export function EmailRulesPage() {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canWrite = useCan("emails.write");
  const rules = useQuery(emailQueries.rules());
  const events = useQuery(emailQueries.events());
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [trigger, setTrigger] = useState("");
  const [category, setCategory] = useState<EmailRuleCategory>("learning");

  const create = useMutation({
    mutationFn: () =>
      createEmailRule({ name: name.trim(), trigger_event: trigger || events.data?.events[0]?.name || "", category }),
    onSuccess: (rule) => {
      void queryClient.invalidateQueries({ queryKey: emailKeys.rules() });
      navigate(`/emails/rules/${rule.rule_id}`);
    },
  });

  const columns: Column<EmailRuleRow>[] = [
    {
      key: "name",
      header: t("القاعدة", "Rule"),
      cell: (row) => (
        <div className="ma-em-type">
          <AppLink to={`/emails/rules/${row.rule_id}`}>{row.name}</AppLink>
          <small>
            {t("عند: ", "On: ")}
            {row.trigger_title}
            {row.conditions.length ? t(` · ${row.conditions.length} شروط`, ` · ${row.conditions.length} conditions`) : ""}
          </small>
        </div>
      ),
    },
    {
      key: "status",
      header: t("الحالة", "Status"),
      cell: (row) => (
        <div className="ma-em-chips">
          <Badge def={RULE_STATUS[row.status]} />
          <Badge def={{ label: { ar: row.category === "marketing" ? "تسويق" : "تعلّم", en: row.category }, tone: CATEGORY_TONE[row.category] }} />
        </div>
      ),
    },
    {
      key: "sent",
      header: t("أُرسلت (30 يومًا)", "Sent (30 days)"),
      cell: (row) => <span className="ma-em-stat">{formatNumber(row.sent_30d ?? 0)}</span>,
      sortValue: (row) => row.sent_30d ?? 0,
    },
    {
      key: "pending",
      header: t("بانتظار الإرسال", "Waiting"),
      cell: (row) => <span className="ma-em-stat">{formatNumber(row.pending ?? 0)}</span>,
      sortValue: (row) => row.pending ?? 0,
    },
    {
      key: "updated",
      header: t("آخر تعديل", "Updated"),
      cell: (row) => <span className="ma-em-stat">{formatDateTime(row.updated_at)}</span>,
      sortValue: (row) => row.updated_at,
    },
  ];

  const eventOptions = (events.data?.events ?? []).map((event): [string, string] => [event.name, event.title]);

  return (
    <>
      <PageHead
        title={t("قواعد الإرسال", "Sending rules")}
        sub={t(
          "أرسل رسالة من كتابتك عند حدث معيّن، لعملاء تختارهم بالشروط، في الوقت المناسب.",
          "Send a message you write when something happens, to the customers your conditions pick, at the right time.",
        )}
        actions={canWrite ? <Button kind="primary" icon="plus" label={t("قاعدة جديدة", "New rule")} onClick={() => setCreating(true)} /> : null}
      />
      {rules.isLoading ? (
        <Loading />
      ) : rules.error ? (
        <ErrorAlert error={rules.error} />
      ) : (
        <Card flush>
          <DataTable
            columns={columns}
            rows={rules.data?.items ?? []}
            exportConfig={false}
            showColumnToggle={false}
            empty={t("لا قواعد بعد. أضف قاعدة لترسل رسالة عند حدث.", "No rules yet. Add one to send a message when something happens.")}
          />
        </Card>
      )}
      <Alert kind="info" title={t("رسائل الأحداث الأساسية", "Built-in event e-mails")}>
        {t(
          "رسائل المسار والغياب وأول جلسة تُرسل تلقائيًا؛ عدّل نصوصها وتوقيتها من «أنواع الرسائل» (مجموعة «خطة التعلّم والمسار»).",
          "Path, inactivity and first-session e-mails go out on their own; edit their copy and timing under E-mail types.",
        )}
      </Alert>

      <Modal
        open={creating}
        onOpenChange={setCreating}
        title={t("قاعدة جديدة", "New rule")}
        description={t("تبدأ مسودة مع نسخة أولى من رسالتها. لا يُرسل شيء قبل نشر الرسالة وتفعيل القاعدة.", "It starts as a draft with a first version of its message. Nothing is sent before the message is published and the rule activated.")}
        footer={
          <>
            <Button kind="primary" label={t("إنشاء", "Create")} disabled={!name.trim() || create.isPending || !eventOptions.length} onClick={() => create.mutate()} />
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setCreating(false)} />
          </>
        }
      >
        <div className="ma-em-stack">
          <Field id="rule-name" label={t("اسم القاعدة", "Rule name")} value={name} onChange={setName} required maxLength={120} />
          <Field id="rule-trigger" label={t("عند حدوث", "When")} value={trigger || eventOptions[0]?.[0] || ""} onChange={setTrigger} options={eventOptions} />
          <Field
            id="rule-category"
            label={t("نوع الرسالة", "Kind of message")}
            value={category}
            onChange={(value) => setCategory(value as EmailRuleCategory)}
            options={[
              ["learning", t("تعلّم (تذكير، تشجيع)", "Learning (reminder, encouragement)")],
              ["marketing", t("تسويق (عرض، ترويج) — تحتاج رابط إيقاف الرسائل", "Marketing (offer, promotion) — needs the unsubscribe link")],
            ]}
          />
          <ErrorAlert error={studioError(create.error)?.message} />
        </div>
      </Modal>
    </>
  );
}
