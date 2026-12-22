import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router-dom";

import {
  emailKeys,
  emailQueries,
  previewEmail,
  publishEmailTemplate,
  restoreEmailVersion,
  saveEmailDraft,
  sendEmailTest,
  setEmailTemplateStatus,
  type EmailFindings,
  type EmailTemplateDetail,
  type EmailVersionRow,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Badge, Button, Card, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { EmailPreviewPane, FindingsList } from "@/features/emails/components/email-preview";
import { HtmlEditor, type HtmlEditorHandle } from "@/features/emails/components/html-editor";
import { TEMPLATE_STATUS, isConflict, sampleLabel, studioError } from "@/features/emails/lib";

type Draft = {
  name: string;
  layout_key: string | null;
  subject: string;
  preheader: string;
  html: string;
  text: string;
};

type SaveState = "saved" | "dirty" | "saving" | "conflict" | "error";
type Tab = "html" | "text" | "details" | "history";

const AUTOSAVE_MS = 1500;

function draftOf(template: EmailTemplateDetail): Draft {
  return {
    name: template.name,
    layout_key: template.layout_key,
    subject: template.draft_subject,
    preheader: template.draft_preheader ?? "",
    html: template.draft_html,
    text: template.draft_text ?? "",
  };
}

function sameDraft(a: Draft, b: Draft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Loads the template, then hands it to the editor keyed by id so a reload starts clean. */
export function EmailTemplateStudioPage() {
  const t = useT();
  const id = useParams().templateId ?? "";
  const template = useQuery({ ...emailQueries.template(id), refetchOnWindowFocus: false });
  if (template.isLoading) return <Loading />;
  if (template.error || !template.data) return <ErrorAlert error={template.error ?? t("غير موجود", "Not found")} />;
  return <TemplateStudio key={id} initial={template.data} />;
}

function TemplateStudio({ initial }: { initial: EmailTemplateDetail }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const logId = params.get("log");
  const canWrite = useCan("emails.write");
  const canPublish = useCan("emails.publish");
  const canSend = useCan("emails.send");

  const [server, setServer] = useState(initial);
  const [draft, setDraft] = useState<Draft>(() => draftOf(initial));
  const [saved, setSaved] = useState<Draft>(() => draftOf(initial));
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<unknown>(null);
  const [findings, setFindings] = useState<EmailFindings | null>(initial.findings);
  const [publishFindings, setPublishFindings] = useState<EmailFindings | null>(null);
  const [tab, setTab] = useState<Tab>("html");
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [viewVersion, setViewVersion] = useState<EmailVersionRow | null>(null);
  const editor = useRef<HtmlEditorHandle>(null);
  const revision = useRef(initial.revision);

  const editable = canWrite && server.status !== "archived";
  const typeKey = server.type_key;

  const accept = useCallback((next: EmailTemplateDetail) => {
    revision.current = next.revision;
    setServer(next);
    setFindings(next.findings);
    queryClient.setQueryData(emailKeys.template(next.template_id), next);
    void queryClient.invalidateQueries({ queryKey: emailKeys.type(next.type_key) });
    void queryClient.invalidateQueries({ queryKey: emailKeys.types() });
  }, [queryClient]);

  const save = useCallback(async (values: Draft) => {
    setSaveState("saving");
    try {
      const next = await saveEmailDraft(server.template_id, {
        revision: revision.current,
        name: values.name.trim() || server.name,
        layout_key: values.layout_key,
        subject: values.subject,
        preheader: values.preheader || null,
        html: values.html,
        text: values.text || null,
      });
      accept(next);
      setSaved(values);
      setSaveError(null);
      setSaveState((state) => (state === "saving" ? "saved" : state));
      return true;
    } catch (error) {
      setSaveError(error);
      setSaveState(isConflict(error) ? "conflict" : "error");
      return false;
    }
  }, [accept, server.name, server.template_id]);

  // Autosave a moment after the last keystroke.
  useEffect(() => {
    if (!editable || saveState === "conflict" || saveState === "saving") return;
    if (sameDraft(draft, saved)) {
      if (saveState === "dirty") setSaveState("saved");
      return;
    }
    setSaveState("dirty");
    const timer = window.setTimeout(() => void save(draft), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, saved, editable]);

  const change = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));

  const reload = async (keepMine: boolean) => {
    const fresh = await queryClient.fetchQuery({ ...emailQueries.template(server.template_id), staleTime: 0 });
    revision.current = fresh.revision;
    setServer(fresh);
    if (keepMine) {
      setSaveState("dirty");
      await save(draft);
    } else {
      setDraft(draftOf(fresh));
      setSaved(draftOf(fresh));
      setSaveState("saved");
    }
  };

  const publish = useMutation({
    mutationFn: async () => {
      if (!sameDraft(draft, saved) && !(await save(draft))) throw new Error(t("احفظ المسودة أولًا.", "Save the draft first."));
      return publishEmailTemplate(server.template_id, revision.current);
    },
    onSuccess: (next) => {
      accept(next);
      setConfirmPublish(false);
      setPublishFindings(null);
      toast.success(t(`نُشر الإصدار ${next.published ?? next.published_version}`, `Published version ${next.published ?? next.published_version}`), t("يبدأ إرساله خلال دقيقة.", "Sends use it within a minute."));
    },
    onError: (error) => {
      setConfirmPublish(false);
      setPublishFindings(studioError(error)?.findings ?? null);
    },
  });

  const testSend = useMutation({
    mutationFn: () => sendEmailTest(server.template_id, { published: false, log_id: logId }),
    onSuccess: (result) => toast.success(t("أُرسلت رسالة تجربة", "Test e-mail sent"), t(`إلى ${result.sent_to}`, `To ${result.sent_to}`)),
    onError: (error) => toast.error(t("تعذّر الإرسال", "Couldn't send"), studioError(error)?.message),
  });

  const status = useMutation({
    mutationFn: (next: "active" | "archived") => setEmailTemplateStatus(server.template_id, next),
    onSuccess: (next) => {
      accept(next);
      setConfirmArchive(false);
      toast.success(next.status === "archived" ? t("أُرشفت النسخة", "Version archived") : t("فُعّلت النسخة", "Version is active"));
    },
    onError: (error) => {
      setConfirmArchive(false);
      toast.error(t("تعذّر التغيير", "Couldn't change it"), studioError(error)?.message);
    },
  });

  const restore = useMutation({
    mutationFn: (version: number) => restoreEmailVersion(server.template_id, version, revision.current),
    onSuccess: (next) => {
      accept(next);
      setDraft(draftOf(next));
      setSaved(draftOf(next));
      setSaveState("saved");
      setViewVersion(null);
      setTab("html");
      toast.success(t("نُسخ الإصدار إلى المسودة", "Version copied into the draft"), t("راجعه ثم انشر.", "Review it, then publish."));
    },
    onError: (error) => toast.error(t("تعذّر الاسترجاع", "Couldn't restore"), studioError(error)?.message),
  });

  // Ctrl/Cmd+S saves now.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (editable && !sameDraft(draft, saved)) void save(draft);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draft, saved, editable, save]);

  const previewInput = {
    type_key: typeKey,
    subject: draft.subject,
    html: draft.html,
    preheader: draft.preheader || null,
    text: draft.text || null,
    layout_key: draft.layout_key,
    log_id: logId,
  };
  const renderPreview = useCallback((body: typeof previewInput, signal: AbortSignal) => previewEmail(body, signal), []);

  const saveLabel: Record<SaveState, [string, string]> = {
    saved: ["محفوظة", "Saved"],
    dirty: ["تعديلات غير محفوظة", "Unsaved changes"],
    saving: ["جارٍ الحفظ…", "Saving…"],
    conflict: ["تعارض مع تعديل آخر", "Conflict"],
    error: ["تعذّر الحفظ", "Save failed"],
  };
  const hasErrors = Boolean(findings?.errors.length);
  const changed = server.published_version === 0 || server.draft_html !== server.published_html || server.draft_subject !== server.published_subject
    || (server.draft_preheader ?? "") !== (server.published_preheader ?? "") || (server.draft_text ?? "") !== (server.published_text ?? "")
    || server.layout_key !== server.published_layout_key;

  const versionColumns: Column<EmailVersionRow>[] = [
    { key: "version", header: t("الإصدار", "Version"), cell: (row) => `v${row.version}` },
    { key: "subject", header: t("العنوان", "Subject"), cell: (row) => row.subject },
    { key: "by", header: t("نشره", "By"), cell: (row) => row.published_by_name ?? "—" },
    { key: "at", header: t("التاريخ", "Date"), cell: (row) => formatDateTime(row.published_at) },
    {
      key: "open",
      header: "",
      exportable: false,
      cell: (row) => <Button sm icon="eye" label={t("عرض", "View")} onClick={() => setViewVersion(row)} />,
    },
  ];

  const variables = useQuery(emailQueries.type(typeKey));

  return (
    <>
      <header className="ma-studio-head">
        <Button kind="ghost" icon="chevronStart" iconDir href={`/emails/types/${typeKey}`} label={server.type?.title ?? typeKey} sm />
        <div className="ma-studio-head__title">
          <h1>{server.name}</h1>
          <div className="ma-studio-head__meta">
            <Badge def={TEMPLATE_STATUS[server.status]} />
            <span className={cn("ma-studio-save", `is-${saveState}`)} role="status">
              {t(...saveLabel[saveState])}
            </span>
            <span className="ma-studio-head__pub">
              {server.published_version
                ? changed
                  ? t(`المنشور v${server.published_version} · المسودة فيها تعديلات`, `Live v${server.published_version} · the draft has changes`)
                  : t(`المنشور v${server.published_version}`, `Live v${server.published_version}`)
                : t("لم تُنشر بعد", "Not published yet")}
            </span>
          </div>
        </div>
        <div className="ma-studio-head__actions">
          {canSend ? (
            <Button icon="send" label={t("أرسل تجربة لي", "Send me a test")} disabled={testSend.isPending || hasErrors} onClick={() => testSend.mutate()} />
          ) : null}
          {canPublish && server.status === "active" ? (
            <Button kind="ghost" icon="folder" label={t("أرشفة", "Archive")} onClick={() => setConfirmArchive(true)} />
          ) : null}
          {canPublish && server.status === "archived" ? (
            <Button icon="refresh" label={t("إعادة التفعيل", "Make active")} disabled={status.isPending} onClick={() => status.mutate("active")} />
          ) : null}
          {canPublish ? (
            <Button
              kind="primary"
              icon="check"
              label={t("نشر", "Publish")}
              disabled={!changed || hasErrors || publish.isPending || saveState === "conflict" || saveState === "saving" || server.status === "archived"}
              onClick={() => setConfirmPublish(true)}
            />
          ) : null}
        </div>
      </header>

      {!canWrite ? (
        <Alert kind="info" title={t("وضع القراءة فقط", "Read-only")}>
          {t("تحتاج صلاحية admin:emails:write لتعديل الرسائل.", "You need admin:emails:write to edit e-mails.")}
        </Alert>
      ) : null}
      {server.status === "archived" ? (
        <Alert kind="info" title={t("نسخة مؤرشفة", "Archived version")}>
          {t("لا تُرسل. أعد تفعيلها لتعديلها.", "It isn't sent. Make it active to edit it.")}
        </Alert>
      ) : null}
      {saveState === "conflict" ? (
        <Alert kind="warning" title={t("عدّل شخص آخر هذه النسخة", "Someone else changed this version")}>
          {t("حمّل أحدث نسخة (تُفقد تعديلاتك هنا) أو احفظ نسختك فوقها.", "Load the latest (your edits here are lost) or save yours over it.")}
          <div className="ma-studio-actions">
            <Button sm label={t("تحميل الأحدث", "Load latest")} onClick={() => void reload(false)} />
            <Button sm kind="secondary" label={t("حفظ نسختي", "Keep mine")} onClick={() => void reload(true)} />
          </div>
        </Alert>
      ) : null}
      {saveState === "error" ? <ErrorAlert error={studioError(saveError)?.message} title={t("تعذّر حفظ المسودة", "Couldn't save the draft")} /> : null}
      {publish.error ? (
        <Alert kind="danger" title={t("لم يُنشر", "Not published")}>
          {studioError(publish.error)?.message}
          {publishFindings ? <FindingsList findings={publishFindings} /> : null}
        </Alert>
      ) : null}
      {logId ? (
        <Alert kind="info" title={t("المعاينة ببيانات رسالة مرسلة", "Previewing with a sent e-mail's data")}>
          {t("القيم المخفية (الرموز والروابط) تبقى أمثلة.", "Hidden values (codes, links) stay as samples.")}{" "}
          <Button sm kind="ghost" label={t("العودة للأمثلة", "Back to samples")} onClick={() => { params.delete("log"); setParams(params, { replace: true }); }} />
        </Alert>
      ) : null}

      <div className="ma-studio ma-studio--workspace">
        <section className="ma-studio__canvas ma-em-stack" aria-label={t("محرر الرسالة", "E-mail editor")}>
          <Card>
            <div className="ma-em-stack">
              <Field id="subject" label={t("العنوان", "Subject")} value={draft.subject} onChange={(subject) => change({ subject })} disabled={!editable} maxLength={400} />
              <Field
                id="preheader"
                label={t("سطر المعاينة", "Preview line")}
                hint={t("يظهر بعد العنوان في صندوق الوارد.", "Shown after the subject in the inbox.")}
                value={draft.preheader}
                onChange={(preheader) => change({ preheader })}
                disabled={!editable}
                maxLength={300}
              />
            </div>
          </Card>

          <div className="ma-em-tabs" role="tablist" aria-label={t("أقسام المحرر", "Editor tabs")}>
            {(
              [
                ["html", "HTML", "HTML"],
                ["text", "النص العادي", "Plain text"],
                ["details", "التفاصيل", "Details"],
                ["history", "الإصدارات", "History"],
              ] as [Tab, string, string][]
            ).map(([value, ar, en]) => (
              <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)}>
                {t(ar, en)}
              </button>
            ))}
          </div>

          {tab === "html" ? (
            <>
              <HtmlEditor ref={editor} value={draft.html} onChange={(html) => change({ html })} readOnly={!editable} label={t("HTML الرسالة", "E-mail HTML")} />
              <Card title={t("المتغيرات", "Variables")}>
                <p className="ma-em-stat" style={{ marginBlockEnd: 8 }}>
                  {editable ? t("اضغط متغيرًا لإدراجه عند المؤشر.", "Click a variable to insert it at the cursor.") : null}
                </p>
                <div className="ma-em-vars">
                  {(variables.data?.variables ?? []).map((variable) => (
                    <button
                      key={variable.name}
                      type="button"
                      className="ma-em-var"
                      disabled={!editable}
                      onClick={() => editor.current?.insert(`{{ ${variable.name} }}`)}
                    >
                      <code>{`{{ ${variable.name} }}`}</code>
                      {variables.data?.required.includes(variable.name) ? <Badge def={{ label: { ar: "مطلوب", en: "Required" }, tone: "danger" }} /> : <span />}
                      <span title={sampleLabel(variable.sample)}>
                        {variable.label} · {sampleLabel(variable.sample)}
                      </span>
                    </button>
                  ))}
                </div>
              </Card>
            </>
          ) : null}

          {tab === "text" ? (
            <Card>
              <Field
                id="text"
                type="textarea"
                rows={18}
                label={t("النص العادي", "Plain text")}
                hint={t("اتركه فارغًا ليُولَّد من HTML تلقائيًا.", "Leave empty to generate it from the HTML.")}
                value={draft.text}
                onChange={(text) => change({ text })}
                disabled={!editable}
                dir="auto"
              />
            </Card>
          ) : null}

          {tab === "details" ? (
            <Card>
              <div className="ma-em-stack">
                <Field id="name" label={t("اسم النسخة", "Version name")} value={draft.name} onChange={(name) => change({ name })} disabled={!editable} maxLength={120} />
                <Field
                  id="layout"
                  label={t("التصميم", "Layout")}
                  hint={t("الإطار حول المحتوى: الشعار والتذييل والألوان.", "The frame around the content: logo, footer, colours.")}
                  value={draft.layout_key ?? NO_LAYOUT}
                  onChange={(value) => change({ layout_key: value === NO_LAYOUT ? null : value })}
                  options={[[NO_LAYOUT, t("بدون تصميم (HTML كامل)", "No layout (full HTML)")], ...server.layouts.map((row): [string, string] => [row.layout_key, row.name])]}
                  disabled={!editable}
                />
              </div>
            </Card>
          ) : null}

          {tab === "history" ? (
            <Card title={t("الإصدارات المنشورة", "Published versions")} flush>
              <DataTable columns={versionColumns} rows={server.versions} exportConfig={false} showColumnToggle={false} empty={t("لم تُنشر بعد.", "Not published yet.")} />
            </Card>
          ) : null}

          <Card title={t("الفحص", "Checks")}>
            <FindingsList findings={findings} />
          </Card>
        </section>

        <section className="ma-studio__preview" aria-label={t("المعاينة", "Preview")}>
          <EmailPreviewPane input={previewInput} render={renderPreview} onFindings={setFindings} />
        </section>
      </div>

      <ConfirmModal
        open={confirmPublish}
        onOpenChange={setConfirmPublish}
        title={t("نشر هذه النسخة؟", "Publish this version?")}
        message={t(
          `يصبح الإصدار v${server.published_version + 1}، وتستخدمه الرسائل القادمة خلال دقيقة.`,
          `It becomes v${server.published_version + 1}; upcoming e-mails use it within a minute.`,
        )}
        description={findings?.warnings.length ? t(`فيه ${findings.warnings.length} تنبيه، راجعها قبل النشر.`, `It has ${findings.warnings.length} warning(s): review them first.`) : undefined}
        confirmLabel={t("نشر", "Publish")}
        tone="primary"
        loading={publish.isPending}
        onConfirm={() => publish.mutate()}
      />
      <ConfirmModal
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title={t("أرشفة هذه النسخة؟", "Archive this version?")}
        message={t("تتوقف عن الإرسال، وتبقى في السجل ويمكن إعادتها.", "It stops being sent; it stays in history and can come back.")}
        confirmLabel={t("أرشفة", "Archive")}
        tone="warning"
        loading={status.isPending}
        onConfirm={() => status.mutate("archived")}
      />
      {viewVersion ? (
        <VersionModal
          templateId={server.template_id}
          typeKey={typeKey}
          row={viewVersion}
          canRestore={editable}
          restoring={restore.isPending}
          onRestore={() => restore.mutate(viewVersion.version)}
          onClose={() => setViewVersion(null)}
        />
      ) : null}
    </>
  );
}

