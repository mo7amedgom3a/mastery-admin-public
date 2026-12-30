import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";

import {
  createEmailTemplate,
  emailKeys,
  emailQueries,
  saveEmailTypeSettings,
  type EmailRotation,
  type EmailTemplateRow,
} from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, Dl, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { TimingCard } from "@/features/emails/components/timing-card";
import { WhatsappLinkCard } from "@/features/whatsapp/components/link-editor";
import { CATEGORY_TONE, TEMPLATE_STATUS, sampleLabel, studioError } from "@/features/emails/lib";

const ORIGINAL = "original";

/** One e-mail type: what sends it, its switch and rotation, its variables, and its versions. */
export function EmailTypePage() {
  const t = useT();
  const key = useParams().typeKey ?? "";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canWrite = useCan("emails.write");
  const canPublish = useCan("emails.publish");
  const detail = useQuery(emailQueries.type(key));
  const [confirmOff, setConfirmOff] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [copyFrom, setCopyFrom] = useState(ORIGINAL);

  const settings = useMutation({
    mutationFn: (body: { enabled: boolean; rotation: EmailRotation }) => saveEmailTypeSettings(key, body),
    onSuccess: () => {
      toast.success(t("حُفظت الإعدادات", "Settings saved"));
      setConfirmOff(false);
      void queryClient.invalidateQueries({ queryKey: emailKeys.all });
    },
    onError: (error) => toast.error(t("تعذّر الحفظ", "Couldn't save"), studioError(error)?.message),
  });

  const create = useMutation({
    mutationFn: () => createEmailTemplate(key, { name: name.trim(), copy_from: copyFrom === ORIGINAL ? null : copyFrom }),
    onSuccess: (template) => {
      void queryClient.invalidateQueries({ queryKey: emailKeys.all });
      navigate(`/emails/templates/${template.template_id}/studio`);
    },
  });

  if (detail.isLoading) return <Loading />;
  if (detail.error || !detail.data) return <ErrorAlert error={detail.error ?? t("غير موجود", "Not found")} />;
  const type = detail.data;
  const active = type.templates.filter((row) => row.status === "active").length;

  const columns: Column<EmailTemplateRow>[] = [
    {
      key: "name",
      header: t("النسخة", "Version"),
      cell: (row) => (
        <div className="ma-em-type">
          <AppLink to={`/emails/templates/${row.template_id}/studio`}>{row.name}</AppLink>
          <small>{row.published_subject ?? row.draft_subject}</small>
        </div>
      ),
    },
    {
      key: "status",
      header: t("الحالة", "Status"),
      cell: (row) => (
        <div className="ma-em-chips">
          <Badge def={TEMPLATE_STATUS[row.status]} />
          {row.has_changes && row.published_version ? <Badge def={{ label: { ar: "تعديلات غير منشورة", en: "Unpublished changes" }, tone: "warning" }} /> : null}
          {row.builtin_key && row.published_version === 1 && !row.has_changes ? (
            <Badge def={{ label: { ar: "نص الموقع الأصلي", en: "Original copy" }, tone: "neutral" }} />
          ) : null}
        </div>
      ),
    },
    {
      key: "version",
      header: t("الإصدار المنشور", "Published"),
      cell: (row) => <span className="ma-em-stat">{row.published_version ? `v${row.published_version}` : "—"}</span>,
    },
    {
      key: "updated",
      header: t("آخر تعديل", "Updated"),
      cell: (row) => <span className="ma-em-stat">{formatDateTime(row.updated_at)}</span>,
      sortValue: (row) => row.updated_at,
    },
    {
      key: "open",
      header: "",
      cell: (row) => <Button sm icon="edit" href={`/emails/templates/${row.template_id}/studio`} label={t("فتح المحرر", "Open editor")} />,
      exportable: false,
    },
  ];

  return (
    <>
      <PageHead
        back={
          type.rule_id
            ? { href: `/emails/rules/${type.rule_id}`, label: t("القاعدة", "Rule") }
            : { href: "/emails", label: t("أنواع الرسائل", "E-mail types") }
        }
        title={type.title}
        status={type.enabled ? null : <Badge def={{ label: { ar: "موقوفة", en: "Off" }, tone: "warning" }} />}
        sub={type.description}
        actions={
          <>
            <Button icon="history" href={`/emails/log?type_key=${type.key}`} label={t("ما أُرسل منها", "Sent log")} />
            {canWrite ? <Button kind="primary" icon="plus" label={t("نسخة جديدة", "New version")} onClick={() => setCreating(true)} /> : null}
          </>
        }
      />

      <div className="ma-studio" style={{ gridTemplateColumns: "minmax(0, 1fr) 340px" }}>
        <div className="ma-em-stack">
          {!type.enabled ? (
            <Alert kind="warning" title={t("هذه الرسالة موقوفة", "This e-mail is off")}>
              {t("لا تُرسل لأي أحد حتى تُشغَّل.", "Nobody gets it until it is turned back on.")}
            </Alert>
          ) : null}
          <Card title={t("النسخ", "Versions")} flush>
            <DataTable columns={columns} rows={type.templates} exportConfig={false} showColumnToggle={false} empty={t("لا نسخ.", "No versions.")} />
          </Card>
          {active > 1 ? (
            <Alert kind="info" title={t(`${formatNumber(active)} نسخ فعّالة`, `${formatNumber(active)} active versions`)}>
              {type.rotation === "sequential"
                ? t("يحصل كل عميل على النسخ بالتناوب، فلا تتكرر عليه نفس الرسالة مرتين متتاليتين.", "Each customer gets the versions in turn, never the same one twice in a row.")
                : t("تُرسل النسخة الأولى فقط؛ الباقي احتياطي.", "Only the first version is sent; the rest are spare.")}
            </Alert>
          ) : null}
        </div>

        <div className="ma-em-stack">
          <Card title={t("الإعدادات", "Settings")}>
            <div className="ma-em-stack">
              <div className="ma-em-chips">
                <Badge def={{ label: { ar: type.category_label, en: type.category }, tone: CATEGORY_TONE[type.category] }} />
                <Badge def={{ label: { ar: type.audience_label, en: type.audience }, tone: "neutral" }} />
                {type.bell ? <Badge def={{ label: { ar: "يظهر في الجرس", en: "Also in the bell" }, tone: "info" }} /> : null}
              </div>
              <label className="ma-em-switch" aria-disabled={!canPublish || type.locked}>
                <Checkbox
                  checked={type.enabled}
                  disabled={!canPublish || type.locked || settings.isPending}
                  onCheckedChange={() => (type.enabled ? setConfirmOff(true) : settings.mutate({ enabled: true, rotation: type.rotation }))}
                  aria-label={t("تعمل", "On")}
                />
                {type.enabled ? t("تعمل", "On") : t("موقوفة", "Off")}
              </label>
              {type.locked ? (
                <p className="ma-em-stat">{t("رسائل الأمان (رموز الدخول وكلمات المرور) تعمل دائمًا.", "Security e-mails (sign-in codes, passwords) are always on.")}</p>
              ) : null}
              <Field
                id="rotation"
                label={t("عند وجود أكثر من نسخة فعّالة", "With several active versions")}
                value={type.rotation}
                options={[
                  ["sequential", t("بالتناوب لكل عميل", "Take turns per customer")],
                  ["first", t("الأولى فقط", "First only")],
                ]}
                onChange={(value) => canPublish && settings.mutate({ enabled: type.enabled, rotation: value as EmailRotation })}
                disabled={!canPublish}
              />
              <Dl
                rows={[
                  [t("المفتاح", "Key"), <code key="key" dir="ltr">{type.key}</code>],
                  [t("يمكن للعميل إيقافها", "Customer can opt out"), type.customer_can_opt_out ? t("نعم", "Yes") : t("لا", "No")],
                  [t("آخر تغيير للإعدادات", "Settings changed"), type.settings_updated_at ? formatDateTime(type.settings_updated_at) : "—"],
                ]}
              />
            </div>
          </Card>
          <WhatsappLinkCard typeKey={type.key} />
          <TimingCard key={type.settings_updated_at ?? "default"} type={type} canEdit={canPublish} />
          <Card title={t("المتغيرات", "Variables")}>
            <p className="ma-em-stat" style={{ marginBlockEnd: 8 }}>
              {t("اكتبها في القالب هكذا: ", "Use them in the template as ")}
              <code dir="ltr">{"{{ name }}"}</code>
            </p>
            <div className="ma-em-vars">
              {type.variables.map((variable) => (
                <div className="ma-em-var" key={variable.name}>
                  <code>{variable.name}</code>
                  {type.required.includes(variable.name) ? <Badge def={{ label: { ar: "مطلوب", en: "Required" }, tone: "danger" }} /> : <span />}
                  <span title={sampleLabel(variable.sample)}>
                    {variable.label} · {sampleLabel(variable.sample)}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <ConfirmModal
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title={t("إيقاف هذه الرسالة؟", "Turn this e-mail off?")}
        message={type.title}
        description={t("لن تُرسل لأي عميل حتى تعيد تشغيلها.", "No customer gets it until you turn it back on.")}
        confirmLabel={t("إيقاف", "Turn off")}
        tone="warning"
        loading={settings.isPending}
        onConfirm={() => settings.mutate({ enabled: false, rotation: type.rotation })}
      />

      <Modal
        open={creating}
        onOpenChange={setCreating}
        title={t("نسخة جديدة", "New version")}
        description={t("تبدأ مسودة، ولا تُرسل قبل نشرها.", "It starts as a draft and isn't sent before it is published.")}
        footer={
          <>
            <Button kind="primary" label={t("إنشاء وفتح المحرر", "Create and edit")} disabled={!name.trim() || create.isPending} onClick={() => create.mutate()} />
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setCreating(false)} />
          </>
        }
      >
        <div className="ma-em-stack">
          <Field id="tpl-name" label={t("اسم النسخة", "Version name")} value={name} onChange={setName} required maxLength={120} />
          <Field
            id="tpl-copy"
            label={t("ابدأ من", "Start from")}
            value={copyFrom}
            onChange={setCopyFrom}
            options={[[ORIGINAL, type.rule_id ? t("النص المبدئي", "The starter copy") : t("نص الموقع الأصلي", "The original copy")], ...type.templates.map((row): [string, string] => [row.template_id, row.name])]}
          />
          <ErrorAlert error={studioError(create.error)?.message} />
        </div>
      </Modal>
    </>
  );
}
