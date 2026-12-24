import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { replaceSubscriptionFaqs, subscriptionKeys, subscriptionQueries, type SubscriptionFaqItem, type SubscriptionFaqs } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { Alert, Button, Card, ErrorAlert, Field, FormActions, IconButton, Loading, PageHead } from "@/components/ui/kit";
import { PageState } from "@/components/ui/primitives";
import { ToggleField } from "@/features/learning/product-form";

const MAX_FAQS = 40;
const TOKEN_RE = /\{\{\s*([a-z_]+)\s*\}\}/g;

type Draft = { id: string; question_ar: string; answer_ar: string; question_en: string; answer_en: string; is_active: boolean };

let nextLocalId = 0;

function draftOf(faq: SubscriptionFaqItem): Draft {
  return {
    id: faq.faq_id ?? `new-${nextLocalId++}`,
    question_ar: faq.question_ar,
    answer_ar: faq.answer_ar,
    question_en: faq.question_en ?? "",
    answer_en: faq.answer_en ?? "",
    is_active: faq.is_active,
  };
}

/** The first problem that stops this question from being saved, or null. */
function problemOf(draft: Draft, tokens: ReadonlySet<string>, t: (ar: string, en: string) => string): string | null {
  if (!draft.question_ar.trim() || !draft.answer_ar.trim()) return t("السؤال والإجابة بالعربية مطلوبان.", "The Arabic question and answer are required.");
  if (Boolean(draft.question_en.trim()) !== Boolean(draft.answer_en.trim())) {
    return t("اكتب السؤال والإجابة بالإنجليزية معاً، أو اتركهما فارغين.", "Give both the English question and answer, or leave both empty.");
  }
  for (const text of [draft.question_ar, draft.answer_ar, draft.question_en, draft.answer_en]) {
    for (const match of text.matchAll(TOKEN_RE)) {
      if (!tokens.has(match[1])) return t(`متغير غير معروف: {{${match[1]}}}`, `Unknown placeholder: {{${match[1]}}}`);
    }
  }
  return null;
}

/** The text with its placeholders filled the way the storefront shows it; a placeholder without a value stays as written. */
function fill(text: string, values: ReadonlyMap<string, string | null>): string {
  return text.replace(TOKEN_RE, (whole, token: string) => values.get(token) ?? whole);
}

