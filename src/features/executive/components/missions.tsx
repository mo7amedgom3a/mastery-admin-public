import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { AppLink } from "@/components/ui/app-link";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Badge, Button, Card, Empty, ErrorAlert, Loading, type BadgeDef } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { AgentMarkdown } from "@/features/agents/components/agent-markdown";
import {
  approvePlan,
  executiveKeys,
  missionQueries,
  rejectPlan,
  resumePlan,
  retryMission,
  cancelMission,
  type Mission,
  type OrgChart,
  type OrgReport,
  type Plan,
} from "@/lib/api/agents/executive";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { useT } from "@/lib/i18n";
import { usePartyName } from "../party";

/**
 * O2: the CEO's execution plan, the departments' missions and the organization's reports.
 * Approving a plan starts the departments in the background; every business change they prepare is
 * still a proposal in the approvals queue.
 */


const STATUS: Record<string, BadgeDef> = {
  queued: { label: { ar: "في الانتظار", en: "Queued" }, tone: "neutral" },
  running: { label: { ar: "قيد التنفيذ", en: "Running" }, tone: "info" },
  blocked: { label: { ar: "متوقفة", en: "Blocked" }, tone: "warning" },
  done: { label: { ar: "منجزة", en: "Done" }, tone: "success" },
  failed: { label: { ar: "تعذّر التنفيذ", en: "Failed" }, tone: "danger" },
  cancelled: { label: { ar: "ملغاة", en: "Cancelled" }, tone: "neutral" },
};

const PLAN_STATUS: Record<string, BadgeDef> = {
  proposed: { label: { ar: "بانتظار الاعتماد", en: "Awaiting approval" }, tone: "warning" },
  approved: { label: { ar: "معتمدة", en: "Approved" }, tone: "success" },
  rejected: { label: { ar: "مرفوضة", en: "Rejected" }, tone: "danger" },
  superseded: { label: { ar: "مستبدلة", en: "Superseded" }, tone: "neutral" },
};

const REPORT_KIND: Record<string, [string, string]> = {
  executive: ["تقرير الرئيس التنفيذي", "CEO report"],
  department: ["تقرير إدارة", "Department report"],
  deliverable: ["تقرير مختص", "Specialist report"],
  daily: ["الموجز اليومي", "Daily brief"],
  weekly: ["التقرير الأسبوعي", "Weekly report"],
  monthly: ["المراجعة الشهرية", "Monthly review"],
};


// ---------------------------------------------------------------- plan (inside the strategy board)

export function PlanSection({ strategyId, chart }: { strategyId: string; chart: OrgChart }) {
  const t = useT();
  const plans = useQuery(missionQueries.plans(strategyId));
  const list = plans.data ?? [];
  const current = list.find((p) => p.status === "proposed") ?? list.find((p) => p.status === "approved") ?? list[0];

  return (
    <section className="ma-exec__plan" aria-label={t("خطة التنفيذ", "Execution plan")}>
      <h3 className="ma-exec__section-title">{t("خطة التنفيذ", "Execution plan")}</h3>
      {plans.isLoading ? <Loading /> : null}
      {plans.error ? <ErrorAlert error={plans.error} /> : null}
      {plans.data && !current ? (
        <p className="ma-exec__muted">
          {t(
            "لم يقترح الرئيس التنفيذي خطة بعد. اطلبوا منه في المحادثة: «ابدأ التنفيذ واقترح خطة».",
            "No plan yet. Ask the CEO agent in the chat: “start execution and propose a plan”.",
          )}
        </p>
      ) : null}
      {current ? <PlanView key={current.plan_id} plan={current} chart={chart} /> : null}
    </section>
  );
}

