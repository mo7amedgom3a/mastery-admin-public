import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Alert, Button, Card, Empty, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { Badge } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { apiDate } from "@/lib/dates";
import { ApiError } from "@/lib/api/client";
import {
  addAdminMemory,
  adminMemoryKeys,
  adminMemoryQueries,
  confirmAdminMemory,
  editAdminMemory,
  forgetAdminMemory,
  forgetAllAdminMemory,
  setAdminMemoryEnabled,
  type AdminMemoryItem,
  type AdminMemoryKind,
} from "@/lib/api/agents/memory";
import { useLang, useT } from "@/lib/i18n";

const KINDS: [AdminMemoryKind, string, string, string, string][] = [
  ["instruction", "قواعد ثابتة", "Standing rules", "مثل: ابدأ كل رد بجدول مختصر", "e.g. Start every reply with a short table"],
  ["preference", "تفضيلات", "Preferences", "مثل: أجبني بالعربية فقط", "e.g. Answer in Arabic only"],
  ["working_style", "طريقة عملك", "Working style", "مثل: أريد الأرقام قبل التوصيات", "e.g. Numbers before recommendations"],
  ["focus", "تركيزك الحالي", "Current focus", "مثل: أتابع تجديدات الاشتراكات هذا الشهر", "e.g. Following subscription renewals this month"],
];

function learnedBy(value: string | null | undefined, t: (ar: string, en: string) => string): string {
  if (value === "admin_copilot") return t("تعلّمها المساعد", "Learned by the assistant");
  if (value === "ceo") return t("تعلّمها الرئيس التنفيذي", "Learned by the CEO agent");
  if (value === "person") return t("أضفتها أنت", "Added by you");
  return t("تعلّمها المساعد", "Learned by the assistant");
}

function errorText(error: unknown, t: (ar: string, en: string) => string): string {
  if (error instanceof ApiError && error.status === 422) {
    return t("اكتب جملة قصيرة واحدة، دون بيانات تواصل أو أسرار.", "Write one short sentence, without contact details or secrets.");
  }
  if (error instanceof ApiError && error.status === 409) return t("الذاكرة ممتلئة: احذف شيئًا أولًا.", "Memory is full: delete something first.");
  return t("تعذّر الحفظ. حاول مرة أخرى.", "Could not save. Try again.");
}

/**
 * What the copilot and the CEO agent remember about you: how you like to work, your standing rules and your current
 * focus (never business data). Every agent reads it before answering you; you can correct, confirm or delete any of
 * it, or pause it. Only you see your own memory.
 */
