import { useQuery } from "@tanstack/react-query";

import { aiPointsQueries, type AiBillingChecks as Checks } from "@/lib/api";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { customerHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Alert, Badge, Card, ErrorAlert } from "@/components/ui/kit";

import { labelOf } from "../lib";
import { usd, usdInText } from "../study-usage";

type Check = Checks["checks"][number];

const PROBLEMS: Record<string, { ar: string; en: string }> = {
  wrong_balances: { ar: "أرصدة لا تطابق السجل", en: "Balances that do not match the ledger" },
  stuck_holds: { ar: "نقاط محجوزة منذ أكثر من يوم", en: "Points reserved for over a day" },
  packs_without_points: { ar: "حزمة مدفوعة بلا نقاط", en: "A paid pack without its points" },
  openrouter_difference: { ar: "تكلفتنا تختلف عن OpenRouter", en: "Our cost differs from OpenRouter's" },
  daily_spend: { ar: "إنفاق يومي مرتفع", en: "High spend in a day" },
  low_credit: { ar: "رصيد OpenRouter منخفض", en: "Low OpenRouter credit" },
  unusual_students: { ar: "استخدام غير معتاد", en: "Unusual use" },
};

/** The newest check found something: said at the top of the page. */
export function AiBillingProblems({ data }: { data: Checks }) {
  const t = useT();
  const lang = useLang();
  const last = data.checks[0];
  if (!last?.problems.length) return null;
  return (
    <Alert kind="warning" title={t("الفحص الأخير وجد ما يحتاج إلى مراجعة", "The last check found something to look at")}>
      {last.problems.map((name) => labelOf(PROBLEMS, name)[lang]).join(lang === "ar" ? "، " : ", ")}. {formatDateTime(last.checked_at)}
    </Alert>
  );
}

function UnusualStudents() {
  const t = useT();
  const query = useQuery(aiPointsQueries.unusual());
  if (query.error) return <ErrorAlert error={query.error} title={t("تعذّر تحميل الطلاب", "Couldn't load the students")} />;
  if (!query.data?.length) return null;
  return (
    <div style={{ padding: "var(--space-4)" }}>
      <h3 style={{ marginBlock: "0 var(--space-2)", fontSize: "1rem" }}>{t("استخدام غير معتاد اليوم", "Unusual use today")}</h3>
      <ul style={{ margin: 0, paddingInlineStart: "1.25rem" }}>
        {query.data.map((row) => (
          <li key={row.customer_id}>
            <AppLink className="ma-link" to={customerHref(`b2c:${row.customer_id}`)}>{row.name || row.email || t("حساب محذوف", "Deleted account")}</AppLink>{" "}
            {t(`${usdInText(row.cost_usd)}، عدد الطلبات ${formatNumber(row.runs)}`, `${usd(row.cost_usd)} in ${formatNumber(row.runs)} requests`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The daily check of the books and of our spend, newest first. */
export function AiBillingChecksCard({ data, seesStudents }: { data: Checks; seesStudents: boolean }) {
  const t = useT();
  const lang = useLang();
  const money = (value: number | null) => <span className="ma-num">{value === null ? "—" : usd(value)}</span>;
  const columns: Column<Check>[] = [
    { key: "check_date", header: t("اليوم", "Day"), exportKind: "date", exportValue: (row) => row.check_date, cell: (row) => <span className="ma-num">{formatDate(row.check_date)}</span> },
    {
      key: "problems",
      header: t("النتيجة", "Result"),
      exportValue: (row) => row.problems.map((name) => labelOf(PROBLEMS, name)[lang]).join(", "),
      cell: (row) =>
        row.problems.length ? (
          <span style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-1)" }}>
            {row.problems.map((name) => <Badge key={name} def={{ label: labelOf(PROBLEMS, name), tone: "warning" }} />)}
          </span>
        ) : (
          <Badge def={{ label: { ar: "سليم", en: "All well" }, tone: "success" }} />
        ),
    },
    { key: "spent_usd", header: t("إنفاق كل الوكلاء", "Spend of all agents"), align: "end", exportKind: "number", exportValue: (row) => row.spent_usd, cell: (row) => money(row.spent_usd) },
    { key: "our_usd", header: t("تكلفتنا المسجلة", "Our recorded cost"), align: "end", exportKind: "number", exportValue: (row) => row.our_usd, cell: (row) => money(row.our_usd) },
    { key: "openrouter_usd", header: t("حسب OpenRouter", "By OpenRouter"), align: "end", exportKind: "number", exportValue: (row) => row.openrouter_usd, cell: (row) => money(row.openrouter_usd) },
    { key: "credit_usd", header: t("الرصيد المتبقي", "Credit left"), align: "end", exportKind: "number", exportValue: (row) => row.credit_usd, cell: (row) => money(row.credit_usd) },
  ];
  return (
    <Card flush title={t("الفحص اليومي", "Daily check")}>
      <DataTable columns={columns} rows={data.checks} empty={t("لم يجرِ أي فحص بعد. يعمل كل ساعة.", "No check has run yet. It runs every hour.")} exportConfig={false} />
      {seesStudents ? <UnusualStudents /> : null}
      <p className="ma-help" style={{ padding: "0 var(--space-4) var(--space-4)", margin: 0 }}>
        {t(
          `يُفحص الإنفاق والرصيد كل ساعة، وسجل النقاط مرة في اليوم. ننبّه عند إنفاق ${usdInText(data.daily_spend_limit_usd)} في اليوم، أو رصيد أقل من ${usdInText(data.credit_limit_usd)}، أو طالب يكلّف ${usdInText(data.student_limit_usd)} في يوم.`,
          `Spend and credit are checked every hour, the points ledger once a day. We warn at ${usd(data.daily_spend_limit_usd)} spent in a day, less than ${usd(data.credit_limit_usd)} of credit, or a student who costs ${usd(data.student_limit_usd)} in a day.`,
        )}
        {data.own_key ? null : t(" المقارنة مع OpenRouter تحتاج إلى مفتاح يستخدمه ماستري الذكي وحده.", " The comparison with OpenRouter needs a key that only this agent uses.")}
      </p>
    </Card>
  );
}
