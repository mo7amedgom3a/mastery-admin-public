import { useQuery } from "@tanstack/react-query";

import { lmsSyncQueries, type LmsSyncRunRef, type LmsSyncStep } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Alert, Badge, ErrorAlert, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { duration } from "@/features/settings/components/search-index/shared";

import { COUNT_LABEL, RUN_BADGE, STEP_LABEL, WORKFLOW_TEXT } from "./shared";

/** The steps of one run: how long each took, what it changed, and why it failed. */
export function RunModal({ run: ref, onClose }: { run: LmsSyncRunRef | null; onClose: () => void }) {
  const t = useT();
  const run = useQuery({
    ...lmsSyncQueries.run(ref),
    refetchInterval: (query) => (query.state.data?.status === "running" ? 3000 : false),
  });
  const data = run.data;
  const title = ref ? WORKFLOW_TEXT[ref.key].title : null;

  return (
    <Modal open={Boolean(ref)} onOpenChange={(open) => (!open ? onClose() : undefined)} size="lg"
      title={title ? t(title.ar, title.en) : ""}>
      {run.isLoading ? <Loading /> : null}
      <ErrorAlert error={run.error} />
      {data ? (
        <div data-testid="lms-sync-run">
          <p style={{ marginBlockEnd: 12 }}>
            <Badge def={RUN_BADGE[data.status] ?? RUN_BADGE.unknown} /> {formatDateTime(data.started_at)} ·{" "}
            <bdi dir="ltr">{duration(data.started_at, data.closed_at)}</bdi>
          </p>
          {data.error ? (
            <Alert kind="danger" title={t("فشل التشغيل، وسيحاول الموعد القادم من جديد", "The run failed; the next one tries again")}>
              <bdi dir="ltr">{data.error}</bdi>
            </Alert>
          ) : null}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("الخطوة", "Step")}</TableHead>
                <TableHead>{t("الحالة", "Status")}</TableHead>
                <TableHead>{t("المدة", "Duration")}</TableHead>
                <TableHead>{t("النتيجة", "Result")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.steps.map((step, index) => (
                <TableRow key={`${step.name}-${index}`}>
                  <TableCell>{STEP_LABEL[step.name] ? t(STEP_LABEL[step.name].ar, STEP_LABEL[step.name].en) : step.name}</TableCell>
                  <TableCell>
                    <Badge def={RUN_BADGE[step.status] ?? RUN_BADGE.unknown} />
                    {step.attempts > 1 ? <div className="ma-cell-sub">{t(`المحاولة ${step.attempts}`, `Attempt ${step.attempts}`)}</div> : null}
                  </TableCell>
                  <TableCell><bdi dir="ltr">{duration(step.started_at, step.closed_at)}</bdi></TableCell>
                  <TableCell><StepResult step={step} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </Modal>
  );
}

function StepResult({ step }: { step: LmsSyncStep }) {
  const t = useT();
  if (step.error) return <bdi dir="ltr">{step.error}</bdi>;
  if (step.result?.skipped === true) return t("متوقفة من الإعدادات", "Switched off in the settings");
  const counts = Object.entries(step.result ?? {}).filter((entry): entry is [string, number] =>
    typeof entry[1] === "number" && entry[1] !== 0 && entry[0] !== "last_user_id");
  if (!counts.length) return step.status === "completed" ? t("لا تغييرات", "No changes") : "—";
  return (
    <>
      {counts.map(([key, value]) => (
        <div key={key}>
          {COUNT_LABEL[key] ? t(COUNT_LABEL[key].ar, COUNT_LABEL[key].en) : <bdi dir="ltr">{key.replace(/[_.]/g, " ")}</bdi>}:{" "}
          <span className="ma-num">{formatNumber(value)}</span>
        </div>
      ))}
    </>
  );
}
