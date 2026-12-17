import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import {
  listStudyGapQuestions,
  listStudyStudents,
  studyInsightKeys,
  studyInsightQueries,
  type StudyGapCourse,
  type StudyGapQuestion,
  type StudyPeriod,
  type StudyStudentUsage,
  type StudyUsage,
} from "@/lib/api";
import { formatDate, formatDateTime, formatDayMonth, formatNumber, formatPercent } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { customerHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Alert, Button, Card, DateRange, Empty, Kpi, Loading, PageHead } from "@/components/ui/kit";
import { PagedList } from "@/components/ui/paged-list";
import { PageState } from "@/components/ui/primitives";

import { labelOf, useStatsWindow } from "../lib";

type Labels = Record<string, { ar: string; en: string }>;

const REPLIES: Labels = {
  answer: { ar: "إجابة من الدروس", en: "Answered from the lessons" },
  guide: { ar: "سؤال أو تقييم للطالب", en: "Question or feedback to the student" },
  chat: { ar: "رد عام (تقدّم، تحية، إنشاء مادة)", en: "General reply (progress, greeting, item started)" },
  not_covered: { ar: "غير موجود في الدروس", en: "Not covered by the lessons" },
  refused: { ar: "طلب مرفوض للحماية", en: "Refused for safety" },
  failed: { ar: "تعذّر الرد (لم تُحسب على الطالب)", en: "Failed (given back to the student)" },
  cancelled: { ar: "أوقفها الطالب", en: "Stopped by the student" },
  running: { ar: "قيد الإجابة", en: "Being answered" },
};
const MODES: Labels = {
  direct: { ar: "مباشر", en: "Direct" },
  socratic: { ar: "سقراطي", en: "Socratic" },
  simple: { ar: "مبسّط", en: "Simple" },
  examiner: { ar: "ممتحن", en: "Examiner" },
  custom: { ar: "مخصّص", en: "Custom" },
};
const ITEMS: Labels = {
  mind_map: { ar: "خريطة ذهنية", en: "Mind map" },
  flowchart: { ar: "مخطط خطوات", en: "Flowchart" },
  quiz: { ar: "اختبار قصير", en: "Quiz" },
  exam: { ar: "اختبار تجريبي", en: "Practice exam" },
  flashcards: { ar: "بطاقات مراجعة", en: "Flashcards" },
  study_guide: { ar: "دليل مذاكرة", en: "Study guide" },
  briefing: { ar: "ملخص من صفحة", en: "Briefing" },
  timeline: { ar: "خط زمني", en: "Timeline" },
};

/** Model costs are often below a cent, which the shared money helper would show as $0.00. */
const usd = (value: number) =>
  new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: value > 0 && value < 1 ? 4 : 2 }).format(value);

/** A cost inside a sentence: the $ stays before the number in Arabic. */
const usdInText = (value: number) => `\u2066${usd(value)}\u2069`;

const total = (rows: { messages: number }[]) => rows.reduce((sum, row) => sum + row.messages, 0);

