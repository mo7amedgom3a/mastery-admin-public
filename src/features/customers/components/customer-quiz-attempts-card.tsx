import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { certificateQueries, type CustomerQuizAttempt } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Button, Card, Empty, ErrorAlert, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";

const score = (row: { score?: number | null; max_score?: number | null; score_percent?: number | null }) => {
  if (row.score_percent != null) return `${Math.round(row.score_percent)}%`;
  if (row.score != null && row.max_score != null) return `${row.score}/${row.max_score}`;
  return "—";
};

function PassBadge({ passed }: { passed?: boolean | null }) {
  const t = useT();
  if (passed == null) return <span className="ma-member__meta">—</span>;
  return (
    <span className={`ma-badge ma-badge--${passed ? "success" : "danger"}`}>
      {passed ? t("ناجح", "Passed") : t("لم ينجح", "Failed")}
    </span>
  );
}

/** The customer's finished LMS quiz attempts (synced by the learner sync), with every answer on demand. */
export function CustomerQuizAttemptsCard({ customerRef }: { customerRef: string }) {
  const t = useT();
  const attempts = useQuery(certificateQueries.customerAttempts(customerRef));
  const [openId, setOpenId] = useState<number | null>(null);
  const rows = attempts.data?.items ?? [];

  const columns: Column<CustomerQuizAttempt>[] = [
    {
      key: "quiz",
      header: t("الاختبار", "Quiz"),
      cell: (row) => (
        <div>
          <div>{row.quiz_title ?? t(`اختبار ${row.lms_quiz_id}`, `Quiz ${row.lms_quiz_id}`)}</div>
          {row.course_title ? <span className="ma-member__meta">{row.course_title}</span> : null}
        </div>
      ),
    },
    { key: "when", header: t("التاريخ", "When"), cell: (row) => formatDateTime(row.attempted_at) },
    { key: "score", header: t("الدرجة", "Score"), align: "end", cell: (row) => <bdi className="ma-num">{score(row)}</bdi> },
    {
      key: "correct",
      header: t("إجابات صحيحة", "Correct"),
      align: "end",
      cell: (row) =>
        row.questions ? <bdi className="ma-num">{`${row.correct_answers ?? 0}/${row.questions}`}</bdi> : "—",
    },
    { key: "result", header: t("النتيجة", "Result"), cell: (row) => <PassBadge passed={row.passed} /> },
    {
      key: "open",
      header: "",
      align: "end",
      cell: (row) => <Button sm kind="ghost" label={t("الإجابات", "Answers")} onClick={() => setOpenId(row.lms_attempt_id)} />,
    },
  ];

  return (
    <Card title={t("الاختبارات", "Quizzes")} className="ma-section-gap">
      <ErrorAlert error={attempts.error} />
      <DataTable
        rows={rows}
        columns={columns}
        loading={attempts.isLoading}
        exportConfig={false}
        empty={t("لا توجد محاولات اختبار من LMS بعد.", "No LMS quiz attempts yet.")}
      />
      {openId != null ? (
        <QuizAttemptDialog customerRef={customerRef} attemptId={openId} onClose={() => setOpenId(null)} />
      ) : null}
    </Card>
  );
}

function QuizAttemptDialog({
  customerRef,
  attemptId,
  onClose,
}: {
  customerRef: string;
  attemptId: number;
  onClose: () => void;
}) {
  const t = useT();
  const detail = useQuery(certificateQueries.customerAttempt(customerRef, attemptId));
  const data = detail.data;

  return (
    <Modal
      open
      onOpenChange={(open) => (open ? null : onClose())}
      size="lg"
      title={data?.quiz_title ?? t("تفاصيل المحاولة", "Attempt details")}
      footer={<Button kind="secondary" label={t("إغلاق", "Close")} onClick={onClose} />}
    >
      {detail.isLoading ? (
        <Loading />
      ) : detail.error || !data ? (
        <ErrorAlert error={detail.error} />
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
            <PassBadge passed={data.passed} />
            <span>
              {t("الدرجة: ", "Score: ")}
              <bdi className="ma-num">{score(data)}</bdi>
            </span>
            {data.questions ? (
              <span>
                {t("صحيحة: ", "Correct: ")}
                <bdi className="ma-num">{`${data.correct_answers ?? 0}/${data.questions}`}</bdi>
              </span>
            ) : null}
            <span className="ma-member__meta">{formatDateTime(data.attempted_at)}</span>
          </div>
          {data.answers.length === 0 ? (
            <Empty icon="info" text={t("لم تُحفظ إجابات لهذه المحاولة.", "No answers were stored for this attempt.")} />
          ) : (
            <ol style={{ display: "grid", gap: 10, margin: 0, paddingInlineStart: 20 }}>
              {data.answers.map((answer) => (
                <li key={answer.lms_question_id}>
                  <div style={{ display: "flex", gap: 8, alignItems: "baseline", justifyContent: "space-between" }}>
                    <span>{answer.question ?? t(`سؤال ${answer.lms_question_id}`, `Question ${answer.lms_question_id}`)}</span>
                    {answer.is_correct != null ? (
                      <span className={`ma-badge ma-badge--${answer.is_correct ? "success" : "danger"}`}>
                        {answer.is_correct ? "✓" : "✗"}
                        {answer.max_score != null ? (
                          <bdi className="ma-num">{` ${answer.earned ?? 0}/${answer.max_score}`}</bdi>
                        ) : null}
                      </span>
                    ) : null}
                  </div>
                  <div className="ma-member__meta">
                    {t("إجابة المتعلم: ", "Learner's answer: ")}
                    {answer.chosen ?? t("لم يُجب", "Skipped")}
                  </div>
                  {answer.correct ? (
                    <div className="ma-member__meta">
                      {t("الإجابة الصحيحة: ", "Correct answer: ")}
                      {answer.correct}
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </Modal>
  );
}
