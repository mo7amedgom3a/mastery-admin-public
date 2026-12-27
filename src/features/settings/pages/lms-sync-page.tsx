import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { lmsSyncKeys, lmsSyncQueries, runLmsSync, type LmsSyncRunRef } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Button, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";

import { EventsCard } from "@/features/settings/components/lms-sync/events-card";
import { DeliveriesCard, IssuesCard, ResourcesCard } from "@/features/settings/components/lms-sync/resources-card";
import { RunModal } from "@/features/settings/components/lms-sync/run-modal";
import { WorkflowCards } from "@/features/settings/components/lms-sync/workflows-card";

const POLL_MS = 5000;
const IDLE_POLL_MS = 60_000;

/** LMS sync: is each sync working, when it last ran, what it synced and what still waits. */
export default function LmsSyncPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const canRun = useCan("operations.manage");
  const [openRun, setOpenRun] = useState<LmsSyncRunRef | null>(null);
  const [followUntil, setFollowUntil] = useState(0);
  const overview = useQuery({
    ...lmsSyncQueries.overview(),
    // A run takes a few seconds to appear after "Run now", so keep looking for a while.
    refetchInterval: (query) =>
      query.state.data?.workflows.some((item) => item.runs[0]?.status === "running") || Date.now() < followUntil
        ? POLL_MS : IDLE_POLL_MS,
  });
  const run = useMutation({
    mutationFn: runLmsSync,
    onSuccess: async () => {
      setFollowUntil(Date.now() + 30_000);
      toast.success(t("بدأت المزامنة", "Sync started"));
      await queryClient.invalidateQueries({ queryKey: lmsSyncKeys.all });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("تعذّر بدء المزامنة", "Couldn't start the sync")),
  });
  const data = overview.data;

  // The lists change only when a run ends.
  const finished = data?.workflows.map((item) => item.runs.find((entry) => entry.closed_at)?.run_id ?? "").join();
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: lmsSyncKeys.deliveries() });
    void queryClient.invalidateQueries({ queryKey: lmsSyncKeys.events() });
  }, [finished, queryClient]);

  return (
    <>
      <PageHead
        title={t("مزامنة LMS", "LMS sync")}
        sub={t("حالة كل مزامنة بين الموقع وLMS، وآخر تشغيل لها، وما تزامن وما ينتظر.",
          "The state of each sync between the site and the LMS, its latest runs, and what is synced or waiting.")}
        actions={<Button sm icon="refresh" label={t("تحديث", "Refresh")}
          onClick={() => void queryClient.invalidateQueries({ queryKey: lmsSyncKeys.all })} />}
      />
      {overview.isLoading ? <Loading /> : null}
      <ErrorAlert error={overview.error} />
      {data ? (
        <>
          {!data.temporal_available ? (
            <Alert kind="warning" title={t("تعذّرت قراءة بعض حالات التشغيل", "Some run history couldn't be read")}>
              {t("أعداد البيانات أدناه صحيحة. أعد المحاولة بعد قليل.", "The data counts below are correct. Try again shortly.")}
            </Alert>
          ) : null}
          <WorkflowCards data={data} canRun={canRun} starting={run.isPending ? run.variables : null}
            onRun={(key) => run.mutate(key)} onOpen={setOpenRun} />
          <ResourcesCard resources={data.resources} />
          <DeliveriesCard />
          <IssuesCard issues={data.issues} />
          <EventsCard />
        </>
      ) : null}
      <RunModal run={openRun} onClose={() => setOpenRun(null)} />
    </>
  );
}
