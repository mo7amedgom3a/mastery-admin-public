import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { advisorKeys, advisorQueries, replaceAdvisorFaqs, type AdvisorFaqItem, type AdvisorFaqs } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { Alert, Button, Card, ErrorAlert, Field, FormActions, IconButton, Loading, PageHead } from "@/components/ui/kit";
import { PageState } from "@/components/ui/primitives";
import { ToggleField } from "@/features/learning/product-form";

const MAX_FAQS = 80;
const MAX_ALIASES = 15;
const TOKEN_RE = /\{\{\s*([a-z_]+)\s*\}\}/g;

type Draft = Omit<AdvisorFaqItem, "faq_id" | "question_en" | "answer_en" | "aliases"> & {
  id: string;
  question_en: string;
  answer_en: string;
  /** One phrasing on each line. */
  aliases: string;
};

let nextLocalId = 0;

const draftOf = (faq: AdvisorFaqItem): Draft => ({
  ...faq,
  id: faq.faq_id ?? `new-${nextLocalId++}`,
  question_en: faq.question_en ?? "",
  answer_en: faq.answer_en ?? "",
  aliases: (faq.aliases ?? []).join("\n"),
});

const linesOf = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);

/** The first problem that stops this question from being saved, or null. */
function problemOf(draft: Draft, tokens: ReadonlySet<string>, t: (ar: string, en: string) => string): string | null {
  if (!draft.question_ar.trim() || !draft.answer_ar.trim()) return t("السؤال والإجابة بالعربية مطلوبان.", "The Arabic question and answer are required.");
  if (Boolean(draft.question_en.trim()) !== Boolean(draft.answer_en.trim())) {
    return t("اكتب السؤال والإجابة بالإنجليزية معاً، أو اتركهما فارغين.", "Give both the English question and answer, or leave both empty.");
  }
  if (linesOf(draft.aliases).length > MAX_ALIASES) return t(`${MAX_ALIASES} صيغة أخرى على الأكثر.`, `At most ${MAX_ALIASES} other phrasings.`);
  for (const text of [draft.question_ar, draft.answer_ar, draft.question_en, draft.answer_en]) {
    for (const match of text.matchAll(TOKEN_RE)) {
      if (!tokens.has(match[1])) return t(`متغير غير معروف: {{${match[1]}}}`, `Unknown placeholder: {{${match[1]}}}`);
    }
  }
  return null;
}

