import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import {
  deleteUiTemplate,
  labAiKeys,
  labUiTemplateKeys,
  labUiTemplateQueries,
  requestUiTemplatePublish,
  restoreUiTemplateVersion,
  saveUiTemplateDraft,
  setUiTemplateStatus,
  updateUiTemplate,
  type UiTemplateDefinition,
  type UiTemplateDetail,
  type UiTemplateIssue,
} from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { Alert, Badge, Button, Card, Dl, Empty, ErrorAlert, Field, FormActions, Loading, PageHead } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

import { IssueList, SchemaForm, type JsonSchema, type SchemaIssue } from "../schema-form";
import { OpenReviewLink, QualityCheckButton } from "../components/quality-report";
import { SurfaceFilesEditor } from "../components/surface-files-editor";
import { TemplatePreviewCard } from "../components/template-preview";
import { TEMPLATE_CATEGORIES, TEMPLATE_SCOPES, TEMPLATE_STATUS, normalizeTemplate, templateName } from "../template-model";

const TABS = [
  ["code", { ar: "الكود", en: "Code" }],
  ["settings", { ar: "نموذج الإعدادات", en: "Settings form" }],
  ["contract", { ar: "الأحداث والمتغيّرات", en: "Events & variables" }],
  ["preview", { ar: "المعاينة", en: "Preview" }],
  ["basics", { ar: "البطاقة", en: "Card" }],
  ["versions", { ar: "الإصدارات", en: "Versions" }],
] as const;
type Tab = (typeof TABS)[number][0];

const ANY_OBJECT: JsonSchema = { type: "object", additionalProperties: true };

export function UiTemplateStudioPage() {
  const { templateId = "" } = useParams();
  const detail = useQuery(labUiTemplateQueries.detail(templateId));
  if (detail.error) return <ErrorAlert error={detail.error} />;
  if (!detail.data) return <Loading />;
  return <Studio key={`${detail.data.template.template_id}:${detail.data.template.draft_revision}`} detail={detail.data} />;
}