export default function AgentMemoryPage() {
  const t = useT();
  const lang = useLang();
  const queryClient = useQueryClient();
  const memory = useQuery(adminMemoryQueries.view());
  const [kind, setKind] = useState<AdminMemoryKind>("instruction");
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: adminMemoryKeys.all });
  const onError = (error: unknown) => toast.error(errorText(error, t));

  const add = useMutation({
    mutationFn: () => addAdminMemory({ kind, text: text.trim() }),
    onSuccess: () => {
      setText("");
      toast.success(t("حُفظت. سيأخذها المساعد في الاعتبار من رسالتك القادمة.", "Saved. The assistant uses it from your next message."));
      void refresh();
    },
    onError,
  });
  const edit = useMutation({
    mutationFn: (value: { id: string; text: string }) => editAdminMemory(value.id, { text: value.text.trim() }),
    onSuccess: () => {
      setEditing(null);
      void refresh();
    },
    onError,
  });
  const confirm = useMutation({ mutationFn: confirmAdminMemory, onSuccess: () => void refresh(), onError });
  const forget = useMutation({
    mutationFn: forgetAdminMemory,
    onSuccess: () => {
      toast.success(t("حُذفت، ولن يستخدمها المساعد.", "Deleted. The assistant will not use it."));
      void refresh();
    },
    onError,
  });
  const forgetAll = useMutation({
    mutationFn: forgetAllAdminMemory,
    onSuccess: (result) => {
      setConfirmAll(false);
      toast.success(t(`حُذف كل شيء (${result.removed}).`, `Everything was deleted (${result.removed}).`));
      void refresh();
    },
    onError,
  });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => setAdminMemoryEnabled({ enabled }),
    onSuccess: () => void refresh(),
    onError,
  });

  const data = memory.data;
  const items = data?.items ?? [];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim().length >= 2) add.mutate();
  };
  const kindHint = KINDS.find(([key]) => key === kind);

  return (
    <div className="ma-page">
      <PageHead
        title={t("ما يتذكّره المساعد عنك", "What the assistant remembers about you")}
        sub={t(
          "يتعلّم المساعد والرئيس التنفيذي طريقة عملك وقواعدك الثابتة وما تركّز عليه، لا بيانات العمل. صحّح أي شيء أو احذفه أو أوقف التعلّم مؤقتًا. لا يرى ذاكرتك غيرك.",
          "The assistant and the CEO agent learn how you work, your standing rules and your current focus, never business data. Correct or delete anything, or pause it. Only you see your memory.",
        )}
        actions={
          data ? (
            <>
              <Button
                kind="ghost"
                sm
                icon={data.enabled ? "eyeOff" : "eye"}
                label={data.enabled ? t("إيقاف التعلّم مؤقتًا", "Pause memory") : t("استئناف", "Resume memory")}
                disabled={toggle.isPending}
                onClick={() => toggle.mutate(!data.enabled)}
              />
              {items.length > 0 ? (
                <Button kind="ghost" sm icon="trash" label={t("حذف الكل", "Delete everything")} onClick={() => setConfirmAll(true)} />
              ) : null}
            </>
          ) : null
        }
      />

      {memory.isLoading ? <Loading /> : null}
      <ErrorAlert error={memory.error} />

      {data && !data.enabled ? (
        <Alert kind="warning" title={t("التعلّم متوقف", "Memory is paused")}>
          {t(
            "لا يقرأ المساعد ما يلي ولا يتعلّم شيئًا جديدًا عنك حتى تستأنف. ما حُفظ يبقى حتى تحذفه.",
            "The assistant does not read what is below or learn anything new about you until you resume. What is kept stays until you delete it.",
          )}
        </Alert>
      ) : null}

      {data ? (
        <div className="ma-memory">
          <Card title={t("أضف قاعدة أو تفضيلًا", "Add a rule or preference")}>
            <form className="ma-memory__add" onSubmit={submit}>
              <Field
                id="memory-kind"
                label={t("النوع", "Kind")}
                value={kind}
                onChange={(value) => setKind(value as AdminMemoryKind)}
                options={KINDS.map(([key, ar, en]) => [key, t(ar, en)])}
              />
              <Field
                id="memory-text"
                label={t("بكلماتك", "In your words")}
                value={text}
                maxLength={300}
                placeholder={kindHint ? t(kindHint[3], kindHint[4]) : undefined}
                onChange={setText}
              />
              <Button type="submit" kind="primary" icon="plus" label={t("أضف", "Add")} disabled={add.isPending || text.trim().length < 2} />
            </form>
          </Card>

          {items.length === 0 ? (
            <Empty
              icon="sparkle"
              text={t(
                "لا شيء بعد. قل للمساعد مثلًا «من الآن ابدأ ردودك بجدول» وسيظهر هنا.",
                "Nothing yet. Tell the copilot, for example, “from now on start replies with a table”, and it shows up here.",
              )}
            />
          ) : (
            KINDS.map(([key, ar, en]) => {
              const group = items.filter((item) => item.kind === key);
              if (group.length === 0) return null;
              return (
                <Card key={key} title={`${t(ar, en)} (${group.length})`}>
                  <ul className="ma-memory__list">
                    {group.map((item) => (
                      <MemoryRow
                        key={item.memory_id}
                        item={item}
                        lang={lang}
                        editing={editing?.id === item.memory_id ? editing.text : null}
                        busy={edit.isPending || confirm.isPending || forget.isPending}
                        onEdit={(value) => setEditing(value === null ? null : { id: item.memory_id, text: value })}
                        onSave={() => editing && edit.mutate(editing)}
                        onConfirm={() => confirm.mutate(item.memory_id)}
                        onForget={() => forget.mutate(item.memory_id)}
                      />
                    ))}
                  </ul>
                </Card>
              );
            })
          )}
        </div>
      ) : null}

      <ConfirmModal
        open={confirmAll}
        onOpenChange={setConfirmAll}
        tone="danger"
        title={t("حذف كل ما يتذكّره المساعد عنك؟", "Delete everything the assistant remembers about you?")}
        message={t(
          "تُحذف كل القواعد والتفضيلات وملخّصات محادثاتك السابقة، ويبدأ المساعد من جديد. لا يمكن التراجع.",
          "Every rule, preference and the summaries of your earlier chats are deleted, and the assistant starts fresh. This can't be undone.",
        )}
        confirmLabel={t("احذف الكل", "Delete everything")}
        loading={forgetAll.isPending}
        onConfirm={() => forgetAll.mutate()}
      />
    </div>
  );
}

function MemoryRow({
  item,
  lang,
  editing,
  busy,
  onEdit,
  onSave,
  onConfirm,
  onForget,
}: {
  item: AdminMemoryItem;
  lang: "ar" | "en";
  editing: string | null;
  busy: boolean;
  onEdit: (value: string | null) => void;
  onSave: () => void;
  onConfirm: () => void;
  onForget: () => void;
}) {
  const t = useT();
  const pending = item.status === "pending_confirm";
  const date = item.updated_at ?? item.created_at;
  return (
    <li className={pending ? "ma-memory__item is-pending" : "ma-memory__item"}>
      {editing !== null ? (
        <form
          className="ma-memory__edit"
          onSubmit={(event) => {
            event.preventDefault();
            if (editing.trim().length >= 2) onSave();
          }}
        >
          <Field id={`memory-edit-${item.memory_id}`} label={t("النص", "Text")} value={editing} maxLength={300} onChange={(value) => onEdit(value)} />
          <Button type="submit" kind="primary" sm label={t("حفظ", "Save")} disabled={busy || editing.trim().length < 2} />
          <Button kind="ghost" sm label={t("إلغاء", "Cancel")} onClick={() => onEdit(null)} />
        </form>
      ) : (
        <>
          <div className="ma-memory__body">
            <p className="ma-memory__text" dir="auto">
              {item.text}
            </p>
            <p className="ma-memory__meta">
              {pending ? <Badge tone="warning">{t("تخمين بانتظار تأكيدك", "A guess: confirm it")}</Badge> : null}
              <span>{learnedBy(item.learned_by, t)}</span>
              {date ? <span>{apiDate(date).toLocaleDateString(lang === "ar" ? "ar-EG-u-nu-latn" : "en-US", { dateStyle: "medium" })}</span> : null}
            </p>
          </div>
          <div className="ma-memory__actions">
            {pending ? <Button kind="soft" sm icon="check" label={t("صحيح", "Confirm")} disabled={busy} onClick={onConfirm} /> : null}
            <Button kind="ghost" sm icon="edit" label={t("تعديل", "Edit")} disabled={busy} onClick={() => onEdit(item.text)} />
            <Button kind="ghost" sm icon="trash" label={t("حذف", "Delete")} disabled={busy} onClick={onForget} />
          </div>
        </>
      )}
    </li>
  );
}
