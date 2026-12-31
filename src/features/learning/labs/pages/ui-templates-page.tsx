import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { createUiTemplate, labUiTemplateKeys, labUiTemplateQueries, type UiTemplateSummary } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, Card, Empty, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";

import { TEMPLATE_CATEGORIES, TEMPLATE_SCOPES, TEMPLATE_STATUS, categoryLabel, templateName } from "../template-model";

const KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function slugify(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

function TemplateCard({ template }: { template: UiTemplateSummary }) {
  const t = useT();
  const category = categoryLabel(template.category);
  const scope = TEMPLATE_SCOPES.find(([key]) => key === template.scope)?.[1];
  return (
    <div className="ma-field" style={{ border: "1px solid var(--line)", borderRadius: "var(--radius-control)", padding: "var(--space-3)", gap: 6 }}>
      <div className="ma-cell-flex" style={{ justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
        <AppLink className="ma-link ma-link--plain" to={`/learning/labs/templates/${template.template_id}`}>
          <strong>{templateName(template)}</strong>
        </AppLink>
        <Badge def={TEMPLATE_STATUS[template.status]} />
      </div>
      <span className="ma-help">
        <bdi dir="ltr">{template.key}</bdi> · {t(category.ar, category.en)}
        {scope ? ` · ${t(scope.ar, scope.en)}` : ""}
        {template.published_version ? ` · v${template.published_version}` : ""}
      </span>
      {template.description?.ar ? <p className="ma-help" style={{ margin: 0 }}>{template.description.ar}</p> : null}
      <span className="ma-help">{t("آخر تحديث", "updated")} {formatDateTime(template.updated_at)}</span>
    </div>
  );
}

/**
 * Learning → Practice labs → UI templates: custom UI (HTML, CSS, JS with a form of settings) written
 * once and used in many labs. A person approves each version once; labs then use it with no second
 * code review.
 */
export function UiTemplatesPage() {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canWrite = can("labs.write");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ nameAr: "", nameEn: "", key: "", category: "custom", description: "" });
  const templates = useQuery(labUiTemplateQueries.list());

  const key = form.key || slugify(form.nameEn);
  const keyProblem = key && !KEY.test(key) ? t("أحرف إنجليزية صغيرة وأرقام وشرطات فقط", "Lower-case letters, digits and dashes only") : null;
  const create = useMutation({
    mutationFn: () =>
      createUiTemplate({
        key,
        name: form.nameEn.trim() ? { ar: form.nameAr.trim(), en: form.nameEn.trim() } : { ar: form.nameAr.trim() },
        description: { ar: form.description.trim() },
        category: form.category,
      }),
    onSuccess: (detail) => {
      void queryClient.invalidateQueries({ queryKey: labUiTemplateKeys.all });
      navigate(`/learning/labs/templates/${detail.template.template_id}`);
    },
  });

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const items = (templates.data?.items ?? []).filter(
      (item) =>
        (!category || item.category === category) &&
        (!needle || item.key.includes(needle) || templateName(item).toLowerCase().includes(needle) || templateName(item, false).toLowerCase().includes(needle)),
    );
    return {
      published: items.filter((item) => item.status === "published"),
      draft: items.filter((item) => item.status === "draft"),
      archived: items.filter((item) => item.status === "archived"),
    };
  }, [templates.data, query, category]);

  if (templates.error) return <ErrorAlert error={templates.error} />;
  if (templates.isLoading || !templates.data) return <Loading />;
  const total = templates.data.items.length;

  return (
    <>
      <PageHead
        back={{ href: "/learning/labs", label: t("المختبرات", "Labs") }}
        title={t("قوالب الواجهات", "UI templates")}
        sub={t(
          "القالب واجهة خاصة تُكتب مرة واحدة (HTML و CSS و JS مع نموذج إعدادات) وتُستخدم في مختبرات كثيرة. يعتمد شخص كل إصدار مرة واحدة، ثم تستخدمه المختبرات دون مراجعة كود ثانية.",
          "A template is custom UI written once (HTML, CSS and JS with a form of settings) and used in many labs. A person approves each version once; labs then use it with no second code review.",
        )}
        actions={canWrite ? <Button kind="primary" icon="plus" label={t("قالب جديد", "New template")} onClick={() => setCreating(true)} /> : undefined}
      />

      <div className="ma-cell-flex" style={{ gap: 8, flexWrap: "wrap" }}>
        <input className="ma-input" type="search" style={{ maxInlineSize: "22rem" }} placeholder={t("ابحث بالاسم أو المفتاح", "Search by name or key")} aria-label={t("بحث", "Search")} value={query} onChange={(event) => setQuery(event.target.value)} />
        <Button sm kind={category === "" ? "soft" : "ghost"} label={t("الكل", "All")} onClick={() => setCategory("")} />
        {TEMPLATE_CATEGORIES.map(([value, label]) => (
          <Button key={value} sm kind={category === value ? "soft" : "ghost"} label={t(label.ar, label.en)} onClick={() => setCategory(value)} />
        ))}
      </div>

      {!total ? (
        <Card>
          <Empty
            text={t(
              "لا قوالب بعد. اكتب قالبًا هنا، أو اطلب من مساعد المختبرات أن يكتبه ثم راجعه في «طلبات المراجعة».",
              "No templates yet. Write one here, or ask the labs assistant to write one and review it under “Review requests”.",
            )}
            action={canWrite ? <Button kind="primary" label={t("قالب جديد", "New template")} onClick={() => setCreating(true)} /> : undefined}
          />
        </Card>
      ) : (
        <>
          <Card title={t(`معتمدة وجاهزة للاستخدام (${groups.published.length})`, `Approved and ready to use (${groups.published.length})`)}>
            {groups.published.length ? (
              <div className="ma-form-grid">{groups.published.map((item) => <TemplateCard key={item.template_id} template={item} />)}</div>
            ) : (
              <p className="ma-help">{t("لا قالب معتمدًا بهذا البحث. القالب يظهر للمختبرات بعد اعتماد أول إصدار له.", "No approved template matches. A template shows up for labs once its first version is approved.")}</p>
            )}
          </Card>
          {groups.draft.length ? (
            <Card title={t(`مسودات لم تُعتمد بعد (${groups.draft.length})`, `Drafts not approved yet (${groups.draft.length})`)}>
              <div className="ma-form-grid">{groups.draft.map((item) => <TemplateCard key={item.template_id} template={item} />)}</div>
            </Card>
          ) : null}
          {groups.archived.length ? (
            <Card title={t(`مؤرشفة (${groups.archived.length})`, `Archived (${groups.archived.length})`)}>
              <div className="ma-form-grid">{groups.archived.map((item) => <TemplateCard key={item.template_id} template={item} />)}</div>
            </Card>
          ) : null}
        </>
      )}

      <Modal
        open={creating}
        onOpenChange={setCreating}
        title={t("قالب جديد", "New template")}
        description={t("يبدأ بقالب صغير يعمل (عدّاد بزر) لتعدّله. لا يراه أي مختبر قبل اعتماده.", "It starts as a small working template (a counter with a button) for you to change. No lab sees it before it is approved.")}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setCreating(false)} />
            <Button kind="primary" label={create.isPending ? t("جارٍ الإنشاء…", "Creating…") : t("إنشاء", "Create")} disabled={create.isPending || !form.nameAr.trim() || !key || !!keyProblem} onClick={() => create.mutate()} />
          </>
        }
      >
        <div className="ma-form-grid">
          <Field id="tpl-name-ar" required label={t("الاسم بالعربية", "Name (Arabic)")} value={form.nameAr} onChange={(nameAr) => setForm((f) => ({ ...f, nameAr }))} />
          <Field id="tpl-name-en" dir="ltr" label={t("الاسم بالإنجليزية", "Name (English)")} value={form.nameEn} onChange={(nameEn) => setForm((f) => ({ ...f, nameEn }))} />
          <Field id="tpl-key" dir="ltr" required label={t("المفتاح", "Key")} hint={t("يظهر في المختبرات التي تستخدم القالب ولا يتغيّر بعد الاعتماد.", "Shown in the labs that use the template; it cannot change after approval.")} error={keyProblem ?? undefined} value={key} onChange={(value) => setForm((f) => ({ ...f, key: value }))} />
          <Field id="tpl-category" label={t("التصنيف", "Category")} options={TEMPLATE_CATEGORIES.map(([value, label]): [string, string] => [value, t(label.ar, label.en)])} value={form.category} onChange={(value) => setForm((f) => ({ ...f, category: value }))} />
        </div>
        <Field id="tpl-description" type="textarea" rows={2} label={t("وصف قصير", "Short description")} value={form.description} onChange={(description) => setForm((f) => ({ ...f, description }))} />
        {create.error ? <ErrorAlert error={create.error} /> : null}
      </Modal>
    </>
  );
}

export default UiTemplatesPage;
