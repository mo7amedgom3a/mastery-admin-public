import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Badge, Button, Card, Empty, ErrorAlert, FormActions, Loading, type BadgeDef } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import {
  addMemory,
  archiveMemory,
  executiveKeys,
  performanceQueries,
  type OrgChart,
  type OrgMemoryItem,
} from "@/lib/api/agents/executive";
import { ApiError } from "@/lib/api/client";
import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { usePartyName } from "../party";

/**
 * O4: the organization's memory. It is written from your decisions (strategies, plans), the reasons
 * you gave when rejecting proposals, the CEO's monthly self-review, and the instructions you add here.
 * The CEO reads all of it in every turn; a department's manager reads the company's rules and its own.
 */

const KIND: Record<OrgMemoryItem["kind"], BadgeDef> = {
  instruction: { label: { ar: "تعليمات", en: "Instruction" }, tone: "info" },
  policy: { label: { ar: "سياسة", en: "Policy" }, tone: "info" },
  decision: { label: { ar: "قرار", en: "Decision" }, tone: "success" },
  vision: { label: { ar: "الرؤية", en: "Vision" }, tone: "neutral" },
  lesson: { label: { ar: "درس", en: "Lesson" }, tone: "warning" },
};

function source(item: OrgMemoryItem, t: ReturnType<typeof useT>): string {
  const ref = item.source_ref ?? "";
  if (ref.startsWith("strategy:")) return t("من قرار على استراتيجية", "From a strategy decision");
  if (ref.startsWith("plan:")) return t("من قرار على خطة", "From a plan decision");
  if (ref.startsWith("action:")) return t("من مقترح رُفض", "From a rejected proposal");
  if (ref.startsWith("report:")) return t("من المراجعة الذاتية للرئيس التنفيذي", "From the CEO's self-review");
  return t("أضافه شخص", "Added by a person");
}

function AddMemory({ chart, onClose }: { chart: OrgChart; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [scope, setScope] = useState("company");
  const [kind, setKind] = useState<"instruction" | "policy">("instruction");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const save = useMutation({
    mutationFn: () => addMemory({ scope, kind, content: content.trim(), ...(title.trim() ? { title: title.trim() } : {}) }),
    onSuccess: () => {
      toast.success(t("حُفظت. يقرؤها الوكلاء من الدورة التالية.", "Saved. The agents read it from their next turn."));
      void queryClient.invalidateQueries({ queryKey: [...executiveKeys.all, "memory"] });
      onClose();
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? String(error.message) : t("تعذر الحفظ.", "Could not save.")),
  });
  return (
    <Modal open onOpenChange={(value) => (value ? null : onClose())} title={t("إضافة تعليمات للمنظمة", "Add an instruction for the organization")}>
      <form
        className="ma-exec__memory-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (content.trim().length >= 3) save.mutate();
        }}
      >
        <SelectField<string>
          label={t("لمن", "For")}
          showLabel
          fullWidth
          size="md"
          value={scope}
          onChange={setScope}
          options={[
            { value: "company", label: t("الشركة كلها (الرئيس التنفيذي والمديرون)", "The whole company (CEO and managers)") },
            ...chart.departments.map((department) => ({ value: department.key, label: department.title })),
          ]}
        />
        <SelectField<"instruction" | "policy">
          label={t("النوع", "Type")}
          showLabel
          fullWidth
          size="md"
          value={kind}
          onChange={setKind}
          options={[
            { value: "instruction", label: t("تعليمات", "Instruction") },
            { value: "policy", label: t("سياسة ثابتة", "Standing policy") },
          ]}
        />
        <label className="ma-exec__memory-label">
          {t("عنوان قصير (اختياري)", "Short title (optional)")}
          <input className="ma-input" dir="auto" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="ma-exec__memory-label">
          {t("النص", "Text")}
          <textarea
            className="ma-input"
            rows={4}
            dir="auto"
            required
            minLength={3}
            maxLength={4000}
            value={content}
            placeholder={t("مثال: لا تقترحوا خصمًا أكبر من 20% دون سبب واضح.", "e.g. Do not propose a discount above 20% without a clear reason.")}
            onChange={(event) => setContent(event.target.value)}
          />
        </label>
        <FormActions>
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
          <Button kind="primary" type="submit" label={t("حفظ", "Save")} disabled={save.isPending || content.trim().length < 3} />
        </FormActions>
      </form>
    </Modal>
  );
}

