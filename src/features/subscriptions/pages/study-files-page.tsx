import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { studyInsightQueries, type StudyFilesReport } from "@/lib/api";
import { formatDate, formatDayMonth, formatNumber, formatPercent } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Alert, Card, DateRange, Empty, Kpi, Loading, PageHead, PageTabs } from "@/components/ui/kit";
import { PageState } from "@/components/ui/primitives";

import { labelOf, useStatsWindow } from "../lib";
import { studyUsageTabs, usd, usdInText, USAGE_PATH } from "../study-usage";

type Labels = Record<string, { ar: string; en: string }>;

/** Why a file could not be read (`error_code`). */
const FAILURES: Labels = {
  scanned: { ar: "ملف مصوّر بلا نص (يحتاج قراءة ضوئية)", en: "Scanned, no text (needs OCR)" },
  too_many_pages: { ar: "صفحات أكثر من الحد", en: "More pages than allowed" },
  too_large: { ar: "أكبر من الحجم المسموح", en: "Larger than allowed" },
  unsupported: { ar: "نوع غير مدعوم", en: "Unsupported type" },
  empty: { ar: "فارغ بلا نص", en: "Empty, no text" },
  unreadable: { ar: "تعذّرت قراءته (تالف أو محمي)", en: "Unreadable (damaged or protected)" },
  not_uploaded: { ar: "لم يكتمل رفعه", en: "Upload never finished" },
  processing_failed: { ar: "خطأ أثناء التجهيز", en: "Error while processing" },
  unknown: { ar: "سبب غير معروف", en: "Unknown reason" },
};
const KINDS: Labels = {
  pdf: { ar: "PDF", en: "PDF" },
  docx: { ar: "Word", en: "Word" },
  pptx: { ar: "PowerPoint", en: "PowerPoint" },
  text: { ar: "نص", en: "Text" },
  unknown: { ar: "غير معروف", en: "Unknown" },
};

const megabytes = (bytes: number) => `${formatNumber(Math.round((bytes / (1024 * 1024)) * 10) / 10)} MB`;
const share = (part: number, all: number) => (all ? formatPercent((part / all) * 100) : "—");

function Summary({ report }: { report: StudyFilesReport }) {
  const t = useT();
  const { totals, kept } = report;
  const read = totals.ready + totals.unrelated + totals.failed;
  return (
    <div className="ma-kpis">
      <Kpi
        label={t("ملفات مرفوعة", "Files uploaded")}
        value={formatNumber(totals.uploaded)}
        meta={t(`من ${formatNumber(totals.students)} طالب`, `by ${formatNumber(totals.students)} students`)}
        icon="file"
      />
      <Kpi
        label={t("جاهزة للإجابة", "Ready for answers")}
        value={formatNumber(totals.ready)}
        meta={t(`${share(totals.ready, read)} مما قُرئ · ${formatNumber(totals.pages_read)} صفحة`, `${share(totals.ready, read)} of those read · ${formatNumber(totals.pages_read)} pages`)}
        icon="check"
      />
      <Kpi
        label={t("ليست عن دوراتهم", "Not about their courses")}
        value={formatNumber(totals.unrelated)}
        meta={t("محفوظة ولا يُجاب منها", "kept, never used in answers")}
        icon="eye"
      />
      <Kpi
        label={t("تعذّرت قراءتها", "Could not be read")}
        value={formatNumber(totals.failed)}
        meta={t(`${share(totals.failed, read)} مما قُرئ`, `${share(totals.failed, read)} of those read`)}
        icon="alert"
      />
      <Kpi
        label={t("تكلفة القراءة", "Cost of reading")}
        value={usd(totals.cost_usd)}
        meta={
          read
            ? t(`الملف الواحد ${usdInText(totals.cost_usd / read)} · لا تُحسب على الطالب`, `${usd(totals.cost_usd / read)} a file · free for students`)
            : t("لا تُحسب على الطالب", "free for students")
        }
        icon="card"
      />
      <Kpi
        label={t("محفوظة الآن", "Kept now")}
        value={formatNumber(kept.files)}
        meta={t(`${formatNumber(kept.students)} طالب · ${megabytes(kept.bytes)}`, `${formatNumber(kept.students)} students · ${megabytes(kept.bytes)}`)}
        icon="users"
      />
    </div>
  );
}

