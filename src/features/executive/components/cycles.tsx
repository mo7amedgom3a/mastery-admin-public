import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Alert, Badge, Button, Card, ErrorAlert, Loading, type BadgeDef } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import {
  executiveKeys,
  missionQueries,
  runCycle,
  type CycleKind,
  type OrgChart,
  type OrgCycle,
  type OrgReport,
} from "@/lib/api/agents/executive";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { ReportView } from "./missions";

const CYCLE: Record<CycleKind, { title: [string, string]; what: [string, string] }> = {
  daily: {
    title: ["الموجز اليومي", "Daily brief"],
    what: ["لقطة المؤشرات والتنبيهات، ثم ما يحتاج انتباهك اليوم.", "KPI snapshot and alerts, then what needs your attention today."],
  },
  weekly: {
    title: ["التقرير الأسبوعي", "Weekly report"],
    what: ["مراجعة كل إدارة لأسبوعها، ثم تقرير التقدّم نحو الأهداف.", "Each department reviews its week, then a progress report against the objectives."],
  },
  monthly: {
    title: ["المراجعة الشهرية", "Monthly review"],
    what: ["النتائج مقابل الأهداف، ومراجعة ذاتية، وخطة مقترحة عند الحاجة.", "Results against targets, a self-review, and a proposed plan when needed."],
  },
};

function scheduleBadge(cycle: OrgCycle): BadgeDef {
  if (!cycle.schedule) return { label: { ar: "غير مجدولة", en: "Not scheduled" }, tone: "neutral" };
  if (cycle.schedule.paused) return { label: { ar: "موقوفة مؤقتًا", en: "Paused" }, tone: "warning" };
  return { label: { ar: "مجدولة", en: "Scheduled" }, tone: "success" };
}

/** The operating cycles: when each runs, its latest report, and "run now". */
export function CyclesCard({ chart }: { chart: OrgChart }) {
  const t = useT();
  const queryClient = useQueryClient();
  const cycles = useQuery(missionQueries.cycles());
  const [confirm, setConfirm] = useState<CycleKind | null>(null);
  const [open, setOpen] = useState<OrgReport | null>(null);
  const run = useMutation({
    mutationFn: (kind: CycleKind) => runCycle(kind),
    onSuccess: () => {
      setConfirm(null);
      toast.success(t("بدأت الدورة. يظهر تقريرها في «التقارير» خلال دقائق.", "The cycle started. Its report appears under Reports in a few minutes."));
      void queryClient.invalidateQueries({ queryKey: executiveKeys.all });
    },
    onError: () => toast.error(t("تعذر تشغيل الدورة.", "Could not start the cycle.")),
  });
  return (
    <Card title={t("دورات التشغيل", "Operating cycles")} className="ma-exec__cycles">
      {cycles.isLoading ? <Loading /> : null}
      {cycles.error ? <ErrorAlert error={cycles.error} /> : null}
      {cycles.data?.some((cycle) => cycle.worker_online === false) ? (
        <Alert kind="danger" title={t("لا يعمل عامل المنظمة", "The organization worker is not running")}>
          {t(
            "لن تعمل الدورات ولا المهام ولا الفرز التلقائي حتى يبدأ عامل «organization». أضفه إلى WORKER_MODULES ثم أعد النشر.",
            "Cycles, missions and automatic triage won't run until the `organization` worker starts. Add it to WORKER_MODULES and redeploy.",
          )}
        </Alert>
      ) : null}
      <ul className="ma-exec__cycle-list">
        {(cycles.data ?? []).map((cycle) => {
          const meta = CYCLE[cycle.kind];
          const next = cycle.schedule?.next_runs?.[0];
          return (
            <li key={cycle.kind} className="ma-exec__cycle">
              <div className="ma-exec__plan-head">
                <strong>{t(meta.title[0], meta.title[1])}</strong>
                <Badge def={scheduleBadge(cycle)} />
              </div>
              <p className="ma-exec__muted">{t(meta.what[0], meta.what[1])}</p>
              <p className="ma-exec__muted">
                {cycle.schedule?.calendar ? `${cycle.schedule.calendar}${cycle.schedule.time_zone ? ` (${cycle.schedule.time_zone})` : ""}` : null}
                {next && !cycle.schedule?.paused ? ` · ${t("التالي", "Next")}: ${formatDateTime(next)}` : null}
              </p>
              <div className="ma-exec__cycle-actions">
                {cycle.last_report ? (
                  <Button kind="ghost" sm icon="file" label={t("آخر تقرير", "Latest report")} onClick={() => setOpen(cycle.last_report!)} />
                ) : (
                  <span className="ma-exec__muted">{t("لا تقرير بعد", "No report yet")}</span>
                )}
                <Button kind="soft" sm icon="play" label={t("تشغيل الآن", "Run now")} disabled={run.isPending} onClick={() => setConfirm(cycle.kind)} />
              </div>
            </li>
          );
        })}
      </ul>
      {confirm ? (
        <ConfirmModal
          open
          onOpenChange={(value) => (value ? null : setConfirm(null))}
          title={t(`تشغيل ${CYCLE[confirm].title[0]} الآن؟`, `Run the ${CYCLE[confirm].title[1].toLowerCase()} now?`)}
          message={t(
            "يعمل الوكلاء نيابةً عنك ويقرؤون البيانات فقط؛ لا يُغيَّر شيء. تعمل كل دورة مرة واحدة في فترتها، فإن كان تقريرها موجودًا لن يحدث شيء.",
            "The agents act as you and only read; nothing changes. Each cycle runs once per period: if its report exists, nothing happens.",
          )}
          confirmLabel={t("تشغيل", "Run")}
          tone="primary"
          loading={run.isPending}
          onConfirm={() => run.mutate(confirm)}
        />
      ) : null}
      {open ? (
        <Modal open onOpenChange={(value) => (value ? null : setOpen(null))} size="lg" title={open.title}>
          <ReportView report={open} chart={chart} />
        </Modal>
      ) : null}
    </Card>
  );
}