function FaqsForm({ data }: { data: AdvisorFaqs }) {
  const t = useT();
  const queryClient = useQueryClient();
  const writable = can("subscriptionsWrite.write");
  const [drafts, setDrafts] = useState<Draft[]>(() => data.faqs.map(draftOf));
  const [openId, setOpenId] = useState<string | null>(null);
  const tokens = new Set(data.placeholders.map((item) => item.token));

  const change = (id: string, patch: Partial<Draft>) => setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  /** Swaps with the next question of the same topic: that is the order the chat shows. */
  const move = (draft: Draft, by: -1 | 1) =>
    setDrafts((prev) => {
      const from = prev.findIndex((d) => d.id === draft.id);
      let to = from + by;
      while (to >= 0 && to < prev.length && prev[to].group !== draft.group) to += by;
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  const add = (group: string) => {
    const draft = draftOf({ group, question_ar: "", answer_ar: "", aliases: [], show_in_chat: true, offer_contact: false, is_active: true });
    setDrafts((prev) => [...prev, draft]);
    setOpenId(draft.id);
  };

  const problems = new Map(drafts.map((draft) => [draft.id, problemOf(draft, tokens, t)]));
  const invalid = [...problems.values()].some(Boolean);

  const save = useMutation({
    mutationFn: (list: Draft[]) =>
      replaceAdvisorFaqs({
        faqs: list.map(({ id, aliases, ...draft }) => ({
          ...draft,
          faq_id: id.startsWith("new-") ? null : id,
          question_ar: draft.question_ar.trim(),
          answer_ar: draft.answer_ar.trim(),
          question_en: draft.question_en.trim() || null,
          answer_en: draft.answer_en.trim() || null,
          aliases: linesOf(aliases),
        })),
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(advisorKeys.faqs(), saved);
      setDrafts(saved.faqs.map(draftOf));
      toast.success(t("تم الحفظ — يجيب المستشار بالنص الجديد خلال دقيقة", "Saved — the advisor answers with the new text within a minute"));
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
            "لم تُحفظ أسئلة بعد؛ هذه الأسئلة الافتراضية وهي التي يجيب بها المستشار الآن. عدّلها ثم احفظ لتصبح قائمتك.",
            "Nothing saved yet; the advisor answers with these built-in questions now. Edit and save to make the list yours.",
          )}
        </Alert>
      ) : null}

      <div className="ma-cols ma-cols--2">
        <fieldset disabled={!writable} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "grid", gap: "var(--space-4)", alignContent: "start" }}>
          {data.groups.map((group) => {
            const rows = drafts.filter((draft) => draft.group === group.id);
            return (
              <Card key={group.id} title={t(group.label_ar, group.label_en)}>
                <div style={{ display: "grid", gap: "var(--space-2)" }}>
                  {rows.map((draft, index) => {
                    const open = openId === draft.id;
                    const problem = problems.get(draft.id);
                    const flags = [draft.is_active ? null : t("متوقف", "off"), draft.is_active && !draft.show_in_chat ? t("لا يظهر في القائمة", "not listed") : null].filter(Boolean);
                    return (
                      <div key={draft.id} style={{ borderTop: index ? "1px solid var(--line)" : 0, paddingTop: index ? "var(--space-2)" : 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                          <button
                            type="button"
                            className="ma-btn ma-btn--bare"
                            aria-expanded={open}
                            onClick={() => setOpenId(open ? null : draft.id)}
                            style={{ flex: 1, minWidth: 0, justifyContent: "flex-start", textAlign: "start", whiteSpace: "normal", opacity: draft.is_active ? 1 : 0.55 }}
                          >
                            <span dir="rtl">
                              {draft.question_ar.trim() || t("سؤال جديد", "New question")}
                              {flags.length ? ` (${flags.join("، ")})` : ""}
                            </span>
                          </button>
                          <IconButton iconNode={<ArrowUp aria-hidden="true" className="size-4 fill-none" />} label={t("تحريك لأعلى", "Move up")} onClick={() => move(draft, -1)} disabled={index === 0} />
                          <IconButton iconNode={<ArrowDown aria-hidden="true" className="size-4 fill-none" />} label={t("تحريك لأسفل", "Move down")} onClick={() => move(draft, 1)} disabled={index === rows.length - 1} />
                          <IconButton
                            iconNode={<Trash2 aria-hidden="true" className="size-4 fill-none" />}
                            label={t("حذف السؤال", "Delete question")}
                            onClick={() => setDrafts((prev) => prev.filter((d) => d.id !== draft.id))}
                          />
                        </div>
                        {problem ? <p className="ma-help" style={{ color: "var(--danger)" }}>{problem}</p> : null}
                        {open ? (
                          <div className="ma-form" style={{ marginTop: "var(--space-3)" }}>
                            <Field id={`afaq-q-ar-${draft.id}`} label={t("السؤال (عربي)", "Question (Arabic)")} required dir="rtl" maxLength={300}
                              value={draft.question_ar} onChange={(value) => change(draft.id, { question_ar: value })} />
                            <Field id={`afaq-a-ar-${draft.id}`} type="textarea" rows={6} label={t("الإجابة (عربي)", "Answer (Arabic)")} required dir="rtl" maxLength={2000}
                              value={draft.answer_ar} onChange={(value) => change(draft.id, { answer_ar: value })} />
                            <Field id={`afaq-alias-${draft.id}`} type="textarea" rows={3} dir="auto" label={t("صيغ أخرى للسؤال", "Other ways to ask it")}
                              hint={t("صيغة في كل سطر، كما يكتبها العملاء. لا تظهر لأحد.", "One on each line, as customers write it. Never shown.")}
                              value={draft.aliases} onChange={(value) => change(draft.id, { aliases: value })} />
                            <Field id={`afaq-q-en-${draft.id}`} label={t("السؤال (إنجليزي)", "Question (English)")} dir="ltr" maxLength={300}
                              value={draft.question_en} onChange={(value) => change(draft.id, { question_en: value })} />
                            <Field id={`afaq-a-en-${draft.id}`} type="textarea" rows={4} label={t("الإجابة (إنجليزي)", "Answer (English)")} dir="ltr" maxLength={2000}
                              value={draft.answer_en} onChange={(value) => change(draft.id, { answer_en: value })} />
                            <Field id={`afaq-group-${draft.id}`} label={t("المجموعة", "Topic")} value={draft.group}
                              options={data.groups.map((item) => [item.id, t(item.label_ar, item.label_en)] as [string, string])}
                              onChange={(value) => change(draft.id, { group: value })} />
                            <ToggleField id={`afaq-active-${draft.id}`} label={t("يجيب به المستشار", "Used by the advisor")}
                              checked={draft.is_active} onChange={(checked) => change(draft.id, { is_active: checked })} />
                            <ToggleField id={`afaq-show-${draft.id}`} label={t("يظهر في «الأسئلة الشائعة» في المحادثة", "Listed under the common questions in the chat")}
                              checked={draft.show_in_chat} onChange={(checked) => change(draft.id, { show_in_chat: checked })} />
                            <ToggleField id={`afaq-contact-${draft.id}`} label={t("إظهار أزرار التواصل مع الفريق تحت الإجابة", "Show the team's contact buttons under the answer")}
                              checked={draft.offer_contact} onChange={(checked) => change(draft.id, { offer_contact: checked })} />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  {writable ? (
                    <Button kind="soft" iconNode={<Plus aria-hidden="true" className="size-4 fill-none" />} label={t("إضافة سؤال", "Add a question")}
                      onClick={() => add(group.id)} disabled={drafts.length >= MAX_FAQS} />
                  ) : null}
                </div>
              </Card>
            );
          })}
        </fieldset>

        <div style={{ display: "grid", gap: "var(--space-4)", alignContent: "start", minWidth: 0 }}>
          <Card title={t("المتغيرات", "Placeholders")}>
            <p className="ma-help">
              {t(
                "اكتب المتغير داخل السؤال أو الإجابة لتظهر مكانه القيمة الحالية. السؤال الذي يحتوي متغيراً بلا قيمة لا يظهر ولا يُستخدم.",
                "Write a placeholder inside a question or an answer and its current value appears in its place. A question with a placeholder that has no value is neither shown nor used.",
              )}
            </p>
            <div style={{ overflowX: "auto" }}>
              <table className="ma-table">
                <thead>
                  <tr>
                    <th>{t("المتغير", "Placeholder")}</th>
                    <th>{t("القيمة الآن", "Value now")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.placeholders.map((item) => (
                    <tr key={item.token}>
                      <td>
                        <code dir="ltr">{`{{${item.token}}}`}</code>
                        <div className="ma-help">{item.meaning}</div>
                      </td>
                      <td style={{ whiteSpace: "pre-line" }}>{item.value ? <bdi>{item.value}</bdi> : <span style={{ color: "var(--fg-muted)" }}>{t("لا قيمة", "No value")}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title={t("كما تظهر في المحادثة (آخر حفظ)", "As the chat shows them (last saved)")}>
            <div dir="rtl" style={{ display: "grid", gap: "var(--space-3)" }}>
              {data.preview.map((item) => (
                <details key={item.question}>
                  <summary style={{ cursor: "pointer", fontWeight: 700 }}>{item.question}</summary>
                  <p style={{ margin: "var(--space-2) 0 0", color: "var(--fg-muted)", lineHeight: 1.9, whiteSpace: "pre-line" }}>{item.answer}</p>
                </details>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
      {writable ? (
        <FormActions>
          <Button kind="primary" type="submit" disabled={invalid || save.isPending} label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ الأسئلة", "Save questions")} />
          {data.is_default ? null : (
            <Button
              kind="ghost"
              disabled={save.isPending}
              label={t("استعادة الأسئلة الافتراضية", "Restore the built-in questions")}
              onClick={() => {
                if (window.confirm(t("ستُحذف أسئلتك المحفوظة وتعود الأسئلة الافتراضية. متابعة؟", "Your saved questions will be deleted and the built-in ones restored. Continue?"))) save.mutate([]);
              }}
            />
          )}
        </FormActions>
      ) : null}
    </form>
  );
}

/** The storefront advisor's common questions (`/admin/advisor/faqs`): listed in the chat and answered word for word. */
export default function AdvisorFaqsPage() {
  const t = useT();
  const faqs = useQuery(advisorQueries.faqs());
  return (
    <>
      <PageHead
        title={t("أسئلة المستشار الشائعة", "Advisor common questions")}
        sub={t(
          "تظهر في «الأسئلة الشائعة» داخل محادثة المستشار، ويجيب عنها بالنص المكتوب هنا كما هو. أسئلة الاشتراك تُعدَّل من صفحة أسئلة الاشتراكات.",
          "Listed under the common questions in the advisor chat and answered word for word. Subscription questions are edited on the subscription FAQ page.",
        )}
      />
      <PageState error={faqs.error}>
        {faqs.isLoading ? <Loading /> : null}
        {faqs.data ? <FaqsForm key={faqs.dataUpdatedAt} data={faqs.data} /> : null}
      </PageState>
    </>
  );
}
