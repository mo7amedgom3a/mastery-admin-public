import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";

import { emailQueries, moveWhatsappDraft, saveWhatsappDraft, whatsappKeys, whatsappQueries, type WaButton, type WaContent, type WaDraftDetail, type WaDraftState } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Badge, Button, Card, ErrorAlert, Field, IconButton, Loading } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { PhonePreview } from "@/features/whatsapp/components/phone-preview";
import { TemplateGuide } from "@/features/whatsapp/components/template-guide";
import { fillBody, isConflict, stageDef, waError } from "@/features/whatsapp/lib";

type Draft = { title: string; name: string; language: string; category: "UTILITY" | "MARKETING"; type_key: string | null; content: WaContent };
type SaveState = "saved" | "dirty" | "saving" | "conflict" | "error";

const AUTOSAVE_MS = 1200;
const NONE = "__none__";
const LANGUAGES: [string, string][] = [["ar", "العربية (ar)"], ["en", "English (en)"], ["en_US", "English US (en_US)"]];

const draftOf = (row: WaDraftDetail): Draft => ({ title: row.title, name: row.name, language: row.language, category: row.category, type_key: row.type_key, content: row.content });
const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);
const variablesOf = (body: string) => [...new Set([...body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((found) => found[1]))].sort((a, b) => Number(a) - Number(b));

export function WhatsappStudioPage() {
  const id = useParams().templateId ?? "";
  const draft = useQuery({ ...whatsappQueries.draft(id), refetchOnWindowFocus: false });
  if (draft.isLoading) return <Loading />;
  if (draft.error || !draft.data) return <ErrorAlert error={draft.error ?? "Not found"} />;
  return <Studio key={id} initial={draft.data} />;
}

function Studio({ initial }: { initial: WaDraftDetail }) {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canWrite = useCan("whatsapp.write");
  const types = useQuery({ ...emailQueries.types(), enabled: useCan("emails.read") });
  const [server, setServer] = useState(initial);
  const [draft, setDraft] = useState(() => draftOf(initial));
  const [saved, setSaved] = useState(() => draftOf(initial));
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<unknown>(null);
  const [sheet, setSheet] = useState(false);
  const [removing, setRemoving] = useState(false);
  const revision = useRef(initial.revision);
  const body = useRef<HTMLTextAreaElement>(null);

  const locked = Boolean(server.remote_status);
  const editable = canWrite && !locked;
  const { content } = draft;
  const errors = server.findings.filter((row) => row.level === "error");
  const settled = saveState === "saved" && same(draft, saved);

  const accept = useCallback((next: WaDraftDetail) => {
    revision.current = next.revision;
    setServer(next);
    queryClient.setQueryData(whatsappKeys.draft(next.template_id), next);
    void queryClient.invalidateQueries({ queryKey: whatsappKeys.templates() });
  }, [queryClient]);

  const save = useCallback(async (values: Draft) => {
    setSaveState("saving");
    try {
      accept(await saveWhatsappDraft(server.template_id, { revision: revision.current, ...values, title: values.title.trim() || server.title }));
      setSaved(values);
      setSaveError(null);
      setSaveState("saved");
    } catch (error) {
      setSaveError(error);
      setSaveState(isConflict(error) ? "conflict" : "error");
    }
  }, [accept, server.template_id, server.title]);

  // Saves a moment after the last keystroke; the checks come back with each save.
  useEffect(() => {
    if (!editable || saveState === "conflict" || saveState === "saving") return;
    if (same(draft, saved)) return;
    setSaveState("dirty");
    const timer = window.setTimeout(() => void save(draft), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, saved, editable, saveState === "saving"]);

  const change = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const edit = (patch: Partial<WaContent>) => setDraft((current) => ({ ...current, content: { ...current.content, ...patch } }));

  const reload = async (keepMine: boolean) => {
    const fresh = await queryClient.fetchQuery({ ...whatsappQueries.draft(server.template_id), staleTime: 0 });
    accept(fresh);
    if (keepMine) await save(draft);
    else {
      setDraft(draftOf(fresh));
      setSaved(draftOf(fresh));
      setSaveState("saved");
    }
  };

  const move = useMutation({
    mutationFn: (state: WaDraftState) => moveWhatsappDraft(server.template_id, { revision: revision.current, state }),
    onSuccess: (next, state) => {
      if (state === "archived") {
        void queryClient.invalidateQueries({ queryKey: whatsappKeys.templates() });
        navigate("/whatsapp/templates");
        return;
      }
      accept(next);
      setSheet(state === "ready");
      if (state === "submitted") toast.success(t("سُجّل إرساله", "Marked as submitted"), t("تظهر نتيجة ميتا هنا بعد المراجعة.", "Meta's answer shows here after the review."));
    },
    onError: (error) => toast.error(t("تعذّر التغيير", "Couldn't change it"), waError(error)),
  });

  const insertVariable = (field?: string) => {
    const next = String(variablesOf(content.body).length + 1);
    const area = body.current;
    const [start, end] = area ? [area.selectionStart, area.selectionEnd] : [content.body.length, content.body.length];
    const sample = server.fields.find((row) => row.name === field)?.sample ?? "";
    edit({
      body: `${content.body.slice(0, start)}{{${next}}}${content.body.slice(end)}`,
      samples: { ...content.samples, [next]: sample || content.samples[next] || "" },
      fields: field ? { ...content.fields, [next]: field } : content.fields,
    });
    const caret = start + next.length + 4;
    window.requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(caret, caret);
    });
  };
  const setButton = (index: number, patch: Partial<WaButton>) => edit({ buttons: content.buttons.map((row, i) => (i === index ? { ...row, ...patch } : row)) });

  const variables = variablesOf(content.body);
  const labels: Record<SaveState, [string, string]> = {
    saved: ["محفوظ", "Saved"], dirty: ["تعديلات غير محفوظة", "Unsaved changes"], saving: ["جارٍ الحفظ…", "Saving…"], conflict: ["تعارض مع تعديل آخر", "Conflict"], error: ["تعذّر الحفظ", "Save failed"],
  };
  const media = content.header.kind !== "none" && content.header.kind !== "text";
  // The list of messages needs the e-mail scope; without it the current choice still shows.
  const messages = (types.data?.items ?? []).filter((row) => !row.locked && row.audience !== "expert").map((row): [string, string] => [row.key, row.title]);
  if (draft.type_key && !messages.some(([key]) => key === draft.type_key)) messages.push([draft.type_key, server.type_title ?? draft.type_key]);

  return (
    <>
      <header className="ma-studio-head">
        <Button kind="ghost" icon="chevronStart" iconDir href="/whatsapp/templates" label={t("القوالب", "Templates")} sm />
        <div className="ma-studio-head__title">
          <h1>{server.title}</h1>
          <div className="ma-studio-head__meta">
            <Badge def={stageDef(server.stage)} />
            {editable ? <span className={cn("ma-studio-save", `is-${saveState}`)} role="status">{t(...labels[saveState])}</span> : null}
          </div>
        </div>
        <div className="ma-studio-head__actions">
          {canWrite && !locked ? <Button kind="ghost" icon="trash" label={t("حذف", "Delete")} onClick={() => setRemoving(true)} /> : null}
          {canWrite && server.state === "draft" ? (
            <Button kind="primary" icon="check" label={t("جاهز للإرسال", "Ready to submit")} disabled={!settled || errors.length > 0 || move.isPending} onClick={() => move.mutate("ready")} />
          ) : null}
          {server.state !== "draft" && !locked ? <Button kind={server.state === "ready" ? "primary" : "soft"} icon="copy" label={t("خطوات الإرسال", "How to submit")} onClick={() => setSheet(true)} /> : null}
          {server.remote_status === "approved" && server.type_key ? <Button kind="primary" icon="send" href={`/whatsapp/automations?open=${server.type_key}`} label={t("تشغيله في الرسائل التلقائية", "Use it in automatic messages")} /> : null}
        </div>
      </header>

      {locked ? (
        <Alert kind={server.remote_status === "rejected" ? "danger" : "info"} title={t("القالب في respond.io الآن", "This template is in respond.io now")}>
          {t("يُعدّل هناك. لنص مختلف أنشئ نسخة جديدة من صفحة القوالب.", "Edit it there. For different words, make a new copy from the templates page.")}
        </Alert>
      ) : null}
      {saveState === "conflict" ? (
        <Alert kind="warning" title={t("عدّل شخص آخر هذا القالب", "Someone else changed this template")}>
          <div className="ma-studio-actions">
            <Button sm label={t("تحميل الأحدث", "Load latest")} onClick={() => void reload(false)} />
            <Button sm kind="secondary" label={t("حفظ نسختي", "Keep mine")} onClick={() => void reload(true)} />
          </div>
        </Alert>
      ) : null}
      {saveState === "error" ? <ErrorAlert error={waError(saveError)} title={t("تعذّر حفظ القالب", "Couldn't save the template")} /> : null}

      <div className="ma-wa-studio">
        <div className="ma-em-stack">
          <Card title={t("التعريف", "Basics")}>
            <div className="ma-grid-2">
              <Field id="wa-title" label={t("العنوان عندنا", "Our title")} value={draft.title} onChange={(title) => change({ title })} disabled={!editable} maxLength={200} />
              <Field id="wa-name" dir="ltr" label={t("الاسم في respond.io", "Name in respond.io")} hint={t("حروف إنجليزية صغيرة وأرقام و _ فقط.", "Lowercase letters, digits and _ only.")} value={draft.name} onChange={(name) => change({ name: name.toLowerCase().replace(/[\s-]+/g, "_") })} disabled={!editable} maxLength={512} />
              <Field id="wa-category" label={t("الفئة", "Category")} value={draft.category} onChange={(category) => change({ category: category as Draft["category"] })} disabled={!editable} options={[["UTILITY", t("خدمي", "Utility")], ["MARKETING", t("تسويقي", "Marketing")]]} />
              <Field id="wa-language" label={t("اللغة", "Language")} value={draft.language} onChange={(language) => change({ language })} disabled={!editable} options={LANGUAGES.some(([code]) => code === draft.language) ? LANGUAGES : [...LANGUAGES, [draft.language, draft.language]]} />
              <Field id="wa-type" label={t("للرسالة التلقائية", "For the automatic message")} hint={t("تظهر قيمها لإدراجها في النص.", "Its values become available to insert.")} value={draft.type_key ?? NONE} onChange={(key) => change({ type_key: key === NONE ? null : key })} disabled={!editable} options={[[NONE, t("بلا ربط", "None")], ...messages]} />
            </div>
          </Card>

          <Card title={t("الرسالة", "Message")}>
            <div className="ma-em-stack">
              <Field id="wa-header" label={t("الرأس (اختياري)", "Header (optional)")} value={content.header.kind} disabled={!editable} onChange={(kind) => edit({ header: { ...content.header, kind: kind as WaContent["header"]["kind"] } })}
                options={[["none", t("بلا رأس", "No header")], ["text", t("نص", "Text")], ["image", t("صورة", "Image")], ["video", t("فيديو", "Video")], ["document", t("ملف", "Document")]]} />
              {content.header.kind === "text" ? <Field id="wa-header-text" label={t("نص الرأس", "Header text")} hint={`${content.header.text.length} / 60`} value={content.header.text} onChange={(text) => edit({ header: { ...content.header, text } })} disabled={!editable} maxLength={200} /> : null}
              {media ? <Field id="wa-header-url" dir="ltr" label={t("رابط الملف", "File link")} hint={t("JPG أو PNG حتى 5 م.ب، MP4 حتى 16 م.ب.", "JPG or PNG up to 5 MB, MP4 up to 16 MB.")} value={content.header.url} onChange={(url) => edit({ header: { ...content.header, url } })} disabled={!editable} /> : null}
              <div className="ma-field">
                <label className="ma-label" htmlFor="wa-body">{t("النص", "Text")}</label>
                <textarea id="wa-body" ref={body} className="ma-input ma-textarea" dir="auto" rows={9} value={content.body} disabled={!editable} onChange={(event) => edit({ body: event.target.value })} />
                <span className="ma-help">{content.body.length} / 1024</span>
              </div>
              {editable ? (
                <div className="ma-em-chips">
                  {server.fields.map((field) => <Button key={field.name} sm icon="plus" label={field.label} onClick={() => insertVariable(field.name)} />)}
                  {!server.fields.length ? <Button sm icon="plus" label={t("متغير", "Variable")} onClick={() => insertVariable()} /> : null}
                </div>
              ) : null}
              {variables.map((key) => (
                <Field key={key} id={`wa-sample-${key}`} label={t(`مثال {{${key}}}`, `Sample of {{${key}}}`)} hint={server.fields.find((row) => row.name === content.fields[key])?.label} value={content.samples[key] ?? ""} onChange={(value) => edit({ samples: { ...content.samples, [key]: value } })} disabled={!editable} />
              ))}
              <Field id="wa-footer" label={t("التذييل (اختياري)", "Footer (optional)")} hint={`${content.footer.length} / 60`} value={content.footer} onChange={(footer) => edit({ footer })} disabled={!editable} maxLength={200} />
            </div>
          </Card>

          <Card title={t("الأزرار", "Buttons")} actions={editable && content.buttons.length < 5 ? <Button sm icon="plus" label={t("زر", "Button")} onClick={() => edit({ buttons: [...content.buttons, { type: "url", text: "", url: "https://emasteryacademy.com/" }] })} /> : null}>
            <div className="ma-em-stack">
              {!content.buttons.length ? <p className="ma-em-stat">{t("بلا أزرار. زر رابط واحد يفتح الصفحة المناسبة يكفي غالبًا.", "No buttons. One link button to the right page is usually enough.")}</p> : null}
              {content.buttons.map((button, index) => (
                <div className="ma-wa-button-row" key={index}>
                  <Field id={`wa-btn-type-${index}`} label={t("النوع", "Kind")} value={button.type} disabled={!editable} onChange={(type) => setButton(index, { type: type as WaButton["type"] })} options={[["url", t("رابط", "Link")], ["phone_number", t("اتصال", "Call")], ["quick_reply", t("رد سريع", "Quick reply")]]} />
                  <Field id={`wa-btn-text-${index}`} label={t("النص (20 حرفًا)", "Text (20 letters)")} value={button.text} disabled={!editable} maxLength={60} onChange={(text) => setButton(index, { text })} />
                  {button.type === "url" ? <Field id={`wa-btn-url-${index}`} dir="ltr" label={t("الرابط", "Link")} value={button.url ?? ""} disabled={!editable} onChange={(url) => setButton(index, { url })} />
                    : button.type === "phone_number" ? <Field id={`wa-btn-phone-${index}`} dir="ltr" label={t("الرقم", "Number")} value={button.phone_number ?? ""} disabled={!editable} onChange={(phone_number) => setButton(index, { phone_number })} /> : <span />}
                  {editable ? <IconButton icon="trash" label={t("حذف الزر", "Delete button")} onClick={() => edit({ buttons: content.buttons.filter((_, i) => i !== index) })} /> : null}
                </div>
              ))}
            </div>
          </Card>
        </div>

        <aside className="ma-em-stack ma-wa-side">
          <PhonePreview header={content.header} body={content.body} footer={content.footer} buttons={content.buttons} values={content.samples} />
          {!locked ? (
            <Card title={t("الفحص", "Checks")}>
              <ul className="ma-em-findings" aria-live="polite">
                {server.findings.map((row) => <li key={`${row.code}-${row.message}`} className={row.level === "error" ? "is-error" : "is-warning"}>{row.message}</li>)}
                {!server.findings.length ? <li>{t("لا ملاحظات. القالب مطابق للقواعد التي نعرفها.", "Nothing to fix. It follows the rules we know of.")}</li> : null}
              </ul>
            </Card>
          ) : null}
          <TemplateGuide />
        </aside>
      </div>

      {sheet ? <SubmitSheet draft={server} busy={move.isPending} canMove={canWrite} onMove={(state) => move.mutate(state)} onClose={() => setSheet(false)} /> : null}
      <ConfirmModal open={removing} onOpenChange={setRemoving} title={t("حذف هذا القالب؟", "Delete this template?")} message={server.title} description={t("لا يتأثر أي قالب في respond.io.", "Nothing changes in respond.io.")} confirmLabel={t("حذف", "Delete")} tone="warning" loading={move.isPending} onConfirm={() => move.mutate("archived")} />
    </>
  );
}