function FaqsForm({ data }: { data: SubscriptionFaqs }) {
  const t = useT();
  const queryClient = useQueryClient();
  const writable = can("subscriptionsWrite.write");
  const [drafts, setDrafts] = useState<Draft[]>(() => data.faqs.map(draftOf));
  const [openId, setOpenId] = useState<string | null>(null);
  const values = new Map(data.placeholders.map((item) => [item.token, item.value ?? null]));
  const tokens = new Set(values.keys());

  const change = (id: string, patch: Partial<Draft>) => setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  const move = (index: number, by: -1 | 1) =>
    setDrafts((prev) => {
      const target = index + by;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  const add = () => {
    const draft = draftOf({ question_ar: "", answer_ar: "", is_active: true });
    setDrafts((prev) => [...prev, draft]);
    setOpenId(draft.id);
  };

  const problems = drafts.map((draft) => problemOf(draft, tokens, t));
  const invalid = problems.some(Boolean);

  const save = useMutation({
    mutationFn: (list: Draft[]) =>
      replaceSubscriptionFaqs({
        faqs: list.map((draft) => ({
          faq_id: draft.id.startsWith("new-") ? null : draft.id,
          question_ar: draft.question_ar.trim(),
          answer_ar: draft.answer_ar.trim(),
          question_en: draft.question_en.trim() || null,
          answer_en: draft.answer_en.trim() || null,
          is_active: draft.is_active,
        })),
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(subscriptionKeys.faqs(), saved);
      setDrafts(saved.faqs.map(draftOf));
      toast.success(t("تم الحفظ — تظهر الأسئلة في المتجر والمستشار الذكي", "Saved — the storefront and the AI advisor now use these"));
    },
  });

  return (
    <form
      className="ma-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!invalid) save.mutate(drafts);
      }}
    >
      {data.is_default ? (
        <Alert kind="info" title={t("الأسئلة الافتراضية", "Built-in questions")}>
          {t(
            "لم تُحفظ أسئلة بعد؛ هذه الأسئلة الافتراضية وتظهر الآن في المتجر. عدّلها ثم احفظ لتصبح قائمتك.",
            "Nothing saved yet; these built-in questions are what the storefront shows now. Edit and save to make the list yours.",
          )}
        </Alert>
      ) : null}

      <div className="ma-cols ma-cols--2">
        <fieldset disabled={!writable} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "var(--space-3)", alignContent: "start" }}>
          {drafts.map((draft, index) => {
            const open = openId === draft.id;
            const problem = problems[index];
            return (
              <Card key={draft.id}>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                  <button
                    type="button"
                    className="ma-btn ma-btn--bare"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : draft.id)}
                    style={{ flex: 1, justifyContent: "flex-start", textAlign: "start", whiteSpace: "normal", opacity: draft.is_active ? 1 : 0.55 }}
                  >
                    <span dir="rtl">
                      {index + 1}. {draft.question_ar.trim() || t("سؤال جديد", "New question")}
                      {draft.is_active ? "" : ` (${t("مخفي", "hidden")})`}
                    </span>
                  </button>
                  <IconButton iconNode={<ArrowUp aria-hidden="true" className="size-4 fill-none" />} label={t("تحريك لأعلى", "Move up")} onClick={() => move(index, -1)} disabled={index === 0} />
                  <IconButton iconNode={<ArrowDown aria-hidden="true" className="size-4 fill-none" />} label={t("تحريك لأسفل", "Move down")} onClick={() => move(index, 1)} disabled={index === drafts.length - 1} />
                  <IconButton
                    iconNode={<Trash2 aria-hidden="true" className="size-4 fill-none" />}
                    label={t("حذف السؤال", "Delete question")}
                    onClick={() => setDrafts((prev) => prev.filter((d) => d.id !== draft.id))}
                  />
                </div>
                {problem ? <p className="ma-help" style={{ color: "var(--danger)" }}>{problem}</p> : null}
                {open ? (
                  <div className="ma-form" style={{ marginTop: "var(--space-3)" }}>
                    <Field id={`faq-q-ar-${draft.id}`} label={t("السؤال (عربي)", "Question (Arabic)")} required dir="rtl" maxLength={300}
                      value={draft.question_ar} onChange={(value) => change(draft.id, { question_ar: value })} />
                    <Field id={`faq-a-ar-${draft.id}`} type="textarea" rows={4} label={t("الإجابة (عربي)", "Answer (Arabic)")} required dir="rtl" maxLength={2000}
                      value={draft.answer_ar} onChange={(value) => change(draft.id, { answer_ar: value })} />
                    <Field id={`faq-q-en-${draft.id}`} label={t("السؤال (إنجليزي)", "Question (English)")} dir="ltr" maxLength={300}
                      value={draft.question_en} onChange={(value) => change(draft.id, { question_en: value })}
                      hint={t("اختياري؛ بدونه تظهر النسخة العربية.", "Optional; without it the Arabic text is shown.")} />
                    <Field id={`faq-a-en-${draft.id}`} type="textarea" rows={4} label={t("الإجابة (إنجليزي)", "Answer (English)")} dir="ltr" maxLength={2000}
                      value={draft.answer_en} onChange={(value) => change(draft.id, { answer_en: value })} />
                    <ToggleField id={`faq-active-${draft.id}`} label={t("ظاهر في المتجر والمستشار", "Shown on the storefront and to the advisor")}
                      checked={draft.is_active} onChange={(checked) => change(draft.id, { is_active: checked })} />
                  </div>
                ) : null}
              </Card>
            );
          })}
          {writable ? (
            <Button
              kind="soft"
              iconNode={<Plus aria-hidden="true" className="size-4 fill-none" />}
              label={t("إضافة سؤال", "Add a question")}
              onClick={add}
              disabled={drafts.length >= MAX_FAQS}
            />
          ) : null}
        </fieldset>

        <div style={{ display: "grid", gap: "var(--space-4)", alignContent: "start" }}>
          <Card title={t("المتغيرات", "Placeholders")}>
            <p className="ma-help">
              {t(
                "اكتب المتغير داخل السؤال أو الإجابة ليظهر مكانه السعر أو العدد الحالي من الباقات المنشورة، فلا تحتاج إلى تعديل الإجابات عند تغيير الأسعار. السؤال الذي يحتوي متغيراً بلا قيمة لا يظهر.",
                "Write a placeholder inside a question or an answer and the current price or count from the published plans appears in its place, so answers never need editing when prices change. A question with a placeholder that has no value is not shown.",
              )}
            </p>
            <table className="ma-table">
              <thead>
                <tr>
                  <th>{t("المتغير", "Placeholder")}</th>
                  <th>{t("يعني", "Stands for")}</th>
                  <th>{t("القيمة الآن", "Value now")}</th>
                </tr>
              </thead>
              <tbody>
                {data.placeholders.map((item) => (
                  <tr key={item.token}>
                    <td><code dir="ltr">{`{{${item.token}}}`}</code></td>
                    <td>{item.meaning}</td>
                    <td>{item.value ? <bdi>{item.value}</bdi> : <span style={{ color: "var(--fg-muted)" }}>{t("لا قيمة", "No value")}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card title={t("كما تظهر في المتجر", "As the storefront shows them")}>
            <div dir="rtl" style={{ display: "grid", gap: "var(--space-3)" }}>
              {drafts.filter((draft) => draft.is_active && draft.question_ar.trim()).map((draft) => (
                <details key={draft.id} open={openId === draft.id}>
                  <summary style={{ cursor: "pointer", fontWeight: 700 }}>{fill(draft.question_ar, values)}</summary>
                  <p style={{ margin: "var(--space-2) 0 0", color: "var(--fg-muted)", lineHeight: 1.9 }}>{fill(draft.answer_ar, values)}</p>
                </details>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
      {writable ? (
        <FormActions>
          <Button kind="primary" type="submit" disabled={invalid || save.isPending}
            label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ الأسئلة", "Save questions")} />
          {data.is_default ? null : (
            <Button
              kind="ghost"
              disabled={save.isPending}
              label={t("استعادة الأسئلة الافتراضية", "Restore the built-in questions")}
              onClick={() => {
                if (window.confirm(t("ستُحذف أسئلتك المحفوظة وتعود الأسئلة الافتراضية. متابعة؟", "Your saved questions will be deleted and the built-in ones restored. Continue?"))) {
                  save.mutate([]);
                }
              }}
            />
          )}
        </FormActions>
      ) : null}
    </form>
  );
}

/**
 * The questions customers ask about the subscriptions (`/admin/subscriptions/faqs`): shown on the storefront's
 * plans pages and used by the AI advisor to answer the same questions in chat.
 */
export default function SubscriptionFaqsPage() {
  const t = useT();
  const faqs = useQuery(subscriptionQueries.faqs());
  return (
    <>
      <PageHead
        title={t("أسئلة الاشتراكات الشائعة", "Subscription FAQ")}
        sub={t(
          "ما يسأله العملاء قبل الاشتراك: ماذا تفتح الباقة، وهل الدبلومات مشمولة، والسعر، والتجديد والإلغاء. تظهر في صفحات الباقات ويجيب منها المستشار الذكي.",
          "What customers ask before subscribing: what a plan opens, whether diplomas are included, price, renewal and cancelling. Shown on the plans pages, and the AI advisor answers from them.",
        )}
      />
      <PageState error={faqs.error}>
        {faqs.isLoading ? <Loading /> : null}
        {faqs.data ? <FaqsForm key={faqs.dataUpdatedAt} data={faqs.data} /> : null}
      </PageState>
    </>
  );
}
