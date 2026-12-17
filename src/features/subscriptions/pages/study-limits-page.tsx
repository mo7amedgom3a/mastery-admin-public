import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { studyLimitKeys, studyLimitQueries, updateStudyLimit, type StudyLimit, type StudyLimitUpdate } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Button, Card, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { PageState } from "@/components/ui/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";

import { MonthlyPointsCard } from "../components/monthly-points-card";
import { PointPacksCard } from "../components/point-packs-card";

const MAX = 10_000;

/** A whole number the API accepts, or null. */
function parse(value: string): number | null {
  const text = value.trim();
  if (!/^\d{1,5}$/.test(text)) return null;
  const number = Number(text);
  return number <= MAX ? number : null;
}

function LimitRow({ row, fallback, writable }: { row: StudyLimit; fallback: StudyLimit | undefined; writable: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const saved = { messages: row.daily_messages?.toString() ?? "", items: row.daily_items?.toString() ?? "" };
  const [draft, setDraft] = useState(saved);
  const name =
    row.audience === "buyer"
      ? t("مشترو الدورات", "Course buyers")
      : row.plan_id
        ? (row.plan_title ?? t("باقة بلا اسم", "Untitled plan"))
        : t("كل المشتركين والشركات", "All subscribers and companies");
  const note =
    row.audience === "buyer"
      ? t("من اشترى دورة ولا يملك اشتراكًا", "Bought a course and has no subscription")
      : row.plan_id
        ? row.daily_messages === null
          ? t("يستخدم حد كل المشتركين", "Uses the limit for all subscribers")
          : t("حد خاص بهذه الباقة", "This plan's own limit")
        : t("لكل باقة ليس لها حد خاص", "For every plan without its own limit");

  const save = useMutation({
    mutationFn: (limits: Pick<StudyLimitUpdate, "daily_messages" | "daily_items">) =>
      updateStudyLimit({ audience: row.audience, plan_id: row.plan_id, ...limits }),
    onSuccess: (rows) => {
      queryClient.setQueryData(studyLimitKeys.all, rows);
      toast.success(t("تم الحفظ. يسري من رسالة الطالب التالية.", "Saved. It applies from the student's next message."));
    },
  });

  const values = { messages: parse(draft.messages), items: parse(draft.items) };
  const valid = values.messages !== null && values.items !== null;
  const changed = draft.messages.trim() !== saved.messages || draft.items.trim() !== saved.items;
  const input = (key: "messages" | "items", label: string, placeholder: number | null | undefined) => (
    <input
      className="ma-input"
      style={{ width: "7rem" }}
      type="text"
      inputMode="numeric"
      dir="ltr"
      aria-label={`${label}: ${name}`}
      aria-invalid={draft[key].trim() !== "" && values[key] === null ? true : undefined}
      placeholder={placeholder === null || placeholder === undefined ? undefined : String(placeholder)}
      value={draft[key]}
      disabled={!writable || save.isPending}
      onChange={(event) => setDraft((prev) => ({ ...prev, [key]: event.target.value }))}
    />
  );

  return (
    <TableRow>
      <TableCell>
        <strong>{name}</strong>
        <div className="ma-help">{note}</div>
        {changed && !valid ? (
          <div className="ma-help" role="alert" style={{ color: "var(--danger)" }}>
            {t(`أدخل رقمين صحيحين من 0 إلى ${formatNumber(MAX)}.`, `Enter two whole numbers from 0 to ${formatNumber(MAX)}.`)}
          </div>
        ) : null}
        <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
      </TableCell>
      <TableCell>{input("messages", t("الرسائل يوميًا", "Messages a day"), fallback?.daily_messages)}</TableCell>
      <TableCell>{input("items", t("المواد يوميًا", "Items a day"), fallback?.daily_items)}</TableCell>
      {writable ? (
        <TableCell>
          <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-end" }}>
            {row.plan_id && row.daily_messages !== null ? (
              <Button
                sm
                kind="ghost"
                label={t("إزالة الحد الخاص", "Remove own limit")}
                disabled={save.isPending}
                onClick={() => save.mutate({ daily_messages: null, daily_items: null })}
              />
            ) : null}
            <Button
              sm
              kind="secondary"
              label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")}
              aria-label={`${t("حفظ", "Save")}: ${name}`}
              disabled={!changed || !valid || save.isPending}
              onClick={() => save.mutate({ daily_messages: values.messages, daily_items: values.items })}
            />
          </div>
        </TableCell>
      ) : null}
    </TableRow>
  );
}

/** How much each kind of student may use «ماستري الذكي» in a day (`/admin/study/limits`). */
export default function StudyLimitsPage() {
  const t = useT();
  const writable = useCan("studyLimits.write");
  const limits = useQuery(studyLimitQueries.list());
  const rows = limits.data ?? [];
  const planDefault = rows.find((row) => row.audience === "plan" && !row.plan_id);

  return (
    <>
      <PageHead
        title={t("حدود ماستري الذكي", "Study agent limits")}
        sub={t(
          "كم رسالة ومادة يستخدمها الطالب في اليوم. يتجدد الحد عند منتصف الليل بتوقيت الرياض، ومن له أكثر من حد يأخذ الأعلى.",
          "How many messages and items a student may use in a day. Limits reset at midnight Riyadh time; a student with several limits gets the highest.",
        )}
      />
      <PageState error={limits.error}>
        {limits.isLoading ? <Loading /> : null}
        {limits.data ? (
          <Card flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("الطلاب", "Students")}</TableHead>
                  <TableHead>{t("الرسائل يوميًا", "Messages a day")}</TableHead>
                  <TableHead>{t("المواد يوميًا", "Items a day")}</TableHead>
                  {writable ? <TableHead aria-label={t("إجراءات", "Actions")} /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  // The key changes with the saved values, so the inputs start again from them.
                  <LimitRow
                    key={`${row.audience}-${row.plan_id ?? "default"}-${row.daily_messages}-${row.daily_items}`}
                    row={row}
                    fallback={row.plan_id ? planDefault : undefined}
                    writable={writable}
                  />
                ))}
              </TableBody>
            </Table>
          </Card>
        ) : null}
        <p className="ma-help">
          {t(
            "المواد هي ما ينشئه ماستري الذكي للطالب، مثل الخرائط الذهنية والاختبارات والبطاقات وأدلة المذاكرة.",
            "Items are what the agent generates for a student, such as mind maps, quizzes, flashcards and study guides.",
          )}
        </p>
        <MonthlyPointsCard writable={writable} />
        <PointPacksCard writable={writable} />
      </PageState>
    </>
  );
}
