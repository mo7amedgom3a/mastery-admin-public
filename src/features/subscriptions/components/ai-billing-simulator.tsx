import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { aiPointsQueries, type AiSimulation, type AiSimulationInput } from "@/lib/api";
import { formatNumber, formatPercent } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { Button, Card, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { labelOf } from "../lib";
import { STUDY_ITEM_LABELS, usd } from "../study-usage";

const ACTIONS = { ...STUDY_ITEM_LABELS, message: { ar: "رسالة", en: "Message" }, grading: { ar: "تصحيح إجابة مكتوبة", en: "Grading a written answer" }, path: { ar: "رسالة لمخطِّط المسار", en: "Path planner message" } };

type Rules = AiSimulation["now"];
type Draft = { cents: string; free: string; plan: string; price: string };
const EMPTY: Draft = { cents: "", free: "", plan: "", price: "" };

/** "" → left as it is; null → not a number the API accepts. */
function read(text: string, min: number, max: number, whole: boolean): number | undefined | null {
  const clean = text.trim();
  if (!clean) return undefined;
  const value = Number(clean);
  return Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value)) ? value : null;
}

/** The last 30 days again, under other rules. Changes nothing. */
export function AiBillingSimulator() {
  const t = useT();
  const lang = useLang();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [input, setInput] = useState<AiSimulationInput>({});
  const query = useQuery({ ...aiPointsQueries.simulation(input), placeholderData: keepPreviousData });
  // $1 of points sells 100 points, so cents of cost per dollar is the same number as a point's cost in hundredths of a cent.
  const cents = read(draft.cents, 1, 100, false);
  const free = read(draft.free, 0, 100_000, true);
  const plan = read(draft.plan, 0, 100_000, true);
  const price = read(draft.price, -99, 1000, false);
  const valid = cents !== null && free !== null && plan !== null && price !== null;
  const set = (key: keyof Draft) => (value: string) => setDraft((old) => ({ ...old, [key]: value }));
  const wrong = (value: number | undefined | null, text: string) => (value === null ? text : undefined);
  const { now, changed, runs } = query.data ?? {};
  const same = Object.keys(input).length === 0;
  const outOf = (part: number, all: number) => t(`${formatNumber(part)} من ${formatNumber(all)}`, `${formatNumber(part)} of ${formatNumber(all)}`);

  const rows: [string, (rules: Rules) => string][] = [
    [t("تكلفة النموذج خلف كل دولار نقاط", "Model cost behind each dollar of points"), (r) => formatPercent(r.cost_percent)],
    [t("تكلفة النماذج في 30 يومًا", "Model cost in 30 days"), (r) => usd(r.free.cost_usd + r.plan.cost_usd)],
    [t("أقصى تكلفة شهرية لطالب مجاني", "Most a free student can cost a month"), (r) => usd(r.free_most_cost_usd)],
    [t("أقصى تكلفة شهرية لمشترك", "Most a subscriber can cost a month"), (r) => usd(r.plan_most_cost_usd)],
    [t("مجانيون تنتهي نقاطهم", "Free students who run out"), (r) => outOf(r.free.over, r.free.students)],
    [t("مشتركون تنتهي نقاطهم", "Subscribers who run out"), (r) => outOf(r.plan.over, r.plan.students)],
    [t("استخدام الطالب المجاني المعتاد (نقطة)", "Usual use of a free student (points)"), (r) => formatNumber(r.free.usual_points)],
    [t("استخدام المشترك المعتاد (نقطة)", "Usual use of a subscriber (points)"), (r) => formatNumber(r.plan.usual_points)],
    [t("نقاط يلزم شراؤها فوق رصيد الشهر", "Points to buy beyond the month's"), (r) => formatNumber(r.free.beyond_points + r.plan.beyond_points)],
    ...(now?.actions ?? []).map(({ action }): [string, (rules: Rules) => string] => [
      t(`${labelOf(ACTIONS, action)[lang]}: التكلفة المعتادة (نقطة)`, `${labelOf(ACTIONS, action)[lang]}: usual cost (points)`),
      (r) => formatNumber(r.actions.find((row) => row.action === action)?.points ?? 0),
    ]),
    ...(now?.packs ?? []).map((pack): [string, (rules: Rules) => string] => [
      t(`حزمة ${formatNumber(pack.points)}: أقصى تكلفة من السعر`, `${formatNumber(pack.points)}-point pack: highest cost of its price`),
      (r) => formatPercent(r.packs.find((row) => row.pack_id === pack.pack_id)?.cost_percent ?? 0),
    ]),
  ];

  return (
    <Card title={t("محاكاة: ماذا لو غيّرنا الأرقام؟", "Simulator: what if we changed the numbers?")}>
      <p className="ma-help" style={{ marginBlock: "0 var(--space-4)" }}>
        {t("تُعاد حسبة استخدام آخر 30 يومًا بالأرقام التي تكتبها. لا يتغيّر شيء عند الطلاب. الحقل الفارغ يبقى على قيمته الحالية.", "The use of the last 30 days is worked out again with your numbers. Nothing changes for students. An empty field keeps today's value.")}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          setInput({
            ...(cents === undefined ? {} : { point_cost_usd: Number((cents / 10_000).toFixed(6)) }),
            ...(free === undefined ? {} : { free_points: free }),
            ...(plan === undefined ? {} : { plan_points: plan }),
            ...(price === undefined ? {} : { price_percent: price }),
          });
        }}
      >
        <div className="ma-form-grid">
          <Field id="sim-cents" label={t("سنتات التكلفة لكل دولار", "Cents of cost per dollar")} value={draft.cents} onChange={set("cents")} inputMode="decimal" dir="ltr" placeholder={now ? String(now.cost_percent) : undefined} error={wrong(cents, t("رقم من 1 إلى 100", "A number from 1 to 100"))} />
          <Field id="sim-free" label={t("النقاط المجانية شهريًا", "Free points a month")} value={draft.free} onChange={set("free")} inputMode="numeric" dir="ltr" placeholder={now ? String(now.free_points) : undefined} error={wrong(free, t("رقم صحيح حتى 100,000", "A whole number up to 100,000"))} />
          <Field id="sim-plan" label={t("نقاط كل الباقات شهريًا", "Points of every plan a month")} value={draft.plan} onChange={set("plan")} inputMode="numeric" dir="ltr" placeholder={now ? String(now.plan_points) : undefined} error={wrong(plan, t("رقم صحيح حتى 100,000", "A whole number up to 100,000"))} />
          <Field id="sim-price" label={t("تغيّر سعر النموذج (%)", "Change in model price (%)")} value={draft.price} onChange={set("price")} inputMode="text" dir="ltr" placeholder="0" hint={t("50 يعني أغلى بالنصف، و-20 أرخص بالخُمس", "50 is half more, -20 is a fifth less")} error={wrong(price, t("رقم من -99 إلى 1000", "A number from -99 to 1000"))} />
        </div>
        <FormActions>
          <Button type="submit" kind="primary" label={query.isFetching ? t("جارٍ الحساب…", "Working it out…") : t("احسب", "Work it out")} disabled={!valid || query.isFetching} />
          {same && draft === EMPTY ? null : (
            <Button kind="ghost" label={t("العودة للأرقام الحالية", "Back to today's numbers")} onClick={() => { setDraft(EMPTY); setInput({}); }} />
          )}
        </FormActions>
      </form>
      <ErrorAlert error={query.error} title={t("تعذّرت المحاكاة", "The simulation failed")} />
      {query.isLoading ? <Loading /> : null}
      {now && changed && !same ? (
        <div aria-live="polite" style={{ marginBlockStart: "var(--space-4)" }}>
          {runs ? null : <p className="ma-help">{t("لا استخدام في آخر 30 يومًا، فالنتائج تخص الأرقام فقط.", "No use in the last 30 days, so only the rules themselves are compared.")}</p>}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("النتيجة", "Result")}</TableHead>
                <TableHead>{t("الآن", "Now")}</TableHead>
                <TableHead>{t("بعد التغيير", "After the change")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(([label, value]) => (
                <TableRow key={label}>
                  <TableCell>{label}</TableCell>
                  <TableCell><span className="ma-num">{value(now)}</span></TableCell>
                  <TableCell>
                    {value(now) === value(changed) ? <span className="ma-num">{value(changed)}</span> : <strong className="ma-num">{value(changed)}</strong>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </Card>
  );
}