function Studio({ detail }: { detail: UiTemplateDetail }) {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const template = detail.template;
  const tab = (params.get("tab") as Tab | null) ?? "code";
  const canWrite = can("labs.write") && template.status !== "archived";
  const canPublish = can("labs.publish");

  const [definition, setDefinition] = useState<UiTemplateDefinition>(() => normalizeTemplate(detail.definition));
  const [baseline, setBaseline] = useState(() => JSON.stringify(normalizeTemplate(detail.definition)));
  const [live, setLive] = useState<UiTemplateIssue[] | null>(null);
  const [trial, setTrial] = useState<Record<string, unknown> | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [summary, setSummary] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dirty = JSON.stringify(definition) !== baseline;
  const set = (patch: Partial<UiTemplateDefinition>) => setDefinition((current) => ({ ...current, ...patch }));
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: labUiTemplateKeys.all });
    void queryClient.invalidateQueries({ queryKey: labAiKeys.all });
  };

  // The preview's check speaks about the draft on screen; the stored one about the saved draft.
  const issues: SchemaIssue[] = useMemo(
    () => (live ?? detail.issues ?? []).map((issue) => ({ path: issue.path.replace(/^\/definition/, ""), message: issue.message, level: issue.level })),
    [live, detail.issues],
  );
  const errors = issues.filter((issue) => issue.level === "error");
  const warnings = issues.filter((issue) => issue.level === "warning");
  const onIssues = useCallback((found: UiTemplateIssue[]) => setLive(found), []);

  const setTab = (next: Tab) =>
    setParams((prev) => {
      const copy = new URLSearchParams(prev);
      copy.set("tab", next);
      return copy;
    });

  const save = useMutation({
    mutationFn: () => saveUiTemplateDraft(template.template_id, definition, template.draft_revision),
    onSuccess: (next) => {
      const normalized = normalizeTemplate(next.definition);
      setDefinition(normalized);
      setBaseline(JSON.stringify(normalized));
      setLive(null);
      toast.success(t("حُفظت مسودة القالب", "Template draft saved"));
      refresh();
    },
  });
  const request = useMutation({
    mutationFn: () => requestUiTemplatePublish(template.template_id, summary.trim()),
    onSuccess: (change) => {
      setRequesting(false);
      refresh();
      navigate(`/learning/labs/changes/${change.change_request_id}`);
    },
  });
  const archive = useMutation({
    mutationFn: () => setUiTemplateStatus(template.template_id, template.status === "archived" ? "draft" : "archived"),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => deleteUiTemplate(template.template_id),
    onSuccess: () => {
      refresh();
      navigate("/learning/labs/templates");
    },
  });

  const conflict = save.error instanceof ApiError && save.error.status === 409;
  const schema = detail.definition_schema as JsonSchema;
  const part = (name: "events" | "variables", title: string): JsonSchema => ({ ...(schema.properties?.[name] ?? { type: "array" }), title, $defs: schema.$defs });
  const issuesUnder = (prefix: string) =>
    issues.filter((issue) => issue.path.startsWith(prefix)).map((issue) => ({ ...issue, path: issue.path.slice(prefix.length) }));
  const card = useMemo(() => ({ key: template.key, name: template.name }), [template.key, template.name]);
  const settingsSchema = definition.settings_schema as JsonSchema;
  const trialSettings = trial ?? definition.defaults;

  return (
    <>
      <PageHead
        back={{ href: "/learning/labs/templates", label: t("قوالب الواجهات", "UI templates") }}
        title={templateName(template)}
        status={<Badge def={TEMPLATE_STATUS[template.status]} />}
        sub={
          <span>
            <bdi dir="ltr">{template.key}</bdi>
            {template.published_version ? ` · v${template.published_version}` : ` · ${t("لم يُعتمد بعد", "not approved yet")}`}
            {detail.has_unpublished_changes ? ` · ${t("تغييرات لم تُعتمد", "changes not approved yet")}` : ""}
          </span>
        }
        actions={
          <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
            <OpenReviewLink targetId={template.template_id} />
            <QualityCheckButton target="template" id={template.template_id} />
            {canWrite ? <Button sm kind="primary" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ المسودة", "Save draft")} disabled={!dirty || save.isPending} onClick={() => save.mutate()} /> : null}
            {canWrite ? (
              <Button
                sm
                kind="soft"
                icon="send"
                label={t("إرسال للمراجعة", "Send for review")}
                disabled={dirty || !detail.has_unpublished_changes || errors.length > 0}
                title={dirty ? t("احفظ المسودة أولًا", "Save the draft first") : errors.length ? t("أصلح الأخطاء أولًا", "Fix the errors first") : undefined}
                onClick={() => setRequesting(true)}
              />
            ) : null}
          </span>
        }
      />

      <nav className="ma-pagetabs" aria-label={t("أقسام القالب", "Template sections")}>
        {TABS.map(([slug, label]) => (
          <button
            key={slug}
            type="button"
            className="ma-pagetabs__btn"
            aria-current={slug === tab ? "page" : undefined}
            onClick={() => setTab(slug)}
            style={{ background: "none", border: 0, cursor: "pointer", font: "inherit", color: "inherit", padding: "inherit", borderBlockEnd: slug === tab ? "2px solid var(--accent)" : "2px solid transparent" }}
          >
            {t(label.ar, label.en)}
          </button>
        ))}
      </nav>

      {template.status === "archived" ? (
        <Alert kind="warning" title={t("القالب مؤرشف", "This template is archived")}>
          {t("لا يُعرض للمختبرات الجديدة. المختبرات التي تستخدمه تبقى تعمل.", "It is not offered to new labs. Labs that already use it keep working.")}
        </Alert>
      ) : null}
      {errors.length ? (
        <Alert kind="danger" title={t(`${errors.length} خطأ يمنع الإرسال للمراجعة`, `${errors.length} error(s) block sending for review`)}>
          <IssueList issues={errors.slice(0, 30)} />
        </Alert>
      ) : null}
      {warnings.length ? (
        <Alert kind="warning" title={t(`${warnings.length} تنبيه`, `${warnings.length} warning(s)`)}>
          <IssueList issues={warnings.slice(0, 30)} />
        </Alert>
      ) : null}
      {conflict ? (
        <Alert kind="danger" title={t("عُدّل القالب منذ فتحه", "The template changed since you opened it")}>
          {t("أعد التحميل لترى أحدث نسخة. تعديلاتك غير المحفوظة ستضيع.", "Reload to get the latest draft. Your unsaved edits will be lost.")}
          <div style={{ marginBlockStart: 8 }}>
            <Button sm kind="soft" label={t("إعادة التحميل", "Reload")} onClick={() => window.location.reload()} />
          </div>
        </Alert>
      ) : save.error ? (
        <ErrorAlert error={save.error} />
      ) : null}
      {dirty ? <p className="ma-help">{t("لديك تغييرات غير محفوظة.", "You have unsaved changes.")}</p> : null}

      <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, minInlineSize: 0, display: "grid", gap: "var(--space-4)" }}>
        {tab === "code" ? (
          <>
            <Card title={t("ملفات الواجهة", "UI files")}>
              <p className="ma-help">
                {t(
                  "الكود يعمل في نطاق معزول بلا شبكة. يقرأ إعداداته من lab.props وحالة التشغيل من lab.state، ويبلّغ بما فعله المتدرّب عبر lab.emit. لا تكتب فيه نصًّا يخصّ مختبرًا واحدًا: كل ما يتغيّر من مختبر لآخر إعداد.",
                  "The code runs on an isolated host with no network. It reads its settings from lab.props and the run from lab.state, and reports what the learner did with lab.emit. Put nothing lab-specific in it: whatever changes from lab to lab is a setting.",
                )}
              </p>
              <SurfaceFilesEditor value={definition.files} onChange={(files) => set({ files })} />
            </Card>
            <Card title={t("إعدادات التشغيل", "Run settings")}>
              <div className="ma-form-grid">
                <Field id="tpl-scope" label={t("المكان", "Where it goes")} options={TEMPLATE_SCOPES.map(([value, label]): [string, string] => [value, t(label.ar, label.en)])} value={definition.scope} onChange={(scope) => set({ scope: scope as UiTemplateDefinition["scope"] })} />
                <Field id="tpl-height" type="number" label={t("الارتفاع (بكسل)", "Height (px)")} value={definition.height} onChange={(value) => set({ height: Math.max(120, Math.min(2000, Number(value) || 480)) })} />
                <Field id="tpl-libs" dir="ltr" label={t("المكتبات المعتمدة", "Approved libraries")} hint={t("معرّفات مفصولة بفواصل، مثل chartjs, gsap. القائمة في مرجع SDK أسفل المحرّر.", "Ids separated by commas, such as chartjs, gsap. The list is in the SDK reference under the editor.")} value={definition.libs.join(", ")} onChange={(value) => set({ libs: value.split(",").map((item) => item.trim()).filter(Boolean) })} />
                <Field id="tpl-expose" dir="ltr" label={t("المتغيّرات التي يقرؤها", "Variables it reads")} hint={t("* تعني كل متغيّرات المختبر.", "* means every variable of the lab.")} value={definition.expose.join(", ")} onChange={(value) => set({ expose: value.split(",").map((item) => item.trim()).filter(Boolean) })} />
              </div>
              <Field id="tpl-fallback" type="textarea" rows={2} label={t("نص بديل إن تعذّر عرض الواجهة", "Text shown if the UI cannot load")} value={definition.fallback ?? ""} onChange={(fallback) => set({ fallback: fallback || null })} />
              <Field id="tpl-usage" type="textarea" rows={4} label={t("متى يُستخدم وما معنى كل إعداد", "When to use it and what each setting does")} hint={t("يقرؤه المؤلفون ومساعد المختبرات قبل اختيار القالب.", "Authors and the labs assistant read this before picking the template.")} value={definition.usage ?? ""} onChange={(usage) => set({ usage: usage || null })} />
            </Card>
          </>
        ) : null}

        {tab === "settings" ? (
          <>
            <Card title={t("نموذج الإعدادات (JSON Schema)", "Settings form (JSON Schema)")}>
              <p className="ma-help">
                {t(
                  "صف الإعدادات التي يملؤها مؤلف المختبر: كائن واحد خصائصه نصوص وأرقام وقيم نعم/لا وقوائم. أعطِ كل إعداد عنوانًا (title) يفهمه المؤلف.",
                  "Describe the settings a lab author fills in: one object whose properties are strings, numbers, yes/no values and lists. Give each setting a title an author understands.",
                )}
              </p>
              <SchemaForm schema={ANY_OBJECT} value={definition.settings_schema} onChange={(value) => set({ settings_schema: (value ?? {}) as Record<string, unknown> })} />
              {issuesUnder("/settings_schema").length ? <IssueList issues={issuesUnder("/settings_schema")} /> : null}
            </Card>
            <Card title={t("القيم الافتراضية", "Default values")}>
              <p className="ma-help">{t("ما يبدأ به كل استخدام جديد. اجعلها عرضًا يعمل من أول لحظة.", "What every new use starts with. Make them a demo that works at once.")}</p>
              <SchemaForm schema={settingsSchema} value={definition.defaults} onChange={(value) => set({ defaults: (value ?? {}) as Record<string, unknown> })} issues={issuesUnder("/defaults")} />
            </Card>
          </>
        ) : null}

        {tab === "contract" ? (
          <Card title={t("ما يحتاجه القالب من المختبر", "What the template needs from a lab")}>
            <p className="ma-help">
              {t(
                "الأحداث هي ما تبلّغ به الواجهة الخادم، والمتغيّرات هي الحالة التي تحتاجها. تُضاف إلى المختبر عند استخدام القالب إن لم تكن فيه. لا تضع هنا درجات ولا انتقالًا بين الصفحات: هذه يحدّدها كل مختبر.",
                "Events are what the UI reports to the server; variables are the state it needs. They are added to a lab when it uses the template, unless the lab already has them. Leave out scores and page jumps: each lab sets those.",
              )}
            </p>
            <SchemaForm schema={part("variables", t("المتغيّرات", "Variables"))} value={definition.variables} onChange={(value) => set({ variables: (value ?? []) as Record<string, unknown>[] })} issues={issuesUnder("/variables")} />
            <SchemaForm schema={part("events", t("الأحداث", "Events"))} value={definition.events} onChange={(value) => set({ events: (value ?? []) as Record<string, unknown>[] })} issues={issuesUnder("/events")} />
          </Card>
        ) : null}
      </fieldset>

      {tab === "preview" ? (
        <>
          <Card
            title={t("جرّب بإعدادات مختلفة", "Try other settings")}
            actions={trial ? <Button sm kind="ghost" label={t("العودة للقيم الافتراضية", "Back to the defaults")} onClick={() => setTrial(null)} /> : undefined}
          >
            <p className="ma-help">{t("هذه القيم للتجربة فقط ولا تُحفظ في القالب.", "These values are for trying only; they are not saved in the template.")}</p>
            <SchemaForm schema={settingsSchema} value={trialSettings} onChange={(value) => setTrial((value ?? {}) as Record<string, unknown>)} />
          </Card>
          <TemplatePreviewCard card={card} definition={definition} settings={trial} onIssues={onIssues} />
        </>
      ) : null}

      {tab === "basics" ? <BasicsTab detail={detail} canWrite={can("labs.write")} canPublish={canPublish} onArchive={() => archive.mutate()} onDelete={() => setConfirmDelete(true)} /> : null}
      {tab === "versions" ? <VersionsTab detail={detail} canWrite={canWrite} dirty={dirty} /> : null}
      {archive.error ? <ErrorAlert error={archive.error} /> : null}

      <Modal
        open={requesting}
        onOpenChange={setRequesting}
        title={t("إرسال القالب للمراجعة", "Send the template for review")}
        description={t(
          "يُفحص الكود آليًّا ثم يراجعه الذكاء الاصطناعي الآن، وبعدها يقرأ شخص يملك صلاحية النشر الكود كاملًا ويجرّب المعاينة ثم يعتمد. بعد الاعتماد يصبح القالب متاحًا للمختبرات.",
          "The code is checked automatically and reviewed by AI now. Then a person with the publish permission reads the full code, tries the preview and approves. After that, labs can use the template.",
        )}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setRequesting(false)} />
            <Button kind="primary" label={request.isPending ? t("جارٍ الفحص والمراجعة…", "Checking and reviewing…") : t("إرسال", "Send")} disabled={request.isPending || summary.trim().length < 10} onClick={() => request.mutate()} />
          </>
        }
      >
        <Field id="tpl-request-summary" type="textarea" rows={4} required label={t("ماذا يفعل القالب وما الذي تغيّر؟", "What does the template do, and what changed?")} hint={t("عشرة أحرف على الأقل. يقرؤه المراجِع قبل الكود.", "At least ten characters. The reviewer reads this before the code.")} value={summary} onChange={setSummary} />
        {request.error ? <ErrorAlert error={request.error} /> : null}
      </Modal>

      <ConfirmModal
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("حذف القالب", "Delete the template")}
        message={
          template.published_version
            ? t("لهذا القالب إصدار معتمد قد تستخدمه مختبرات، لذلك يُؤرشف ولا يُحذف.", "This template has an approved version that labs may use, so it is archived, not deleted.")
            : t("يُحذف القالب ومسودته نهائيًّا.", "The template and its draft are deleted for good.")
        }
        confirmLabel={template.published_version ? t("أرشفة", "Archive") : t("حذف", "Delete")}
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
      {remove.error ? <ErrorAlert error={remove.error} /> : null}
    </>
  );
}