function PlanView({ plan, chart }: { plan: Plan; chart: OrgChart }) {
  const t = useT();
  const queryClient = useQueryClient();
  const name = usePartyName(chart);
  const [removed, setRemoved] = useState<number[]>([]);
  // Rewritten briefs by position (sent with the approval; the CEO's draft is kept on record).
  const [briefs, setBriefs] = useState<Record<number, string>>({});
  const [editing, setEditing] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const detail = useQuery({ ...missionQueries.plan(plan.plan_id), enabled: plan.status === "approved" });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: executiveKeys.plans(plan.strategy_id) });
    void queryClient.invalidateQueries({ queryKey: executiveKeys.plan(plan.plan_id) });
    void queryClient.invalidateQueries({ queryKey: executiveKeys.messages() });
    void queryClient.invalidateQueries({ queryKey: executiveKeys.strategies() });
  };
  const approve = useMutation({
    mutationFn: () => {
      const edits = Object.fromEntries(
        Object.entries(briefs)
          .filter(([index, text]) => !removed.includes(Number(index)) && text.trim() && text.trim() !== plan.missions[Number(index)]?.brief)
          .map(([index, text]) => [index, { brief: text.trim() }]),
      );
      return approvePlan(plan.plan_id, removed, undefined, edits);
    },
    onSuccess: (next) => {
      queryClient.setQueryData(executiveKeys.plan(plan.plan_id), next);
      refresh();
      setConfirming(false);
      toast.success(t("اعتُمدت الخطة وبدأت الإدارات العمل.", "Plan approved; the departments have started."));
    },
    onError: () => toast.error(t("تعذر اعتماد الخطة.", "Could not approve the plan.")),
  });
  const reject = useMutation({
    mutationFn: () => rejectPlan(plan.plan_id, reason.trim()),
    onSuccess: () => {
      refresh();
      setRejecting(false);
      setReason("");
      toast.success(t("رُفضت الخطة.", "Plan rejected."));
    },
    onError: () => toast.error(t("تعذر رفض الخطة.", "Could not reject the plan.")),
  });
  const resume = useMutation({
    mutationFn: () => resumePlan(plan.plan_id),
    onSuccess: (next) => {
      queryClient.setQueryData(executiveKeys.plan(plan.plan_id), next);
      toast.success(t("استُؤنف التنفيذ.", "Execution resumed."));
    },
    onError: () => toast.error(t("تعذر استئناف التنفيذ.", "Could not resume.")),
  });

  const kept = plan.missions.length - removed.length;
  const missions = detail.data?.missions ?? [];
  const unfinished = missions.some((m) => m.status === "queued" || m.status === "running");
  const running = detail.data?.running ?? false;

  return (
    <div className="ma-exec__plan-body">
      <div className="ma-exec__plan-head">
        <p dir="auto">
          <strong>{t(`الإصدار ${plan.version}`, `Version ${plan.version}`)}</strong> · {plan.summary}
        </p>
        <Badge def={PLAN_STATUS[plan.status]} />
      </div>
      {plan.expected_impact ? (
        <details className="ma-exec__rationale">
          <summary>{t("الأثر المتوقع", "Expected impact")}</summary>
          <p dir="auto">{plan.expected_impact}</p>
        </details>
      ) : null}
      {plan.decision_reason ? (
        <p className="ma-exec__muted">
          {t("سبب القرار:", "Decision note:")} {plan.decision_reason}
        </p>
      ) : null}

      {plan.status === "proposed" ? (
        <>
          <ol className="ma-exec__planned">
            {plan.missions.map((mission, index) => {
              const off = removed.includes(index);
              return (
                <li key={`${mission.objective_id}-${index}`} className={cn(off && "is-removed")}>
                  <label className="ma-exec__planned-row">
                    <input
                      type="checkbox"
                      className="ma-exec__check"
                      checked={!off}
                      onChange={() => setRemoved((now) => (off ? now.filter((i) => i !== index) : [...now, index]))}
                      aria-label={t("ضمن الخطة", "Keep in the plan")}
                    />
                    <span className="ma-exec__planned-main">
                      <span className="ma-exec__node-kicker">
                        {name(mission.department)}
                        {mission.objective_title ? ` · ${mission.objective_title}` : ""}
                      </span>
                      {editing === index ? (
                        <textarea
                          className="ma-input"
                          dir="auto"
                          rows={4}
                          minLength={20}
                          maxLength={3000}
                          value={briefs[index] ?? mission.brief}
                          onChange={(event) => setBriefs((now) => ({ ...now, [index]: event.target.value }))}
                          aria-label={t("نص المهمة", "Mission brief")}
                        />
                      ) : (
                        <span dir="auto">
                          {briefs[index] ?? mission.brief}
                          {briefs[index] !== undefined && briefs[index] !== mission.brief ? (
                            <em className="ma-exec__muted"> · {t("معدّلة", "edited")}</em>
                          ) : null}
                        </span>
                      )}
                      {mission.deliverable ? (
                        <span className="ma-exec__muted" dir="auto">
                          {t("المطلوب:", "Deliverable:")} {mission.deliverable}
                        </span>
                      ) : null}
                    </span>
                  </label>
                  {!off ? (
                    <Button
                      kind="ghost"
                      sm
                      icon={editing === index ? "check" : "edit"}
                      label={editing === index ? t("تم", "Done") : t("عدّل النص", "Edit brief")}
                      onClick={() => setEditing(editing === index ? null : index)}
                      disabled={editing === index && (briefs[index] ?? mission.brief).trim().length < 20}
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
          <div className="ma-exec__decision">
            <p>
              {t(
                "أزيلوا ما لا تريدونه من المهام ثم اعتمدوا الخطة. تبدأ الإدارات فورًا، وكل تغيير على العمل يصلكم مقترحًا للموافقة.",
                "Untick the missions you don't want, then approve. Departments start at once; every business change still comes to you as a proposal.",
              )}
            </p>
            <div className="ma-exec__decision-actions">
              <Button
                kind="primary"
                sm
                icon="check"
                label={t(`اعتماد ${kept} مهام`, `Approve ${kept} missions`)}
                disabled={kept === 0}
                onClick={() => setConfirming(true)}
              />
              <Button kind="ghost" sm icon="x" label={t("رفض", "Reject")} onClick={() => setRejecting(true)} />
            </div>
          </div>
        </>
      ) : null}

      {plan.status === "approved" ? (
        <>
          {detail.isLoading ? <Loading /> : null}
          {running ? (
            <p className="ma-exec__working" role="status">
              {t("الإدارات تعمل الآن… تتحدث الحالة تلقائيًا.", "The departments are working… this updates on its own.")}
            </p>
          ) : unfinished ? (
            <div className="ma-exec__decision-actions">
              <span className="ma-exec__muted">{t("توقف التنفيذ قبل اكتماله.", "Execution stopped before it finished.")}</span>
              <Button kind="soft" sm icon="refresh" label={t("استئناف", "Resume")} disabled={resume.isPending} onClick={() => resume.mutate()} />
            </div>
          ) : null}
          <MissionTree missions={missions} chart={chart} />
        </>
      ) : null}

      <ConfirmModal
        open={confirming}
        onOpenChange={setConfirming}
        tone="primary"
        title={t("اعتماد خطة التنفيذ", "Approve the execution plan")}
        message={t(
          `ستبدأ ${kept} مهام لدى الإدارات الآن. يعمل المختصون في الخلفية، وأي تغيير على المنتجات أو الأسعار أو العملاء يصلكم مقترحًا ولا يُنفّذ إلا بموافقة.`,
          `${kept} missions start now. Specialists work in the background; any change to products, prices or customers comes to you as a proposal and runs only after approval.`,
        )}
        confirmLabel={t("اعتماد وبدء التنفيذ", "Approve and start")}
        loading={approve.isPending}
        onConfirm={() => approve.mutate()}
      />
      <Modal
        open={rejecting}
        onOpenChange={setRejecting}
        size="sm"
        title={t("رفض الخطة", "Reject the plan")}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setRejecting(false)} />
            <Button kind="danger" label={t("رفض", "Reject")} disabled={reason.trim().length < 3 || reject.isPending} onClick={() => reject.mutate()} />
          </>
        }
      >
        <label className="ma-field">
          <span className="ma-label">{t("السبب (يراه الرئيس التنفيذي عند اقتراح خطة جديدة)", "Reason (the CEO agent sees it)")}</span>
          <textarea className="ma-input" rows={3} dir="auto" value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} />
        </label>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------- missions

function MissionTree({ missions, chart }: { missions: Mission[]; chart: OrgChart }) {
  const t = useT();
  const name = usePartyName(chart);
  const [open, setOpen] = useState<string | null>(null);
  const roots = missions.filter((m) => m.depth === 1);
  if (!roots.length) return <p className="ma-exec__muted">{t("لا مهام بعد.", "No missions yet.")}</p>;
  return (
    <>
      <ol className="ma-exec__missions">
        {roots.map((root) => (
          <li key={root.mission_id}>
            <MissionRow mission={root} label={name(root.assignee)} onOpen={() => setOpen(root.mission_id)} />
            <ol className="ma-exec__missions ma-exec__missions--tasks">
              {missions
                .filter((m) => m.parent_mission_id === root.mission_id)
                .map((task) => (
                  <li key={task.mission_id}>
                    <MissionRow mission={task} label={name(task.assignee)} onOpen={() => setOpen(root.mission_id)} />
                  </li>
                ))}
            </ol>
          </li>
        ))}
      </ol>
      {open ? <MissionModal missionId={open} chart={chart} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function MissionRow({ mission, label, onOpen }: { mission: Mission; label: string; onOpen: () => void }) {
  return (
    <button type="button" className="ma-exec__mission" onClick={onOpen}>
      <span className="ma-exec__mission-main">
        <strong>{label}</strong>
        <span className="ma-exec__muted" dir="auto">
          {mission.brief.length > 140 ? `${mission.brief.slice(0, 140)}…` : mission.brief}
        </span>
      </span>
      <Badge def={STATUS[mission.status]} />
    </button>
  );
}

function MissionModal({ missionId, chart, onClose }: { missionId: string; chart: OrgChart; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const name = usePartyName(chart);
  const detail = useQuery(missionQueries.mission(missionId));
  const retry = useMutation({
    mutationFn: () => retryMission(missionId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: executiveKeys.all });
      toast.success(t("أُعيدت المهمة إلى التنفيذ.", "The mission is running again."));
    },
    onError: () => toast.error(t("تعذرت إعادة المحاولة.", "Could not retry.")),
  });
  const [cancelling, setCancelling] = useState(false);
  const cancel = useMutation({
    mutationFn: () => cancelMission(missionId),
    onSuccess: () => {
      setCancelling(false);
      void queryClient.invalidateQueries({ queryKey: executiveKeys.all });
      toast.success(t("أُوقفت المهمة.", "The mission was stopped."));
    },
    onError: () => toast.error(t("تعذر إيقاف المهمة.", "Could not stop the mission.")),
  });
  const mission = detail.data?.mission;
  const reports = detail.data?.reports ?? [];
  const byMission = new Map(reports.map((report) => [report.mission_id, report]));
  return (
    <Modal open onOpenChange={(open) => (open ? null : onClose())} size="lg" title={mission ? name(mission.assignee) : t("المهمة", "Mission")}>
      {detail.isLoading ? <Loading /> : null}
      {detail.error ? <ErrorAlert error={detail.error} /> : null}
      {mission ? (
        <div className="ma-exec__mission-detail">
          <div className="ma-exec__plan-head">
            <p dir="auto">{mission.brief}</p>
            <Badge def={STATUS[mission.status]} />
          </div>
          <p className="ma-exec__muted">
            {mission.kind === "review" ? t("مراجعة (قراءة فقط)", "Review (read-only)") : t("تنفيذ ضمن الخطة", "Execution (plan)")} ·{" "}
            {formatDateTime(mission.created_at)}
            {detail.data?.total_cost_usd != null ? (
              <> · {t("التكلفة", "Cost")} <bdi dir="ltr">${detail.data.total_cost_usd.toFixed(2)}</bdi></>
            ) : null}
          </p>
          {mission.status === "queued" || mission.status === "running" || mission.status === "blocked" ? (
            <Button kind="ghost" sm icon="x" label={t("أوقف المهمة", "Stop the mission")} disabled={cancel.isPending}
              onClick={() => setCancelling(true)} />
          ) : null}
          <ConfirmModal
            open={cancelling}
            onOpenChange={setCancelling}
            tone="danger"
            title={t("إيقاف المهمة", "Stop the mission")}
            message={t(
              "تتوقف الإدارة ومختصوها عن العمل عليها. الاقتراحات التي جهّزوها تبقى في قائمة الموافقات.",
              "The department and its specialists stop working on it. Proposals they already prepared stay in the approvals queue.",
            )}
            confirmLabel={t("أوقف", "Stop")}
            loading={cancel.isPending}
            onConfirm={() => cancel.mutate()}
          />
          {mission.blocked_reason ? <p className="ma-exec__error">{mission.blocked_reason}</p> : null}
          {mission.status === "failed" || mission.status === "blocked" ? (
            <Button kind="soft" sm icon="refresh" label={t("إعادة المحاولة", "Retry")} disabled={retry.isPending} onClick={() => retry.mutate()} />
          ) : null}
          {(mission.status === "queued" || mission.status === "running") && detail.data && !detail.data.running ? (
            <div className="ma-exec__plan-head">
              <p className="ma-exec__muted">{t("توقفت المهمة بإعادة تشغيل الخادم.", "The mission stopped when the server restarted.")}</p>
              <Button kind="soft" sm icon="refresh" label={t("استئناف", "Resume")} disabled={retry.isPending} onClick={() => retry.mutate()} />
            </div>
          ) : null}
          {byMission.get(mission.mission_id) ? <ReportView report={byMission.get(mission.mission_id)!} chart={chart} /> : null}
          {detail.data?.children.length ? (
            <>
              <h3 className="ma-exec__section-title">{t("مهام المختصين", "Specialist tasks")}</h3>
              {detail.data.children.map((child) => (
                <details key={child.mission_id} className="ma-exec__task">
                  <summary>
                    <strong>{name(child.assignee)}</strong> <Badge def={STATUS[child.status]} />
                  </summary>
                  <p className="ma-exec__muted" dir="auto">{child.brief}</p>
                  {child.blocked_reason ? <p className="ma-exec__error">{child.blocked_reason}</p> : null}
                  {byMission.get(child.mission_id) ? <ReportView report={byMission.get(child.mission_id)!} chart={chart} /> : null}
                </details>
              ))}
            </>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

// ---------------------------------------------------------------- reports

type Finding = { kind?: string; title?: string; detail?: string };
type Verification = { metric: string; window_days: number; claimed: number; engine: number | null; ok: boolean | null };

const FINDING_KINDS: [string, string, string][] = [
  ["observed", "حقائق مرصودة", "Observed"],
  ["inferred", "استنتاجات", "Inferred"],
  ["recommendation", "توصيات", "Recommendations"],
];

export function ReportView({ report, chart }: { report: OrgReport; chart: OrgChart }) {
  const t = useT();
  const name = usePartyName(chart);
  const canApprove = useCan("agents.use");
  const findings = (report.findings.items ?? []) as Finding[];
  const verification = ((report.findings.verification ?? []) as Verification[]).filter((v) => v.ok === false);
  const proposals = report.proposals as { action_id: string; summary?: string; status?: string; tool?: string }[];
  const kind = REPORT_KIND[report.kind] ?? [report.kind, report.kind];
  return (
    <article className="ma-exec__report">
      <header>
        <span className="ma-exec__node-kicker">
          {t(kind[0], kind[1])} · {name(report.author)} · {formatDateTime(report.created_at)}
        </span>
        <h4 dir="auto">{report.title}</h4>
      </header>
      {verification.length ? (
        <p className="ma-exec__error">
          {t("أرقام لا تطابق محرك المؤشرات:", "Numbers that disagree with the KPI engine:")}{" "}
          {verification.map((v) => `${v.metric} (${v.claimed} ≠ ${v.engine ?? "—"})`).join("، ")}
        </p>
      ) : null}
      <AgentMarkdown text={report.summary} />
      {findings.length ? (
        <div className="ma-exec__findings">
          {FINDING_KINDS.map(([key, ar, en]) => {
            const items = findings.filter((f) => f.kind === key);
            if (!items.length) return null;
            return (
              <div key={key}>
                <h5>{t(ar, en)}</h5>
                <ul>
                  {items.map((f, index) => (
                    <li key={index} dir="auto">
                      <strong>{f.title}</strong>
                      {f.detail ? ` — ${f.detail}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}
      {proposals.length ? (
        <div className="ma-exec__proposals">
          <h5>{t("مقترحات بانتظار الموافقة", "Proposals waiting for approval")}</h5>
          <ul>
            {proposals.map((p) => (
              <li key={p.action_id} dir="auto">
                {p.summary ?? p.tool} {p.status && p.status !== "proposed" ? `(${p.status})` : ""}
              </li>
            ))}
          </ul>
          {canApprove ? (
            <AppLink to="/ai/agents/actions" className="ma-exec__link">
              {t("فتح قائمة الموافقات", "Open the approvals queue")}
            </AppLink>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function ReportsCard({ chart }: { chart: OrgChart }) {
  const t = useT();
  const name = usePartyName(chart);
  const reports = useQuery(missionQueries.reports());
  const [open, setOpen] = useState<OrgReport | null>(null);
  const list = (reports.data ?? []).filter((r) => r.kind !== "deliverable");
  return (
    <Card title={t("التقارير", "Reports")} className="ma-exec__reports">
      {reports.isLoading ? <Loading /> : null}
      {reports.error ? <ErrorAlert error={reports.error} /> : null}
      {reports.data && !list.length ? (
        <Empty icon="file" text={t("لا تقارير بعد. تظهر هنا تقارير الإدارات والرئيس التنفيذي.", "No reports yet. Department and CEO reports appear here.")} />
      ) : null}
      <ul className="ma-exec__list">
        {list.map((report) => {
          const kind = REPORT_KIND[report.kind] ?? [report.kind, report.kind];
          return (
            <li key={report.report_id}>
              <button type="button" className="ma-exec__mission" onClick={() => setOpen(report)}>
                <span className="ma-exec__mission-main">
                  <strong dir="auto">{report.title}</strong>
                  <span className="ma-exec__muted">
                    {t(kind[0], kind[1])} · {name(report.author)} · {formatDateTime(report.created_at)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {open ? (
        <Modal open onOpenChange={(value) => (value ? null : setOpen(null))} size="lg" title={open.title}>
          <ReportView report={open} chart={chart} />
        </Modal>
      ) : null}
    </Card>
  );
}

export function InvestigationsCard({ chart }: { chart: OrgChart }) {
  const t = useT();
  const name = usePartyName(chart);
  const reviews = useQuery(missionQueries.reviews());
  const [open, setOpen] = useState<string | null>(null);
  const roots = (reviews.data ?? []).filter((m) => m.depth === 1).reverse();
  return (
    <Card title={t("طلبات التحقق للإدارات", "Department investigations")} className="ma-exec__reviews">
      {reviews.isLoading ? <Loading /> : null}
      {reviews.error ? <ErrorAlert error={reviews.error} /> : null}
      {reviews.data && !roots.length ? (
        <Empty
          icon="search"
          text={t("حين يطلب الرئيس التنفيذي من إدارة أن تتحقق في أمر، يظهر هنا مع حالته وتقريره.", "When the CEO asks a department to investigate, it shows here with its status and report.")}
        />
      ) : null}
      <ul className="ma-exec__list">
        {roots.map((mission) => (
          <li key={mission.mission_id}>
            <MissionRow mission={mission} label={name(mission.assignee)} onOpen={() => setOpen(mission.mission_id)} />
          </li>
        ))}
      </ul>
      {open ? <MissionModal missionId={open} chart={chart} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}