function DayChart({ usage, field, label, color }: { usage: StudyUsage; field: "messages" | "cost_usd"; label: string; color: string }) {
  const t = useT();
  const config: ChartConfig = { [field]: { label, color } };
  const money = field === "cost_usd";
  if (!usage.days.some((day) => day[field] > 0)) return <Empty text={t("لا استخدام في هذه الفترة.", "No use in this period.")} />;
  return (
    <ChartContainer config={config} className="h-[240px] w-full" dir="ltr">
      <BarChart data={usage.days} margin={{ top: 8, right: 12, bottom: 4, left: 4 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={formatDayMonth} />
        <YAxis
          width={money ? 60 : 36}
          allowDecimals={money}
          tickLine={false}
          axisLine={false}
          tickFormatter={(value: number) => (money ? usd(value) : formatNumber(value))}
        />
        <ChartTooltip
          cursor={{ fill: "var(--fill-soft)" }}
          content={
            <ChartTooltipContent
              labelFormatter={(value) => formatDate(String(value))}
              valueFormatter={money ? (value) => usd(Number(value)) : undefined}
            />
          }
        />
        <Bar dataKey={field} fill={`var(--color-${field})`} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}

function Summary({ usage }: { usage: StudyUsage }) {
  const t = useT();
  const { totals, previous, replies } = usage;
  const before = (value: string) => t(`${value} في الفترة السابقة`, `${value} in the previous period`);
  const uncovered = replies.find((row) => row.result === "not_covered")?.messages ?? 0;
  const answered = uncovered + (replies.find((row) => row.result === "answer")?.messages ?? 0);
  return (
    <div className="ma-kpis">
      <Kpi label={t("طلاب استخدموه", "Students")} value={formatNumber(totals.students)} meta={before(formatNumber(previous.students))} icon="users" />
      <Kpi label={t("الرسائل", "Messages")} value={formatNumber(totals.messages)} meta={before(formatNumber(previous.messages))} icon="message" />
      <Kpi label={t("المواد المنشأة", "Items made")} value={formatNumber(totals.items)} meta={before(formatNumber(previous.items))} icon="file" />
      <Kpi label={t("تكلفة النماذج", "Model cost")} value={usd(totals.cost_usd)} meta={before(usdInText(previous.cost_usd))} icon="card" />
      <Kpi
        label={t("تكلفة الطالب", "Cost per student")}
        value={totals.students ? usd(totals.cost_usd / totals.students) : "—"}
        meta={
          usage.message_cost_usd === null
            ? t("تكلفة الرسالة غير معروفة", "cost of a message unknown")
            : t(`الرسالة الواحدة ${usdInText(usage.message_cost_usd)}`, `${usd(usage.message_cost_usd)} a message`)
        }
        icon="receipt"
      />
      <Kpi
        label={t("أسئلة خارج الدروس", "Questions not covered")}
        value={answered ? formatPercent((uncovered / answered) * 100) : "—"}
        meta={t(`${formatNumber(uncovered)} من ${formatNumber(answered)} سؤال عن المحتوى`, `${formatNumber(uncovered)} of ${formatNumber(answered)} content questions`)}
        icon="alert"
      />
    </div>
  );
}

function Breakdown({ usage }: { usage: StudyUsage }) {
  const t = useT();
  const lang = useLang();
  const counted = (title: string, key: string, labels: Labels, rows: { name: string; messages: number }[]) => {
    const all = total(rows);
    const columns: Column<{ name: string; messages: number }>[] = [
      { key, header: title, exportValue: (row) => labelOf(labels, row.name)[lang], cell: (row) => <span className="ma-cell-main">{labelOf(labels, row.name)[lang]}</span> },
      { key: "messages", header: t("الرسائل", "Messages"), align: "end", exportKind: "number", exportValue: (row) => row.messages, cell: (row) => <span className="ma-num">{formatNumber(row.messages)}</span> },
      { key: "share", header: t("النسبة", "Share"), align: "end", exportValue: (row) => formatPercent((row.messages / all) * 100), cell: (row) => <span className="ma-num">{formatPercent((row.messages / all) * 100)}</span> },
    ];
    return <DataTable columns={columns} rows={rows} empty={t("لا رسائل في هذه الفترة.", "No messages in this period.")} exportConfig={false} />;
  };
  const items: Column<StudyUsage["items"][number]>[] = [
    { key: "kind", header: t("المادة", "Item"), cell: (row) => <span className="ma-cell-main">{labelOf(ITEMS, row.kind)[lang]}</span> },
    { key: "made", header: t("أُنشئت", "Made"), align: "end", cell: (row) => <span className="ma-num">{formatNumber(row.made)}</span> },
    { key: "failed", header: t("تعذّرت", "Failed"), align: "end", cell: (row) => <span className="ma-num">{formatNumber(row.failed)}</span> },
    { key: "cost", header: t("التكلفة", "Cost"), align: "end", cell: (row) => <span className="ma-num">{usd(row.cost_usd)}</span> },
  ];
  return (
    <div className="ma-cols ma-cols--3">
      <Card flush title={t("نتيجة الرسائل", "What messages got")}>
        {counted(t("الرد", "Reply"), "result", REPLIES, usage.replies.map((row) => ({ name: row.result, messages: row.messages })))}
      </Card>
      <Card flush title={t("أسلوب المحادثة", "Chat mode")}>
        {counted(t("الأسلوب", "Mode"), "mode", MODES, usage.modes.map((row) => ({ name: row.mode, messages: row.messages })))}
      </Card>
      <Card flush title={t("المواد حسب النوع", "Items by kind")}>
        <DataTable columns={items} rows={usage.items} empty={t("لم تُنشأ مواد في هذه الفترة.", "No items in this period.")} exportConfig={false} />
      </Card>
    </div>
  );
}

/** What the lessons did not answer: courses on one side, the questions of the chosen one on the other. */
function Gaps({ period }: { period: StudyPeriod }) {
  const t = useT();
  // undefined: every question. null: those outside every course of the student.
  const [course, setCourse] = useState<StudyGapCourse | undefined>();
  const courses = useQuery(studyInsightQueries.gapCourses(period));
  const nameOf = (title: string | null, id: string | null) =>
    id ? (title ?? t("دورة بلا اسم", "Untitled course")) : t("خارج دورات الطالب", "Outside the student's courses");

  const courseColumns: Column<StudyGapCourse>[] = [
    {
      key: "title",
      header: t("الدورة", "Course"),
      exportValue: (row) => nameOf(row.title, row.course_id),
      cell: (row) => (
        <button
          type="button"
          className="ma-link ma-link--plain"
          style={{ background: "none", border: 0, padding: 0, font: "inherit", textAlign: "start", cursor: "pointer" }}
          aria-pressed={course?.course_id === row.course_id}
          onClick={() => setCourse(row)}
        >
          {nameOf(row.title, row.course_id)}
        </button>
      ),
    },
    { key: "questions", header: t("الأسئلة", "Questions"), align: "end", exportKind: "number", exportValue: (row) => row.questions, cell: (row) => <span className="ma-num">{formatNumber(row.questions)}</span> },
    { key: "students", header: t("الطلاب", "Students"), align: "end", exportKind: "number", exportValue: (row) => row.students, cell: (row) => <span className="ma-num">{formatNumber(row.students)}</span> },
  ];
  const questionColumns: Column<StudyGapQuestion>[] = [
    {
      key: "question",
      header: t("السؤال", "Question"),
      exportValue: (row) => row.question,
      cell: (row) => (
        <div dir="auto" style={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>
          <span className="ma-cell-main">{row.question}</span>
          {row.topic && row.topic !== row.question ? <div className="ma-help">{t(`الموضوع: ${row.topic}`, `Topic: ${row.topic}`)}</div> : null}
        </div>
      ),
    },
    { key: "course", header: t("الدورة", "Course"), exportValue: (row) => nameOf(row.course_title, row.course_id), cell: (row) => nameOf(row.course_title, row.course_id) },
    { key: "asked_at", header: t("التاريخ", "Date"), align: "end", exportKind: "datetime", exportValue: (row) => row.asked_at, cell: (row) => <span className="ma-num">{formatDateTime(row.asked_at)}</span> },
  ];
  const filter = course === undefined ? {} : course.course_id ? { course_id: course.course_id } : { no_course: true };

  return (
    <div className="ma-cols ma-cols--side-main">
      <Card flush title={t("أسئلة بلا إجابة حسب الدورة", "Unanswered questions by course")}>
        <DataTable
          columns={courseColumns}
          rows={courses.data ?? []}
          loading={courses.isLoading}
          error={courses.error}
          empty={t("كل الأسئلة وجدت إجابة في الدروس.", "Every question was answered from the lessons.")}
          exportConfig={{ filename: "study-gaps-courses", title: t("أسئلة بلا إجابة حسب الدورة", "Unanswered questions by course") }}
        />
      </Card>
      <PagedList<StudyGapQuestion>
        key={`${period.start}-${period.end}-${course?.course_id ?? String(course === undefined)}`}
        queryKeyBase={[...studyInsightKeys.all, "gap-questions", period, filter]}
        fetchPage={({ limit, offset }) => listStudyGapQuestions({ ...period, ...filter, limit, offset })}
        columns={questionColumns}
        empty={t("لا أسئلة بلا إجابة في هذه الفترة.", "No unanswered questions in this period.")}
        toolbar={
          course ? (
            <Button sm kind="ghost" icon="x" label={nameOf(course.title, course.course_id)} aria-label={t("عرض أسئلة كل الدورات", "Show questions of all courses")} onClick={() => setCourse(undefined)} />
          ) : (
            <span className="ma-help">{t("اختر دورة لعرض أسئلتها فقط.", "Choose a course to see only its questions.")}</span>
          )
        }
        exportConfig={{ filename: "study-gaps", title: t("أسئلة بلا إجابة", "Unanswered questions") }}
      />
    </div>
  );
}

function Students({ period }: { period: StudyPeriod }) {
  const t = useT();
  const number = (key: "messages" | "items" | "active_days", header: string): Column<StudyStudentUsage> => ({
    key, header, align: "end", exportKind: "number", exportValue: (row) => row[key], cell: (row) => <span className="ma-num">{formatNumber(row[key])}</span>,
  });
  const columns: Column<StudyStudentUsage>[] = [
    {
      key: "name",
      header: t("الطالب", "Student"),
      exportValue: (row) => row.name ?? row.email,
      cell: (row) => (
        <>
          <AppLink className="ma-link ma-link--plain" to={customerHref(`b2c:${row.customer_id}`)}>{row.name || row.email || "—"}</AppLink>
          {row.name && row.email && row.name !== row.email ? <div className="ma-help"><bdi>{row.email}</bdi></div> : null}
        </>
      ),
    },
    number("messages", t("الرسائل", "Messages")),
    number("items", t("المواد", "Items")),
    number("active_days", t("أيام الاستخدام", "Days used")),
    { key: "cost_usd", header: t("التكلفة", "Cost"), align: "end", exportKind: "number", exportValue: (row) => row.cost_usd, cell: (row) => <span className="ma-num">{usd(row.cost_usd)}</span> },
    { key: "last_day", header: t("آخر استخدام", "Last used"), align: "end", exportKind: "date", exportValue: (row) => row.last_day, cell: (row) => <span className="ma-num">{formatDate(row.last_day)}</span> },
  ];
  return (
    <section aria-labelledby="study-students">
      <h2 id="study-students" style={{ marginBlock: "0 var(--space-3)" }}>{t("الطلاب الأعلى تكلفة", "Students who cost most")}</h2>
      <PagedList<StudyStudentUsage>
        key={`${period.start}-${period.end}`}
        queryKeyBase={[...studyInsightKeys.all, "students", period]}
        fetchPage={({ limit, offset }) => listStudyStudents({ ...period, limit, offset })}
        columns={columns}
        empty={t("لم يستخدمه أي طالب في هذه الفترة.", "No student used it in this period.")}
        exportConfig={{ filename: "study-students", title: t("تكلفة ماستري الذكي لكل طالب", "Study agent cost per student") }}
      />
    </section>
  );
}

/** How «ماستري الذكي» is used, what it costs, and what the lessons do not cover (`/admin/study/usage`). */
export default function StudyUsagePage() {
  const t = useT();
  const seesStudents = useCan("customers.read");
  const { from, to, setFrom, setTo } = useStatsWindow(30);
  const period = { start: from, end: to };
  const query = useQuery(studyInsightQueries.usage(period));
  const usage = query.data;

  return (
    <>
      <PageHead
        title={t("استخدام ماستري الذكي", "Study agent usage")}
        sub={t("كم طالبًا يستخدمه، وكم يكلّف، وما الأسئلة التي لا تجيب عنها الدروس.", "How many students use it, what it costs, and which questions the lessons do not answer.")}
        actions={<DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />}
      />
      <PageState error={query.error}>
        {usage ? (
          <>
            <Summary usage={usage} />
            {usage.unpriced_messages ? (
              <Alert kind="info" title={t(`تكلفة ${formatNumber(usage.unpriced_messages)} رسالة غير معروفة`, `The cost of ${formatNumber(usage.unpriced_messages)} messages is unknown`)}>
                {t("لم يسجَّل سعرها، فالتكلفة الفعلية أعلى من المعروض هنا.", "Their price was not recorded, so the real cost is higher than shown here.")}
              </Alert>
            ) : null}
            <div className="ma-cols ma-cols--2">
              <Card title={t("الرسائل يوميًا", "Messages a day")}>
                <DayChart usage={usage} field="messages" label={t("الرسائل", "Messages")} color="var(--sky)" />
              </Card>
              <Card title={t("التكلفة يوميًا", "Cost a day")}>
                <DayChart usage={usage} field="cost_usd" label={t("التكلفة", "Cost")} color="var(--green)" />
              </Card>
            </div>
            <Breakdown usage={usage} />
          </>
        ) : (
          <Loading />
        )}
        <Gaps key={`${from}-${to}`} period={period} />
        {seesStudents ? <Students period={period} /> : null}
        <p className="ma-help">
          {t(
            "الأيام بتوقيت الرياض. لا يظهر اسم الطالب مع سؤاله، وأسئلة المحادثات المحذوفة لا تظهر. الدورة المرتبطة بالسؤال تقدير آلي.",
            "Days are in Riyadh time. A question is shown without the student's name, and questions of deleted chats are left out. The course a question is linked to is an automatic estimate.",
          )}
        </p>
      </PageState>
    </>
  );
}