/** Every value to paste in respond.io's form, in its order. respond.io's API can't create templates. */
function SubmitSheet({ draft, busy, canMove, onMove, onClose }: { draft: WaDraftDetail; busy: boolean; canMove: boolean; onMove: (state: WaDraftState) => void; onClose: () => void }) {
  const t = useT();
  const { content } = draft;
  const rows: [string, string][] = [
    [t("الاسم", "Name"), draft.name],
    [t("الفئة", "Category"), draft.category === "UTILITY" ? "Utility" : "Marketing"],
    [t("اللغة", "Language"), draft.language === "ar" ? "Arabic" : draft.language],
    ...(content.header.kind === "text" ? [[t("الرأس", "Header"), content.header.text] as [string, string]] : content.header.kind !== "none" ? [[t("ملف الرأس", "Header file"), content.header.url] as [string, string]] : []),
    [t("النص", "Body"), content.body],
    ...variablesOf(content.body).map((key): [string, string] => [t(`مثال {{${key}}}`, `Sample {{${key}}}`), content.samples[key] ?? ""]),
    ...(content.footer ? [[t("التذييل", "Footer"), content.footer] as [string, string]] : []),
    ...content.buttons.flatMap((button, index): [string, string][] => [
      [t(`نص الزر ${index + 1}`, `Button ${index + 1} text`), button.text],
      ...(button.url && button.type === "url" ? [[t(`رابط الزر ${index + 1}`, `Button ${index + 1} link`), button.url] as [string, string]] : []),
      ...(button.phone_number && button.type === "phone_number" ? [[t(`رقم الزر ${index + 1}`, `Button ${index + 1} number`), button.phone_number] as [string, string]] : []),
    ]),
  ];
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("نُسخ", "Copied"));
    } catch {
      toast.error(t("تعذّر النسخ. حدد النص وانسخه.", "Couldn't copy. Select the text and copy it."));
    }
  };
  return (
    <Modal
      open
      onOpenChange={(next) => (next ? null : onClose())}
      size="lg"
      title={t("إرسال القالب إلى ميتا", "Submit the template to Meta")}
      footer={
        <>
          {canMove && draft.state === "ready" ? <Button kind="primary" icon="check" label={t("أرسلته في respond.io", "I submitted it in respond.io")} disabled={busy} onClick={() => onMove("submitted")} /> : null}
          {canMove ? <Button label={t("إعادته مسودة", "Back to draft")} disabled={busy} onClick={() => { onMove("draft"); onClose(); }} /> : null}
          <Button kind="ghost" label={t("إغلاق", "Close")} onClick={onClose} />
        </>
      }
    >
      <div className="ma-em-stack">
        <ol style={{ margin: 0, paddingInlineStart: 20, lineHeight: 1.8 }}>
          <li>{t("افتح respond.io ثم Settings › Channels › Emirate Number › Templates.", "Open respond.io, then Settings › Channels › Emirate Number › Templates.")}</li>
          <li>{t("أنشئ قالبًا جديدًا والصق القيم أدناه كما هي.", "Create a new template and paste the values below as they are.")}</li>
          <li>{t("اضغط Submit، ثم ارجع واضغط «أرسلته في respond.io».", "Press Submit, then come back and press “I submitted it in respond.io”.")}</li>
        </ol>
        <div>
          {rows.map(([label, value]) => (
            <div className="ma-wa-copy" key={label}>
              <div><small>{label}</small><p dir="auto">{value}</p></div>
              <IconButton icon="copy" label={t(`نسخ ${label}`, `Copy ${label}`)} onClick={() => void copy(value)} />
            </div>
          ))}
        </div>
        <p className="ma-em-stat">{t("كما سيراه العميل:", "As the customer will read it:")}</p>
        <p dir="auto" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{fillBody(content.body, content.samples)}</p>
      </div>
    </Modal>
  );
}