function BasicsTab({ detail, canWrite, canPublish, onArchive, onDelete }: { detail: UiTemplateDetail; canWrite: boolean; canPublish: boolean; onArchive: () => void; onDelete: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const template = detail.template;
  const [form, setForm] = useState({
    nameAr: template.name?.ar ?? "",
    nameEn: template.name?.en ?? "",
    description: template.description?.ar ?? "",
    category: template.category,
  });
  const save = useMutation({
    mutationFn: () =>
      updateUiTemplate(template.template_id, {
        name: form.nameEn.trim() ? { ar: form.nameAr.trim(), en: form.nameEn.trim() } : { ar: form.nameAr.trim() },
        description: { ar: form.description.trim() },
        category: form.category,
      }),
    onSuccess: () => {
      toast.success(t("حُفظت البطاقة", "Card saved"));
      void queryClient.invalidateQueries({ queryKey: labUiTemplateKeys.all });
    },
  });
  return (
    <Card title={t("بطاقة القالب", "Template card")}>
      <div className="ma-form-grid">
        <Field id="tplc-name-ar" required label={t("الاسم بالعربية", "Name (Arabic)")} readOnly={!canWrite} value={form.nameAr} onChange={(nameAr) => setForm((f) => ({ ...f, nameAr }))} />
        <Field id="tplc-name-en" dir="ltr" label={t("الاسم بالإنجليزية", "Name (English)")} readOnly={!canWrite} value={form.nameEn} onChange={(nameEn) => setForm((f) => ({ ...f, nameEn }))} />
        <Field id="tplc-key" dir="ltr" readOnly label={t("المفتاح", "Key")} value={template.key} onChange={() => undefined} />
        <Field id="tplc-category" label={t("التصنيف", "Category")} options={TEMPLATE_CATEGORIES.map(([value, label]): [string, string] => [value, t(label.ar, label.en)])} value={form.category} onChange={(category) => setForm((f) => ({ ...f, category }))} />
      </div>
      <Field id="tplc-description" type="textarea" rows={2} label={t("وصف قصير", "Short description")} readOnly={!canWrite} value={form.description} onChange={(description) => setForm((f) => ({ ...f, description }))} />
      {save.error ? <ErrorAlert error={save.error} /> : null}
      <FormActions>
        {canWrite ? <Button kind="primary" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ البطاقة", "Save card")} disabled={save.isPending || !form.nameAr.trim()} onClick={() => save.mutate()} /> : null}
        {canPublish ? <Button kind="ghost" label={template.status === "archived" ? t("إلغاء الأرشفة", "Bring back") : t("أرشفة", "Archive")} onClick={onArchive} /> : null}
        {canPublish && !template.published_version ? <Button kind="ghost" icon="trash" label={t("حذف", "Delete")} onClick={onDelete} /> : null}
      </FormActions>
      <Dl
        rows={[
          [t("أُنشئ", "Created"), formatDateTime(template.created_at)],
          [t("آخر تحديث", "Updated"), formatDateTime(template.updated_at)],
          [t("آخر اعتماد", "Last approved"), template.published_at ? `${formatDateTime(template.published_at)} · v${template.published_version}` : "—"],
          [t("مراجعة المسودة", "Draft revision"), <span key="rev" className="ma-num">{template.draft_revision}</span>],
        ]}
      />
    </Card>
  );
}

function VersionsTab({ detail, canWrite, dirty }: { detail: UiTemplateDetail; canWrite: boolean; dirty: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const template = detail.template;
  const versions = useQuery(labUiTemplateQueries.versions(template.template_id));
  const restore = useMutation({
    mutationFn: (version: number) => restoreUiTemplateVersion(template.template_id, version),
    onSuccess: (_next, version) => {
      toast.success(t(`نُسخ الإصدار ${version} إلى المسودة`, `Version ${version} copied into the draft`));
      void queryClient.invalidateQueries({ queryKey: labUiTemplateKeys.all });
    },
  });
  if (versions.error) return <ErrorAlert error={versions.error} />;
  if (!versions.data) return <Loading />;
  return (
    <Card title={t("الإصدارات المعتمدة", "Approved versions")}>
      <p className="ma-help">
        {t(
          "كل إصدار اعتمده شخص بعد قراءة الكود. المختبرات تحتفظ بالإصدار الذي استخدمته إلى أن يُحدَّث البلوك فيها.",
          "A person approved each version after reading the code. A lab keeps the version it used until its block is updated.",
        )}
      </p>
      {restore.error ? <ErrorAlert error={restore.error} /> : null}
      {versions.data.items.length ? (
        <div style={{ overflowX: "auto" }}>
          <table className="ma-table">
            <thead>
              <tr>
                <th>{t("الإصدار", "Version")}</th>
                <th>{t("اعتُمد", "Approved")}</th>
                <th>{t("ملاحظات", "Notes")}</th>
                <th>{t("بصمة الكود", "Code fingerprint")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {versions.data.items.map((version) => (
                <tr key={version.template_version_id}>
                  <td className="ma-num">v{version.version}{version.version === template.published_version ? ` · ${t("الحالي", "current")}` : ""}</td>
                  <td>{formatDateTime(version.published_at)}</td>
                  <td>{version.changelog || "—"}</td>
                  <td><bdi dir="ltr" className="ma-help">{version.code_sha.slice(0, 12)}</bdi></td>
                  <td>
                    {canWrite ? (
                      <Button sm kind="ghost" label={t("نسخ إلى المسودة", "Copy into the draft")} disabled={restore.isPending || dirty} title={dirty ? t("احفظ المسودة أولًا", "Save the draft first") : undefined} onClick={() => restore.mutate(version.version)} />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty text={t("لا إصدار معتمدًا بعد. أرسل القالب للمراجعة.", "No approved version yet. Send the template for review.")} />
      )}
    </Card>
  );
}

export default UiTemplateStudioPage;
