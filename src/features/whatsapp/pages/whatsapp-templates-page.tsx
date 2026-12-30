import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { createWhatsappDraft, sendWhatsappTest, whatsappKeys, whatsappQueries, type WaDraft, type WaRemoteTemplate } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, Card, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { PhonePreview } from "@/features/whatsapp/components/phone-preview";
import { categoryDef, samplesOf, stageDef, templateId, waError, waTime } from "@/features/whatsapp/lib";

/** Our drafts, the ready-made texts not added yet, and every template respond.io lists for the channel. */
export function WhatsappTemplatesPage() {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canWrite = useCan("whatsapp.write");
  const templates = useQuery(whatsappQueries.templates());
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [open, setOpen] = useState<WaRemoteTemplate | null>(null);
  const create = useMutation({
    mutationFn: createWhatsappDraft,
    onSuccess: (draft) => {
      void queryClient.invalidateQueries({ queryKey: whatsappKeys.templates() });
      navigate(`/whatsapp/templates/${draft.template_id}/studio`);
    },
    onError: (error) => toast.error(t("تعذّر إنشاء القالب", "Couldn't create the template"), waError(error)),
  });
  const data = templates.data;
  const remote = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (data?.remote ?? []).filter((row) =>
      (category === "all" || row.category === category) && (!needle || row.name.includes(needle) || row.body.toLowerCase().includes(needle)));
  }, [data?.remote, search, category]);

  const draftColumns: Column<WaDraft>[] = [
    {
      key: "title", header: t("القالب", "Template"), sortValue: (row) => row.title,
      cell: (row) => <div className="ma-em-type"><AppLink to={`/whatsapp/templates/${row.template_id}/studio`}>{row.title}</AppLink><small dir="ltr">{row.name}</small></div>,
    },
    { key: "stage", header: t("الحالة", "Status"), cell: (row) => <Badge def={stageDef(row.stage)} /> },
    { key: "category", header: t("الفئة", "Category"), cell: (row) => <Badge def={categoryDef(row.category)} /> },
    { key: "updated", header: t("آخر تعديل", "Updated"), cell: (row) => <span className="ma-em-stat">{waTime(row.updated_at)}</span>, sortValue: (row) => row.updated_at },
  ];
  const remoteColumns: Column<WaRemoteTemplate>[] = [
    {
      key: "name", header: t("القالب", "Template"), sortValue: (row) => row.name,
      cell: (row) => (
        <div className="ma-em-type">
          <button type="button" className="ma-link" dir="ltr" onClick={() => setOpen(row)}>{row.name}</button>
          <small className="ma-wa-body-cell" dir="auto">{row.body}</small>
        </div>
      ),
    },
    {
      key: "status", header: t("الحالة", "Status"),
      cell: (row) => (
        <div className="ma-em-chips">
          <Badge def={stageDef(row.status)} />
          {row.unsupported ? <Badge def={{ label: { ar: "لا يُرسل من هنا", en: "Can't be sent from here" }, tone: "neutral" }} /> : null}
        </div>
      ),
    },
    { key: "category", header: t("الفئة", "Category"), cell: (row) => <Badge def={categoryDef(row.category)} />, sortValue: (row) => row.category },
    { key: "language", header: t("اللغة", "Language"), cell: (row) => <span dir="ltr">{row.language}</span> },
  ];

  return (
    <>
      <PageHead
        title={t("قوالب واتساب", "WhatsApp templates")}
        sub={t("اكتب القالب وافحصه هنا، ثم أرسله إلى ميتا من respond.io. بعد اعتماده يظهر في القائمة.", "Write and check a template here, then submit it to Meta in respond.io. Once approved it shows in the list.")}
        actions={canWrite ? <Button kind="primary" icon="plus" label={t("قالب جديد", "New template")} disabled={create.isPending} onClick={() => create.mutate({})} /> : null}
      />
      {templates.isLoading ? <Loading /> : null}
      <ErrorAlert error={templates.error} />
      {data ? (
        <div className="ma-em-stack">
          <Card title={t("قوالبنا", "Our templates")} flush>
            <DataTable columns={draftColumns} rows={data.drafts} exportConfig={false} showColumnToggle={false} empty={t("لم تُضف قوالب بعد. ابدأ من النصوص الجاهزة.", "No templates yet. Start from the ready-made texts.")} />
          </Card>
          {data.starters.length ? (
            <Card title={t("نصوص جاهزة للإضافة", "Ready-made texts to add")}>
              <div className="ma-wa-starters">
                {data.starters.map((starter) => (
                  <article key={starter.name}>
                    <h3>{starter.title}</h3>
                    <p>{starter.body}</p>
                    {canWrite ? <div><Button sm kind="secondary" label={t("إضافة", "Add")} aria-label={t(`إضافة ${starter.title}`, `Add ${starter.title}`)} disabled={create.isPending} onClick={() => create.mutate({ starter: starter.name })} /></div> : null}
                  </article>
                ))}
              </div>
            </Card>
          ) : null}
          <Card title={t("في respond.io", "In respond.io")} flush>
            <div className="ma-em-filters">
              <input className="ma-input" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("ابحث بالاسم أو النص…", "Search name or text…")} aria-label={t("بحث في القوالب", "Search templates")} />
              <SelectField label={t("الفئة", "Category")} fullWidth value={category} onChange={setCategory}
                options={[{ value: "all", label: t("كل الفئات", "All categories") }, { value: "UTILITY", label: t("خدمي", "Utility") }, { value: "MARKETING", label: t("تسويقي", "Marketing") }]} />
            </div>
            <DataTable columns={remoteColumns} rows={remote} exportConfig={false} showColumnToggle={false} empty={t("لا قوالب.", "No templates.")} />
          </Card>
        </div>
      ) : null}
      {open ? (
        <RemoteModal key={templateId(open)} template={open} onClose={() => setOpen(null)} onCopy={canWrite ? () => create.mutate({ copy_name: open.name, copy_language: open.language }) : undefined} copying={create.isPending} />
      ) : null}
    </>
  );
}