function DayChart({ report }: { report: StudyFilesReport }) {
  const t = useT();
  const config: ChartConfig = { uploaded: { label: t("مرفوعة", "Uploaded"), color: "var(--sky)" } };
  if (!report.days.some((day) => day.uploaded > 0)) return <Empty text={t("لم تُرفع ملفات في هذه الفترة.", "No files uploaded in this period.")} />;
  return (
    <ChartContainer config={config} className="h-[220px] w-full" dir="ltr">
      <BarChart data={report.days} margin={{ top: 8, right: 12, bottom: 4, left: 4 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={formatDayMonth} />
        <YAxis width={36} allowDecimals={false} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatNumber(value)} />
        <ChartTooltip cursor={{ fill: "var(--fill-soft)" }} content={<ChartTooltipContent labelFormatter={(value) => formatDate(String(value))} />} />
        <Bar dataKey="uploaded" fill="var(--color-uploaded)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}

function Tables({ report }: { report: StudyFilesReport }) {
  const t = useT();
  const lang = useLang();
  const num = (value: number) => <span className="ma-num">{formatNumber(value)}</span>;
  const courses: Column<StudyFilesReport["courses"][number]>[] = [
    { key: "title", header: t("الدورة", "Course"), exportValue: (row) => row.title ?? "", cell: (row) => <span className="ma-cell-main">{row.title ?? t("دورة بلا اسم", "Untitled course")}</span> },
    { key: "files", header: t("الملفات", "Files"), align: "end", exportKind: "number", exportValue: (row) => row.files, cell: (row) => num(row.files) },
    { key: "students", header: t("الطلاب", "Students"), align: "end", exportKind: "number", exportValue: (row) => row.students, cell: (row) => num(row.students) },
  ];
  const topics: Column<StudyFilesReport["topics"][number]>[] = [
    {
      key: "topic",
      header: t("الموضوع", "Topic"),
      exportValue: (row) => row.name ?? row.topic,
      cell: (row) => <span className="ma-cell-main">{row.topic ? (row.name ?? row.topic) : t("موضوع لم يُحدَّد", "No topic found")}</span>,
    },
    { key: "files", header: t("الملفات", "Files"), align: "end", exportKind: "number", exportValue: (row) => row.files, cell: (row) => num(row.files) },
    { key: "students", header: t("الطلاب", "Students"), align: "end", exportKind: "number", exportValue: (row) => row.students, cell: (row) => num(row.students) },
  ];
  const failures: Column<StudyFilesReport["failures"][number]>[] = [
    { key: "error_code", header: t("السبب", "Reason"), exportValue: (row) => labelOf(FAILURES, row.error_code)[lang], cell: (row) => <span className="ma-cell-main">{labelOf(FAILURES, row.error_code)[lang]}</span> },
    { key: "files", header: t("الملفات", "Files"), align: "end", exportKind: "number", exportValue: (row) => row.files, cell: (row) => num(row.files) },
  ];
  const kinds: Column<StudyFilesReport["kinds"][number]>[] = [
    { key: "kind", header: t("النوع", "Type"), cell: (row) => <span className="ma-cell-main">{labelOf(KINDS, row.kind)[lang]}</span> },
    { key: "uploaded", header: t("مرفوعة", "Uploaded"), align: "end", cell: (row) => num(row.uploaded) },
    { key: "ready", header: t("جاهزة", "Ready"), align: "end", cell: (row) => num(row.ready) },
    { key: "unrelated", header: t("ليست عن دوراتهم", "Unrelated"), align: "end", cell: (row) => num(row.unrelated) },
    { key: "failed", header: t("تعذّرت", "Failed"), align: "end", cell: (row) => num(row.failed) },
  ];
  return (
    <>
      <div className="ma-cols ma-cols--2">
        <Card flush title={t("ملفات عن الدورات", "Files about our courses")}>
          <DataTable columns={courses} rows={report.courses} empty={t("لا ملفات جاهزة في هذه الفترة.", "No ready files in this period.")} exportConfig={false} />
        </Card>
        <Card flush title={t("ما يذاكره الطلاب خارج دوراتهم (حسب التصنيف)", "What students study beyond our courses (by category)")}>
          <DataTable columns={topics} rows={report.topics} empty={t("لا ملفات خارج الدورات في هذه الفترة.", "No unrelated files in this period.")} exportConfig={false} />
        </Card>
      </div>
      <div className="ma-cols ma-cols--2">
        <Card flush title={t("أسباب التعذّر", "Why files failed")}>
          <DataTable columns={failures} rows={report.failures} empty={t("لم تتعذّر قراءة أي ملف.", "No file failed.")} exportConfig={false} />
        </Card>
        <Card flush title={t("حسب النوع", "By type")}>
          <DataTable columns={kinds} rows={report.kinds} empty={t("لم تُرفع ملفات في هذه الفترة.", "No files uploaded in this period.")} exportConfig={false} />
        </Card>
      </div>
    </>
  );
}

/** Students' own files in «ماستري الذكي» (`/admin/study/files`): counts only, never a file, its name or a student. */
export default function StudyFilesPage() {
  const t = useT();
  const { from, to, setFrom, setTo } = useStatsWindow(30);
  const report = useQuery(studyInsightQueries.files({ start: from, end: to }));
  const data = report.data;
  return (
    <>
      <PageHead
        title={t("استخدام ماستري الذكي", "Study agent usage")}
        sub={t(
          "الملفات التي يرفعها الطلاب وما حدث لها. أرقام فقط: لا تظهر أسماء الملفات ولا محتواها ولا أصحابها.",
          "Files students upload and what became of them. Counts only: no file names, contents or students are shown.",
        )}
        actions={<DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />}
      />
      <PageTabs base={USAGE_PATH} list={studyUsageTabs(t)} active="files" />
      <PageState error={report.error}>
        {data ? (
          <>
            {data.kept.stalled > 0 ? (
              <Alert kind="warning" title={t(`${formatNumber(data.kept.stalled)} ملف عالق في التجهيز`, `${formatNumber(data.kept.stalled)} files stuck while being read`)}>
                {t(
                  "لم يصدر منها أي تقدّم منذ أكثر من خمس دقائق. يعيد العامل المحاولة تلقائيًا؛ إن بقيت، راجع سجلات العامل (study_file).",
                  "No progress for over five minutes. The worker retries on its own; if they stay, check the worker logs (study_file).",
                )}
              </Alert>
            ) : null}
            {data.totals.unpriced_calls > 0 ? (
              <Alert kind="info" title={t("بعض التكلفة غير معروفة", "Some cost is unknown")}>
                {t(
                  `${formatNumber(data.totals.unpriced_calls)} استدعاء لنموذج بلا سعر معروف، وليس محسوبًا في التكلفة.`,
                  `${formatNumber(data.totals.unpriced_calls)} model calls have no known price and are missing from the cost.`,
                )}
              </Alert>
            ) : null}
            <Summary report={data} />
            <Card title={t("الملفات المرفوعة يوميًا (بتوقيت الرياض)", "Files uploaded a day (Riyadh)")}>
              <DayChart report={data} />
            </Card>
            <Tables report={data} />
          </>
        ) : (
          <Loading />
        )}
      </PageState>
    </>
  );
}
