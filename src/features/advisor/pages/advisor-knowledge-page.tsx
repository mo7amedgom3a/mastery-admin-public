import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { advisorKeys, advisorQueries, correctAdvisorKnowledge, readAdvisorBrochure, type ProgramKnowledge, type ProgramKnowledgeItem } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { Alert, Button, Card, Empty, ErrorAlert, Field, FormActions, Loading, PageHead } from "@/components/ui/kit";
import { PageState } from "@/components/ui/primitives";

type Part = Exclude<keyof ProgramKnowledge, "modules" | "faqs">;

const PARTS: { key: Part; label: [string, string]; list: boolean }[] = [
  { key: "overview", label: ["نبذة", "Overview"], list: false },
  { key: "skills", label: ["المهارات المكتسبة", "Skills gained"], list: true },
  { key: "outcomes", label: ["ما سيستطيع فعله", "Outcomes"], list: true },
  { key: "audience", label: ["لمن يناسب", "Who it is for"], list: true },
  { key: "requirements", label: ["المتطلبات قبل الانضمام", "Requirements"], list: true },
  { key: "tools", label: ["النماذج والأدوات", "Models and tools"], list: true },
  { key: "activities", label: ["التطبيقات والمشاريع", "Activities and projects"], list: true },
  { key: "certificates", label: ["الشهادات", "Certificates"], list: true },
  { key: "completion_requirements", label: ["شروط الحصول على الشهادة", "What the certificate requires"], list: true },
  { key: "consultations", label: ["الاستشارات", "Consultations"], list: false },
  { key: "trainers", label: ["المدربون", "Trainers"], list: true },
];

const linesOf = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);

/** Modules as text: a title on its own line, then its topics, each starting with "- ". */
const modulesText = (modules: ProgramKnowledge["modules"]) =>
  (modules ?? []).map((module) => [module.title, ...(module.topics ?? []).map((topic) => `- ${topic}`)].join("\n")).join("\n\n");

function modulesOf(text: string): NonNullable<ProgramKnowledge["modules"]> {
  const modules: { title: string; topics: string[] }[] = [];
  for (const line of linesOf(text)) {
    const topic = /^[-•]\s*(.+)$/.exec(line)?.[1];
    if (topic && modules.length) modules[modules.length - 1].topics.push(topic);
    else modules.push({ title: topic ?? line, topics: [] });
  }
  return modules;
}

const textOf = (knowledge: ProgramKnowledge): Record<string, string> => ({
  ...Object.fromEntries(PARTS.map(({ key }) => [key, [knowledge[key] ?? ""].flat().join("\n")])),
  modules: modulesText(knowledge.modules),
});

