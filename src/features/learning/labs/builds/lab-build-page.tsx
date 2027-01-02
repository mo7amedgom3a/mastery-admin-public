import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

import { answerLabBuild, cancelLabBuild, labBuildKeys, labBuildQueries, LAB_BUILD_ACTIVE, type LabBuild, type LabBuildEvent } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, Dl, Empty, ErrorAlert, Field, FormActions, Loading, PageHead } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { toast } from "@/components/ui/toast";
import { AgentMarkdown } from "@/features/agents/components/agent-markdown";

import { CHANGE_STATUS } from "../ai-model";
import { BuildQuestion } from "./build-question";
import { BUILD_STATUS, PHASES, eventTone, phaseIndex, phaseLabel, toolLabel } from "./model";

/**
 * One background lab build: where it is (phase and progress), its open question with an answer form, what it
 * made (lab, engine, review requests) and its timeline, refreshed while it works.
 */
export function LabBuildPage() {
  const t = useT();
  const { buildId = "" } = useParams();
  const queryClient = useQueryClient();
  const detail = useQuery(labBuildQueries.detail(buildId));
  const [answer, setAnswer] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const canWrite = can("labs.write");

  const refresh = () => void queryClient.invalidateQueries({ queryKey: labBuildKeys.all });
  const fail = (error: unknown) => toast.error(error instanceof Error ? error.message : String(error));
  const reply = useMutation({
    mutationFn: (text: string) => answerLabBuild(buildId, text.trim()),
    onSuccess: () => {
      setAnswer("");
      toast.success(t("أُرسلت الإجابة، ويكمل الوكيل البناء الآن.", "Answer sent; the agent carries on now."));
      refresh();
    },
    onError: fail,
  });
  const cancel = useMutation({
    mutationFn: () => cancelLabBuild(buildId),
    onSuccess: () => {
      setConfirmCancel(false);
      toast.success(t("طُلب الإلغاء.", "Cancel requested."));
      refresh();
    },
    onError: fail,
  });

  if (detail.error) return <ErrorAlert error={detail.error} />;
  if (detail.isLoading || !detail.data) return <Loading />;
  const { build, events } = detail.data;
  const active = LAB_BUILD_ACTIVE.includes(build.status);
  const asking = build.status === "needs_input" || build.status === "waiting_review";

  return (
    <>
      <PageHead
        back={{ href: "/learning/labs/builds", label: t("بناء المختبرات", "Lab builds") }}
        title={<>#{build.number} · <bdi>{build.title}</bdi></>}
        status={<Badge def={BUILD_STATUS[build.status]} />}
        sub={t(
          `بدأ ${formatDateTime(build.created_at)} · ${build.rounds} جولة عمل${active ? " · يتحدّث تلقائيًا" : ""}`,
          `Started ${formatDateTime(build.created_at)} · ${build.rounds} work round(s)${active ? " · updates live" : ""}`,
        )}
        actions={canWrite && active ? <Button kind="ghost" label={t("إلغاء البناء", "Cancel build")} onClick={() => setConfirmCancel(true)} /> : null}
      />

      <Card>
        <PhaseTrack build={build} />
      </Card>

      {build.status === "needs_input" && build.question ? (
        <BuildQuestion build={build} canAnswer={canWrite} busy={reply.isPending} onAnswer={(text) => reply.mutate(text)} />
      ) : null}
      {build.status === "waiting_review" ? (
        <Alert kind="info" title={t("بانتظار اعتماد المحرّك", "Waiting for the engine to be approved")}>
          {t(
            "صنع الوكيل محرّكًا جديدًا لهذا المختبر. بعد اعتماده في طلبات المراجعة يفتح الوكيل طلب مراجعة المختبر تلقائيًا. يمكنك أيضًا إرسال ملاحظة ليعمل عليها الآن.",
            "The agent made a new engine for this lab. Once it is approved in Review requests, the agent opens the lab's review request by itself. You can also send a note for it to work on now.",
          )}
        </Alert>
      ) : null}
      {build.status === "failed" && build.error ? (
        <Alert kind="danger" title={t("توقّف البناء", "The build stopped")}><bdi>{build.error}</bdi></Alert>
      ) : null}
      {build.status === "succeeded" ? (
        <Alert kind="success" title={t("اكتمل البناء", "Build finished")}>
          {t("المختبر بانتظار مراجعة شخص ونشره من طلبات المراجعة.", "The lab waits for a person to review and publish it in Review requests.")}
        </Alert>
      ) : null}

      {canWrite && asking ? (
        <Card title={build.status === "needs_input" ? (build.question_form ? t("أو أجب بكلماتك", "Or answer in your own words") : t("إجابتك", "Your answer")) : t("ملاحظة للوكيل", "A note for the agent")}>
          <Field id="build-answer" type="textarea" rows={4} label={t("اكتب بكلماتك", "In your own words")} value={answer} onChange={setAnswer} />
          <FormActions>
            <Button kind="primary" label={t("أرسل", "Send")} disabled={!answer.trim() || reply.isPending} onClick={() => reply.mutate(answer)} />
          </FormActions>
        </Card>
      ) : null}

      <div className="ma-grid ma-grid--2" style={{ display: "grid", gap: "var(--space-4)", gridTemplateColumns: "repeat(auto-fit, minmax(20rem, 1fr))" }}>
        <Card title={t("ما صنعه", "What it made")}>
          <Dl
            rows={[
              [t("المختبر", "Lab"), build.lab_id ? <AppLink key="lab" className="ma-link" to={`/learning/labs/${build.lab_id}`}>{t("فتح المسودة", "Open the draft")}</AppLink> : "—"],
              [t("المحرّك الجديد", "New engine"), build.engine_id ? <AppLink key="engine" className="ma-link" to={`/learning/labs/engines/${build.engine_id}`}>{t("فتح المحرّك", "Open the engine")}</AppLink> : t("محرّك موجود", "An existing engine")],
              [t("آخر فحص", "Last check"), build.last_check ? (build.last_check.ok ? t("سليم", "Clean") : t(`${build.last_check.errors?.length ?? 0} خطأ`, `${build.last_check.errors?.length ?? 0} error(s)`)) : "—"],
              [t("طريقة التشغيل", "Runs on"), build.runner === "temporal" ? t("سير عمل دائم", "Durable workflow") : build.runner === "inline" ? t("خادم الواجهة", "API process") : "—"],
            ]}
          />
          {build.change_requests.length ? (
            <ul className="ma-list" style={{ margin: "var(--space-3) 0 0", paddingInlineStart: "1.2em" }}>
              {build.change_requests.map((item) => (
                <li key={item.change_request_id} style={{ marginBlockEnd: 6 }}>
                  <AppLink className="ma-link" to={`/learning/labs/changes/${item.change_request_id}`}>
                    {item.target_type === "lab" ? t("طلب مراجعة المختبر", "Lab review request") : t("طلب مراجعة المحرّك", "Engine review request")}
                  </AppLink>{" "}
                  <Badge def={CHANGE_STATUS[item.status]} />
                  {item.note ? <div className="ma-help"><bdi>{item.note}</bdi></div> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
        <Card title={t("الطلب", "The request")}>
          <p className="ma-help" style={{ whiteSpace: "pre-wrap", margin: 0 }}><bdi>{build.brief || build.title}</bdi></p>
        </Card>
      </div>

      {build.summary ? (
        // The agent writes Markdown (tables, lists, bold): shown formatted, at full width so tables fit.
        <Card title={t("تقرير الوكيل", "Agent's report")}>
          <p className="ma-help" style={{ margin: "0 0 var(--space-3)" }}>{t("ما قاله الوكيل في نهاية آخر جولة عمل.", "What the agent said at the end of its last work round.")}</p>
          <div dir="auto" style={{ maxWidth: "80ch", lineHeight: 1.8 }}>
            <AgentMarkdown text={build.summary} />
          </div>
        </Card>
      ) : null}

      <Card title={t("سجل العمل", "Timeline")}>
        {events.length ? <Timeline events={events} /> : <Empty text={t("لم يبدأ بعد.", "Not started yet.")} />}
      </Card>

      <ConfirmModal
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title={t("إلغاء البناء؟", "Cancel this build?")}
        message={t("يتوقف الوكيل عند أول فرصة. ما صنعه يبقى مسودات غير منشورة.", "The agent stops at the next chance. What it made stays as unpublished drafts.")}
        confirmLabel={t("إلغاء البناء", "Cancel build")}
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
      />
    </>
  );
}

function PhaseTrack({ build }: { build: LabBuild }) {
  const t = useT();
  const current = phaseIndex(build.phase);
  const label = phaseLabel(build.phase);
  return (
    <div className="ma-progress">
      <div className="ma-progress__row">
        <strong>{t(label.ar, label.en)}</strong>
        <span>{build.progress}%</span>
      </div>
      <div className="ma-progress__track" role="progressbar" aria-valuenow={build.progress} aria-valuemin={0} aria-valuemax={100}>
        <div className="ma-progress__bar" style={{ width: `${Math.max(2, build.progress)}%` }} />
      </div>
      <ol style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", listStyle: "none", padding: 0, margin: 0, fontSize: 12 }}>
        {PHASES.map((phase, index) => (
          <li
            key={phase.key}
            style={{ color: index < current ? "var(--success)" : index === current ? "var(--ink)" : "var(--muted, #888)", fontWeight: index === current ? 700 : 400 }}
          >
            {index < current ? "✓ " : ""}{t(phase.ar, phase.en)}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Timeline({ events }: { events: LabBuildEvent[] }) {
  const t = useT();
  // Newest first; consecutive tool steps collapse into one row with a count.
  const rows: { event: LabBuildEvent; repeat: number }[] = [];
  for (const event of [...events].reverse()) {
    const last = rows[rows.length - 1];
    if (last && event.kind === "step" && last.event.kind === "step" && last.event.message === event.message && last.event.data.ok !== false) {
      last.repeat += 1;
    } else {
      rows.push({ event, repeat: 1 });
    }
  }
  return (
    <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "var(--space-2)" }}>
      {rows.map(({ event, repeat }) => (
        <li key={event.event_id} style={{ display: "grid", gridTemplateColumns: "0.75rem minmax(0, 1fr) auto", gap: "var(--space-2)", alignItems: "baseline" }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: eventTone(event) === "inherit" ? "var(--line)" : eventTone(event), display: "inline-block" }} />
          <span style={{ color: eventTone(event), fontWeight: event.kind === "step" ? 400 : 600, overflowWrap: "anywhere" }}>
            {event.kind === "step" ? <code dir="ltr">{toolLabel(String(event.data.tool ?? event.message))}</code> : <bdi style={{ whiteSpace: "pre-wrap" }}>{event.message}</bdi>}
            {event.kind === "step" && event.data.ok === false ? <span className="ma-help"> — <bdi>{event.message.split(": ").slice(1).join(": ")}</bdi></span> : null}
            {repeat > 1 ? <span className="ma-help"> ×{repeat}</span> : null}
            {event.kind === "answer" ? <span className="ma-help"> {t("(إجابة)", "(answer)")}</span> : null}
          </span>
          <span className="ma-help" style={{ fontSize: 12 }}>{formatDateTime(event.created_at ?? null)}</span>
        </li>
      ))}
    </ol>
  );
}

export default LabBuildPage;