/** What the CEO and the managers remember, with the instructions you add and archive. */
export function MemoryCard({ chart }: { chart: OrgChart }) {
  const t = useT();
  const name = usePartyName(chart);
  const queryClient = useQueryClient();
  const [scope, setScope] = useState("");
  const [kind, setKind] = useState("");
  const [adding, setAdding] = useState(false);
  const [archiving, setArchiving] = useState<OrgMemoryItem | null>(null);
  const memory = useQuery(performanceQueries.memory(scope, kind));
  const archive = useMutation({
    mutationFn: (id: string) => archiveMemory(id),
    onSuccess: () => {
      setArchiving(null);
      toast.success(t("أُرشفت. لن يقرأها الوكلاء بعد الآن.", "Archived. The agents no longer read it."));
      void queryClient.invalidateQueries({ queryKey: [...executiveKeys.all, "memory"] });
    },
    onError: () => toast.error(t("تعذرت الأرشفة.", "Could not archive.")),
  });
  const items = memory.data ?? [];

  return (
    <Card
      title={t("ذاكرة المنظمة", "Organization memory")}
      className="ma-exec__memory"
      actions={<Button kind="soft" sm icon="plus" label={t("إضافة تعليمات", "Add instruction")} onClick={() => setAdding(true)} />}
    >
      <p className="ma-exec__muted">
        {t(
          "تُكتب من قراراتك على الاستراتيجيات والخطط، وأسباب رفض المقترحات، والمراجعة الذاتية الشهرية، وما تضيفه هنا. يقرؤها الرئيس التنفيذي في كل دورة، ويقرأ كل مدير قواعد الشركة وما يخص إدارته.",
          "Written from your decisions on strategies and plans, your reasons for rejecting proposals, the monthly self-review, and what you add here. The CEO reads it every turn; each manager reads the company rules and its own department's items.",
        )}
      </p>
      <div className="ma-exec__memory-filters">
        <SelectField<string>
          label={t("النطاق", "Scope")}
          value={scope || "all"}
          onChange={(value) => setScope(value === "all" ? "" : value)}
          options={[
            { value: "all", label: t("كل النطاقات", "All scopes") },
            { value: "company", label: t("الشركة", "Company") },
            ...chart.departments.map((department) => ({ value: department.key, label: department.title })),
          ]}
        />
        <SelectField<string>
          label={t("النوع", "Type")}
          value={kind || "all"}
          onChange={(value) => setKind(value === "all" ? "" : value)}
          options={[
            { value: "all", label: t("كل الأنواع", "All types") },
            ...Object.entries(KIND).map(([key, def]) => ({ value: key, label: t(def.label.ar, def.label.en) })),
          ]}
        />
      </div>
      {memory.isLoading ? <Loading /> : null}
      {memory.error ? <ErrorAlert error={memory.error} /> : null}
      {memory.data && !items.length ? (
        <Empty icon="book" text={t("لا شيء محفوظ بعد لهذا الاختيار.", "Nothing remembered yet for this filter.")} />
      ) : null}
      <ul className="ma-exec__memory-list">
        {items.map((item) => (
          <li key={item.memory_id} className="ma-exec__memory-item">
            <div className="ma-exec__plan-head">
              <span className="ma-exec__memory-meta">
                <Badge def={KIND[item.kind]} />
                <span className="ma-exec__muted">
                  {item.scope === "company" ? t("الشركة", "Company") : name(item.scope)} · {formatDate(item.created_at)}
                </span>
              </span>
              <Button kind="ghost" sm icon="x" label={t("أرشفة", "Archive")} onClick={() => setArchiving(item)} />
            </div>
            {item.title ? <strong dir="auto">{item.title}</strong> : null}
            <p dir="auto" className="ma-exec__memory-text">{item.content}</p>
            <span className="ma-exec__muted">{source(item, t)}</span>
          </li>
        ))}
      </ul>
      {adding ? <AddMemory chart={chart} onClose={() => setAdding(false)} /> : null}
      {archiving ? (
        <ConfirmModal
          open
          onOpenChange={(value) => (value ? null : setArchiving(null))}
          title={t("أرشفة هذا البند؟", "Archive this item?")}
          message={t(
            "يتوقف الرئيس التنفيذي والمديرون عن قراءته. لا يُحذف شيء ويبقى في السجل.",
            "The CEO and the managers stop reading it. Nothing is deleted; it stays on record.",
          )}
          confirmLabel={t("أرشفة", "Archive")}
          tone="primary"
          loading={archive.isPending}
          onConfirm={() => archive.mutate(archiving.memory_id)}
        />
      ) : null}
    </Card>
  );
}