function ProgramCard({ item }: { item: ProgramKnowledgeItem }) {
  const t = useT();
  const queryClient = useQueryClient();
  const writable = can("subscriptionsWrite.write");
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => textOf(item.knowledge));
  const id = item.product_id;
  const refresh = () => queryClient.invalidateQueries({ queryKey: advisorKeys.knowledge() });

  const save = useMutation({
    mutationFn: () =>
      correctAdvisorKnowledge(id, {
        knowledge: {
          ...item.knowledge,
          ...Object.fromEntries(PARTS.map(({ key, list }) => [key, list ? linesOf(text[key]) : text[key].trim()])),
          modules: modulesOf(text.modules),
        },
      }),
    onSuccess: () => {
      toast.success(t("تم الحفظ — يجيب المستشار بالتصحيح الآن", "Saved — the advisor answers with the correction now"));
      return refresh();
    },
  });
  const read = useMutation({
    mutationFn: () => readAdvisorBrochure(id),
    onSuccess: () => {
      toast.success(t("بدأت قراءة الكتيّب، وتظهر النتيجة خلال دقيقة تقريباً", "Reading the brochure; the result shows in about a minute"));
      window.setTimeout(() => void refresh(), 75_000);
    },
  });

  const parts = PARTS.map(({ key, label }) => ({ key, label: t(...label) })).concat({ key: "modules" as Part, label: t("المحاور", "Modules") });
  const corrected = parts.filter(({ key }) => item.corrected.includes(key)).map(({ label }) => label);
  const count = item.knowledge.modules?.length ?? 0;
  return (
    <Card
      title={item.title}
      actions={<Button kind="soft" sm aria-expanded={open} label={open ? t("إغلاق", "Close") : t("عرض وتعديل", "View and edit")} onClick={() => setOpen(!open)} />}
    >
      <p className="ma-help">
        {item.based_on
          ? t(`مسجلة: تعتمد على كتيّب «${item.based_on}» بدون ما يخص الحضور المباشر.`, `Recorded: told from the brochure of “${item.based_on}”, without its live-only parts.`)
          : item.extracted_at
            ? t(`آخر قراءة للكتيّب: ${formatDate(item.extracted_at)}`, `Brochure last read: ${formatDate(item.extracted_at)}`)
            : t("لم يُقرأ الكتيّب بعد.", "The brochure has not been read yet.")}
        {count ? ` · ${t(`المحاور: ${count}`, `Modules: ${count}`)}` : ""}
        {corrected.length ? ` · ${t("مصحّح يدوياً:", "Corrected by staff:")} ${corrected.join("، ")}` : ""}
        {item.brochure_url ? (
          <>
            {" · "}
            <a className="ma-link" href={item.brochure_url} target="_blank" rel="noreferrer">{t("فتح الكتيّب", "Open the brochure")}</a>
          </>
        ) : null}
      </p>
      {item.status === "needs_review" || item.status === "failed" ? (
        <Alert kind="warning" title={t("لم تكتمل آخر قراءة للكتيّب", "The last reading did not finish")}>
          {t("يجيب المستشار من آخر نسخة صحيحة. راجع الأقسام أو أعد القراءة.", "The advisor answers from the last good version. Check the parts or read it again.")}
          {item.problem ? <div className="ma-help" dir="ltr">{item.problem}</div> : null}
        </Alert>
      ) : null}
      {open ? (
        <form
          className="ma-form"
          style={{ marginTop: "var(--space-3)" }}
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <fieldset disabled={!writable} className="ma-form" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <Field id={`k-modules-${id}`} type="textarea" rows={14} dir="rtl" label={t("المحاور", "Modules")} value={text.modules}
              hint={t("عنوان المحور في سطر، ثم موضوعاته في الأسطر التالية وكل سطر يبدأ بـ «- ».", "A module's title on one line, then its topics, each on a line starting with “- ”.")}
              onChange={(value) => setText((prev) => ({ ...prev, modules: value }))} />
            {PARTS.map(({ key, label, list }) => (
              <Field key={key} id={`k-${key}-${id}`} type="textarea" rows={list ? 5 : 3} dir="rtl" label={t(...label)} value={text[key]}
                hint={list ? t("عنصر في كل سطر.", "One item on each line.") : undefined}
                onChange={(value) => setText((prev) => ({ ...prev, [key]: value }))} />
            ))}
          </fieldset>
          <ErrorAlert error={save.error ?? read.error} title={t("تعذّر التنفيذ", "That didn't work")} />
          {writable ? (
            <FormActions>
              <Button kind="primary" type="submit" disabled={save.isPending} label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ التصحيح", "Save the correction")} />
              {item.brochure_url && !item.based_on ? (
                <Button kind="ghost" disabled={read.isPending} label={t("إعادة قراءة الكتيّب", "Read the brochure again")} onClick={() => read.mutate()} />
              ) : null}
            </FormActions>
          ) : null}
        </form>
      ) : null}
    </Card>
  );
}

/** What the advisor read in the diplomas' brochures (`/admin/advisor/knowledge`), and the staff's corrections. */
export default function AdvisorKnowledgePage() {
  const t = useT();
  const knowledge = useQuery(advisorQueries.knowledge());
  const items = knowledge.data?.items ?? [];
  return (
    <>
      <PageHead
        title={t("معرفة الدبلومات", "Diploma knowledge")}
        sub={t(
          "ما قرأه المستشار الذكي من كتيّبات الدبلومات: المحاور والمهارات والشهادات. يُقرأ الكتيّب تلقائياً عند تغييره، وتصحيحك يبقى. السعر والمواعيد تأتي دائماً من بيانات الدبلومة نفسها.",
          "What the AI advisor read in the diplomas' brochures: modules, skills and certificates. A changed brochure is read automatically and your corrections stay. Prices and dates always come from the diploma's own data.",
        )}
      />
      <PageState error={knowledge.error}>
        {knowledge.isLoading ? <Loading /> : null}
        {knowledge.data && !items.length ? <Empty text={t("لا توجد دبلومة منشورة لها كتيّب.", "No published diploma has a brochure.")} /> : null}
        <div style={{ display: "grid", gap: "var(--space-4)" }}>
          {items.map((item) => <ProgramCard key={`${item.product_id}-${knowledge.dataUpdatedAt}`} item={item} />)}
        </div>
      </PageState>
    </>
  );
}