const NO_LAYOUT = "__none__";

function VersionModal({
  templateId,
  typeKey,
  row,
  canRestore,
  restoring,
  onRestore,
  onClose,
}: {
  templateId: string;
  typeKey: string;
  row: EmailVersionRow;
  canRestore: boolean;
  restoring: boolean;
  onRestore: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const version = useQuery(emailQueries.version(templateId, row.version));
  const render = useCallback((body: Parameters<typeof previewEmail>[0], signal: AbortSignal) => previewEmail(body, signal), []);
  return (
    <Modal
      open
      onOpenChange={(open) => (open ? null : onClose())}
      size="xl"
      title={t(`الإصدار v${row.version}`, `Version v${row.version}`)}
      description={`${row.published_by_name ?? "—"} · ${formatDateTime(row.published_at)}`}
      footer={
        <>
          {canRestore ? <Button kind="primary" icon="history" label={t("انسخه إلى المسودة", "Copy into the draft")} disabled={restoring} onClick={onRestore} /> : null}
          <Button kind="ghost" label={t("إغلاق", "Close")} onClick={onClose} />
        </>
      }
    >
      {version.isLoading ? <Loading /> : null}
      <ErrorAlert error={version.error} />
      {version.data ? (
        <EmailPreviewPane
          input={{
            type_key: typeKey,
            subject: version.data.subject,
            html: version.data.html,
            preheader: version.data.preheader,
            text: version.data.text,
            layout_key: version.data.layout_key,
          }}
          render={render}
        />
      ) : null}
    </Modal>
  );
}