function RemoteModal({ template, onClose, onCopy, copying }: { template: WaRemoteTemplate; onClose: () => void; onCopy?: () => void; copying: boolean }) {
  const t = useT();
  const canSend = useCan("whatsapp.send");
  const [values, setValues] = useState(() => samplesOf(template));
  const test = useMutation({
    mutationFn: () => sendWhatsappTest({ name: template.name, language: template.language, values }),
    onSuccess: ({ to_number }) => toast.success(t("في الطريق إلى رقمك", "On its way to your number"), to_number),
    onError: (error) => toast.error(t("تعذّر الإرسال", "Couldn't send"), waError(error)),
  });
  return (
    <Modal
      open
      onOpenChange={(next) => (next ? null : onClose())}
      size="lg"
      title={template.name}
      footer={
        <>
          {canSend && template.sendable ? <Button kind="primary" icon="send" label={t("أرسل تجربة إلى رقمي", "Send a test to my number")} disabled={test.isPending} onClick={() => test.mutate()} /> : null}
          {onCopy ? <Button icon="copy" label={t("نسخة جديدة منه", "New copy of it")} disabled={copying} onClick={onCopy} /> : null}
          <Button kind="ghost" label={t("إغلاق", "Close")} onClick={onClose} />
        </>
      }
    >
      <div className="ma-wa-studio">
        <div className="ma-em-stack">
          <div className="ma-em-chips"><Badge def={stageDef(template.status)} /><Badge def={categoryDef(template.category)} /></div>
          {template.variables.map((key) => (
            <Field key={key} id={`wa-sample-${key}`} label={t(`قيمة {{${key}}} في التجربة`, `Value of {{${key}}} in the test`)} value={values[key] ?? ""} onChange={(value) => setValues((current) => ({ ...current, [key]: value }))} />
          ))}
          {template.unsupported ? <p className="ma-em-stat">{t("هذا القالب فيه عنصر لا نرسله من هنا، مثل صورة أو رابط متغير. استخدمه من respond.io.", "This template has a part we don't send from here, like an image or a changing link. Use it from respond.io.")}</p> : null}
        </div>
        <PhonePreview header={template.header} body={template.body} footer={template.footer} buttons={template.buttons} values={values} />
      </div>
    </Modal>
  );
}
