import type { LmsSyncKey, LmsSyncOverview, LmsSyncRunRef, LmsSyncWorkflow } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge, Button, Card, Dl } from "@/components/ui/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { duration } from "@/features/settings/components/search-index/shared";

import { DIRECTION_BADGE, RUN_BADGE, WORKFLOW_TEXT, workflowHealth } from "./shared";

type Props = {
  data: LmsSyncOverview;
  canRun: boolean;
  starting: LmsSyncKey | null;
  onRun: (key: LmsSyncKey) => void;
  onOpen: (ref: LmsSyncRunRef) => void;
};

/** One card per sync workflow: its state, schedule and latest runs. */
export function WorkflowCards({ data, canRun, starting, onRun, onOpen }: Props) {
  return data.workflows.map((item) => (
    <WorkflowCard key={item.key} item={item} answered={data.temporal_available} canRun={canRun}
      starting={starting === item.key} onRun={onRun} onOpen={onOpen} />
  ));
}

function WorkflowCard({ item, answered, canRun, starting, onRun, onOpen }:
  Omit<Props, "data" | "starting"> & { item: LmsSyncWorkflow; answered: boolean; starting: boolean }) {
  const t = useT();
  const text = WORKFLOW_TEXT[item.key];
  const { schedule, runs } = item;
  const running = runs[0]?.status === "running";
  const lastGood = runs.find((run) => run.status === "completed");

  return (
    <Card
      title={<>{t(text.title.ar, text.title.en)} <Badge def={workflowHealth(item, answered)} /></>}
      actions={canRun ? (
        <Button sm icon="play" label={running ? t("يعمل الآن", "Running now") : t("تشغيل الآن", "Run now")}
          disabled={!item.enabled || !schedule || running || starting} onClick={() => onRun(item.key)} />
      ) : undefined}
    >
      <div data-testid={`lms-sync-${item.key}`}>
        <p style={{ marginBlockEnd: 12 }}>{t(text.what.ar, text.what.en)} <Badge def={DIRECTION_BADGE[item.direction]} /></p>
        <Dl rows={[
          [t("الموعد", "Schedule"), schedule?.every_minutes
            ? t(`كل ${formatNumber(schedule.every_minutes)} دقيقة`, `Every ${formatNumber(schedule.every_minutes)} minutes`) : "—"],
          [t("التشغيل القادم", "Next run"), schedule && !schedule.paused ? formatDateTime(schedule.next_run_at) : "—"],
          [t("آخر نجاح", "Last success"), lastGood ? formatDateTime(lastGood.closed_at) : "—"],
          [t("مدة آخر نجاح", "Time it took"), lastGood
            ? <bdi key="took" dir="ltr">{duration(lastGood.started_at, lastGood.closed_at)}</bdi> : "—"],
        ]} />
        {runs.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("البدء", "Started")}</TableHead>
                <TableHead>{t("الحالة", "Status")}</TableHead>
                <TableHead>{t("المدة", "Duration")}</TableHead>
                <TableHead>{t("التفاصيل", "Details")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.slice(0, 3).map((run) => (
                <TableRow key={run.run_id}>
                  <TableCell>{formatDateTime(run.started_at)}</TableCell>
                  <TableCell><Badge def={RUN_BADGE[run.status] ?? RUN_BADGE.unknown} /></TableCell>
                  <TableCell><bdi dir="ltr">{duration(run.started_at, run.closed_at)}</bdi></TableCell>
                  <TableCell>
                    <Button sm kind="ghost" icon="eye" label={t("الخطوات", "Steps")}
                      onClick={() => onOpen({ key: item.key, workflowId: run.workflow_id, runId: run.run_id })} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </div>
    </Card>
  );
}
