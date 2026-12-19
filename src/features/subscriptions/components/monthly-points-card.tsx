import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { aiPointsKeys, aiPointsQueries, updateAiAllowance, type AiAllowance } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Alert, Button, Card, ErrorAlert, Loading } from "@/components/ui/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";

const MAX = 1_000_000;

/** A whole number the API accepts, or null. */
function parse(value: string): number | null {
  const text = value.trim();
  if (!/^\d{1,7}$/.test(text)) return null;
  const number = Number(text);
  return number <= MAX ? number : null;
}

function PointsRow({ row, fallback, writable }: { row: AiAllowance; fallback: number | null | undefined; writable: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const saved = row.monthly_points?.toString() ?? "";
  const [draft, setDraft] = useState(saved);
  const value = parse(draft);
  const changed = draft.trim() !== saved;
  const name =
    row.audience === "free"
      ? t("بلا اشتراك، ولديهم دورة", "No subscription, own a course")
      : row.audience === "starter"
        ? t("طلاب بلا دورة", "Students without a course")
        : row.plan_id ? (row.plan_title ?? t("باقة بلا اسم", "Untitled plan")) : t("كل المشتركين والشركات", "All subscribers and companies");
  const period = row.plan_interval === "year" ? t("سنوية. ", "Yearly. ") : row.plan_interval === "month" ? t("شهرية. ", "Monthly. ") : "";
  const note =
    row.audience === "free"
      ? t("تتجدد أول كل شهر", "Renewed on the first of each month")
      : row.audience === "starter"
        ? t("لا اشتراك ولا دورة: تكفي لتجربة مخطِّط المسار. تتجدد أول كل شهر", "No plan and nothing bought: enough to try the path planner. Renewed on the first of each month")
        : row.plan_id
        ? row.monthly_points === null
          ? `${period}${t("تستخدم رقم كل المشتركين", "Uses the number for all subscribers")}`
          : `${period}${t("رقم خاص بهذه الباقة", "This plan's own number")}`
        : t("لكل باقة ليس لها رقم خاص، وتتجدد شهريًا من يوم الاشتراك", "For every plan without its own number; renewed monthly from the day it started");

  const save = useMutation({
    mutationFn: (points: number | null) => updateAiAllowance({ audience: row.audience, plan_id: row.plan_id, monthly_points: points }),
    onSuccess: (data) => {
      queryClient.setQueryData(aiPointsKeys.allowances(), data);
      toast.success(t("تم الحفظ. يسري على نقاط الشهر التالي لمن أخذ نقاط هذا الشهر.", "Saved. Students who already have this month's points get it next month."));
    },
  });

  return (
    <TableRow>
      <TableCell>
        <strong>{name}</strong>
        <div className="ma-help">{note}</div>
        {changed && value === null ? (
          <div className="ma-help" role="alert" style={{ color: "var(--danger)" }}>
            {t(`أدخل رقمًا صحيحًا من 0 إلى ${formatNumber(MAX)}.`, `Enter a whole number from 0 to ${formatNumber(MAX)}.`)}
          </div>
        ) : null}
        <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
      </TableCell>
      <TableCell>
        <input
          className="ma-input"
          style={{ width: "8rem" }}
          type="text"
          inputMode="numeric"
          dir="ltr"
          aria-label={`${t("النقاط شهريًا", "Points a month")}: ${name}`}
          aria-invalid={draft.trim() !== "" && value === null ? true : undefined}
          placeholder={fallback === null || fallback === undefined ? undefined : String(fallback)}
          value={draft}
          disabled={!writable || save.isPending}
          onChange={(event) => setDraft(event.target.value)}
        />
      </TableCell>
      {writable ? (
        <TableCell>
          <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-end" }}>
            {row.plan_id && row.monthly_points !== null ? (
              <Button sm kind="ghost" label={t("إزالة الرقم الخاص", "Remove own number")} disabled={save.isPending} onClick={() => save.mutate(null)} />
            ) : null}
            <Button
              sm
              kind="secondary"
              label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")}
              aria-label={`${t("حفظ", "Save")}: ${name}`}
              disabled={!changed || value === null || save.isPending}
              onClick={() => save.mutate(value)}
            />
          </div>
        </TableCell>
      ) : null}
    </TableRow>
  );
}

/** The points each kind of student gets in a month. */
export function MonthlyPointsCard({ writable }: { writable: boolean }) {
  const t = useT();
  const query = useQuery(aiPointsQueries.allowances());
  const rows = query.data?.rows ?? [];
  const planDefault = rows.find((row) => row.audience === "plan" && !row.plan_id)?.monthly_points;
  return (
    <section aria-labelledby="monthly-points">
      <h2 id="monthly-points" style={{ marginBlock: "0 var(--space-1)" }}>{t("نقاط الشهر", "Monthly points")}</h2>
      <p className="ma-help" style={{ marginBlock: "0 var(--space-3)" }}>
        {t("تكلفة كل رسالة أو مادة تُحسب بالنقاط. النقطة تغطي 0.0025 دولار من تكلفة النموذج.", "Each message or item costs points. One point covers $0.0025 of model cost.")}
      </p>
      {query.data && !query.data.charging ? (
        <Alert kind="info" title={t("لا تُخصم نقاط من الطلاب الآن", "Students are not charged now")}>
          {t("تُسجَّل التكلفة فقط. تُستخدم هذه الأرقام عند بدء الخصم.", "Only the cost is recorded. These numbers are used once charging starts.")}
        </Alert>
      ) : null}
      <ErrorAlert error={query.error} title={t("تعذّر تحميل نقاط الشهر", "Couldn't load the monthly points")} />
      {query.isLoading ? <Loading /> : null}
      {query.data ? (
        <Card flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("الطلاب", "Students")}</TableHead>
                <TableHead>{t("النقاط شهريًا", "Points a month")}</TableHead>
                {writable ? <TableHead aria-label={t("إجراءات", "Actions")} /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                // The key changes with the saved value, so the input starts again from it.
                <PointsRow key={`${row.audience}-${row.plan_id ?? "default"}-${row.monthly_points}`} row={row} fallback={row.plan_id ? planDefault : undefined} writable={writable} />
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : null}
    </section>
  );
}
