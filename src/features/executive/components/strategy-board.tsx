import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Badge, Button, Card, Empty, ErrorAlert, Loading } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Modal } from "@/components/ui/modal";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import {
  approveStrategy,
  editObjective,
  executiveKeys,
  executiveQueries,
  rejectStrategy,
  type KpiValue,
  type Objective,
  type OrgChart,
  type StrategyDetail,
} from "@/lib/api/agents/executive";
import { cn } from "@/lib/cn";
import { formatDate, formatPercent } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { formatKpi, STRATEGY_STATUS } from "../format";
import { PlanSection } from "./missions";

/**
 * The CEO's proposed strategy: company objectives → department objectives → key results.
 * Only a person approves, rejects or edits it here; the agent can only redraft.
 */
export function StrategyBoard({ chart, metrics, currency }: { chart: OrgChart; metrics: Map<string, KpiValue>; currency: string }) {
  const t = useT();
  const strategies = useQuery(executiveQueries.strategies());
  const [selected, setSelected] = useState<string | null>(null);

  // Default: the newest draft waiting for a decision, else the one in execution, else the approved one.
  const current = useMemo(() => {
    const list = strategies.data ?? [];
    return (
      list.find((s) => s.status === "draft") ??
      list.find((s) => s.status === "active") ??
      list.find((s) => s.status === "approved") ??
      list[0] ??
      null
    );
  }, [strategies.data]);
  const strategyId = selected ?? current?.strategy_id ?? null;
  const detail = useQuery({ ...executiveQueries.strategy(strategyId ?? ""), enabled: Boolean(strategyId) });

  return (
    <Card
      className="ma-exec__strategy"
      title={t("الاستراتيجية والأهداف", "Strategy & objectives")}
      actions={
        (strategies.data ?? []).length > 1 ? (
          <SelectField<string>
            label={t("الاستراتيجية", "Strategy")}
            value={strategyId ?? ""}
            onChange={setSelected}
            options={(strategies.data ?? []).map((s) => ({
              value: s.strategy_id,
              label: `${s.title} · ${t(STRATEGY_STATUS[s.status]?.label.ar ?? s.status, STRATEGY_STATUS[s.status]?.label.en ?? s.status)}`,
            }))}
          />
        ) : null
      }
    >
      {strategies.isLoading || detail.isLoading ? <Loading /> : null}
      {strategies.error ? <ErrorAlert error={strategies.error} /> : null}
      {detail.error ? <ErrorAlert error={detail.error} /> : null}
      {strategies.data && strategies.data.length === 0 ? (
        <Empty
          icon="layers"
          text={t(
            "لا توجد استراتيجية بعد. شارك رؤيتك مع الرئيس التنفيذي ليقترح الأهداف والأرقام المستهدفة.",
            "No strategy yet. Share your vision with the CEO agent and it will propose objectives and targets.",
          )}
        />
      ) : null}
      {detail.data ? <StrategyView detail={detail.data} chart={chart} metrics={metrics} currency={currency} /> : null}
    </Card>
  );
}

function StrategyView({ detail, chart, metrics, currency }: { detail: StrategyDetail; chart: OrgChart; metrics: Map<string, KpiValue>; currency: string }) {
  const t = useT();
  const queryClient = useQueryClient();
  const { strategy, objectives } = detail;
  const isDraft = strategy.status === "draft";
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState<Objective | null>(null);

  const owners = new Map<string, string>([[chart.ceo.key, chart.ceo.title], ...chart.departments.map((d) => [d.key, d.title] as [string, string])]);

  const refresh = (next: StrategyDetail) => {
    queryClient.setQueryData(executiveKeys.strategy(next.strategy.strategy_id), next);
    void queryClient.invalidateQueries({ queryKey: executiveKeys.strategies() });
    void queryClient.invalidateQueries({ queryKey: executiveKeys.messages() });
  };
  const approve = useMutation({
    mutationFn: () => approveStrategy(strategy.strategy_id),
    onSuccess: (next) => {
      refresh(next);
      setConfirmApprove(false);
      toast.success(t("اعتُمدت الاستراتيجية وأُسندت الأهداف للإدارات.", "Strategy approved; objectives assigned to departments."));
    },
    onError: () => toast.error(t("تعذر اعتماد الاستراتيجية.", "Could not approve the strategy.")),
  });
  const reject = useMutation({
    mutationFn: () => rejectStrategy(strategy.strategy_id, reason.trim()),
    onSuccess: (next) => {
      refresh(next);
      setRejecting(false);
      setReason("");
      toast.success(t("رُفضت المسودة.", "Draft rejected."));
    },
    onError: () => toast.error(t("تعذر رفض المسودة.", "Could not reject the draft.")),
  });

  const children = (parent: string | null) => objectives.filter((o) => (o.parent_id ?? null) === parent).sort((a, b) => a.priority - b.priority);
  const roots = children(null);
  const status = STRATEGY_STATUS[strategy.status];

  return (
    <div className="ma-exec__strategy-body">
      <header className="ma-exec__strategy-head">
        <div>
          <h3>{strategy.title}</h3>
          <p className="ma-exec__muted">
            {strategy.period_start && strategy.period_end ? `${formatDate(strategy.period_start)} – ${formatDate(strategy.period_end)} · ` : ""}
            {t(`${objectives.length} هدفًا ونتيجة`, `${objectives.length} objectives and key results`)}
          </p>
        </div>
        <Badge def={status ? status : { label: { ar: strategy.status, en: strategy.status } }} />
      </header>
      {strategy.vision ? <p className="ma-exec__vision" dir="auto">{strategy.vision}</p> : null}
      {strategy.rationale ? (
        <details className="ma-exec__rationale">
          <summary>{t("مبررات المقترح", "Why these objectives")}</summary>
          <p dir="auto">{strategy.rationale}</p>
        </details>
      ) : null}
      {strategy.decision_reason ? (
        <p className="ma-exec__muted">
          {t("سبب القرار:", "Decision note:")} {strategy.decision_reason}
        </p>
      ) : null}

      {isDraft ? (
        <div className="ma-exec__decision">
          <p>
            {t(
              "مسودة من الرئيس التنفيذي. راجع الأهداف وعدّل الأرقام إن لزم، ثم اعتمدها أو ارفضها. لا يتغيّر شيء قبل الاعتماد.",
              "A draft from the CEO agent. Review the objectives, edit the numbers if needed, then approve or reject. Nothing changes before approval.",
            )}
          </p>
          <div className="ma-exec__decision-actions">
            <Button kind="primary" sm icon="check" label={t("اعتماد الاستراتيجية", "Approve strategy")} onClick={() => setConfirmApprove(true)} />
            <Button kind="ghost" sm icon="x" label={t("رفض", "Reject")} onClick={() => setRejecting(true)} />
          </div>
        </div>
      ) : null}

      <ol className="ma-exec__tree">
        {roots.map((objective) => (
          <ObjectiveNode
            key={objective.objective_id}
            objective={objective}
            childrenOf={children}
            owners={owners}
            metrics={metrics}
            currency={currency}
            editable={isDraft}
            onEdit={setEditing}
          />
        ))}
      </ol>

      {strategy.status === "approved" || strategy.status === "active" ? (
        <PlanSection strategyId={strategy.strategy_id} chart={chart} />
      ) : null}

      <ConfirmModal
        open={confirmApprove}
        onOpenChange={setConfirmApprove}
        tone="primary"
        title={t("اعتماد الاستراتيجية", "Approve strategy")}
        message={t(
          `ستُعتمد «${strategy.title}» وتُغلق أي استراتيجية معتمدة سابقة، وتُسند الأهداف إلى مديري الإدارات.`,
          `“${strategy.title}” becomes the approved strategy, any earlier approved one is closed, and the objectives are assigned to the department managers.`,
        )}
        confirmLabel={t("اعتماد", "Approve")}
        loading={approve.isPending}
        onConfirm={() => approve.mutate()}
      />
      <Modal
        open={rejecting}
        onOpenChange={setRejecting}
        size="sm"
        title={t("رفض المسودة", "Reject the draft")}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setRejecting(false)} />
            <Button
              kind="danger"
              label={t("رفض", "Reject")}
              disabled={reason.trim().length < 3 || reject.isPending}
              onClick={() => reject.mutate()}
            />
          </>
        }
      >
        <label className="ma-field">
          <span className="ma-label">{t("السبب (يراه الرئيس التنفيذي عند إعادة الصياغة)", "Reason (the CEO agent sees it when redrafting)")}</span>
          <textarea className="ma-input" rows={3} dir="auto" value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} />
        </label>
      </Modal>
      {editing ? (
        <ObjectiveEditor
          objective={editing}
          unit={editing.metric ? metrics.get(editing.metric)?.unit : undefined}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void queryClient.invalidateQueries({ queryKey: executiveKeys.strategy(strategy.strategy_id) });
          }}
        />
      ) : null}
    </div>
  );
}

const LEVELS: Record<string, [string, string]> = {
  company: ["هدف الشركة", "Company objective"],
  department: ["هدف إدارة", "Department objective"],
  key_result: ["نتيجة رئيسية", "Key result"],
};

function ObjectiveNode({
  objective,
  childrenOf,
  owners,
  metrics,
  currency,
  editable,
  onEdit,
}: {
  objective: Objective;
  childrenOf: (parent: string | null) => Objective[];
  owners: Map<string, string>;
  metrics: Map<string, KpiValue>;
  currency: string;
  editable: boolean;
  onEdit: (objective: Objective) => void;
}) {
  const t = useT();
  const isAr = useLang() === "ar";
  const kids = childrenOf(objective.objective_id);
  const metric = objective.metric ? metrics.get(objective.metric) : undefined;
  const unit = metric?.unit ?? "count";
  const fmt = (value: number | null | undefined) => formatKpi(value, unit, currency, isAr);
  const progress = objective.progress_pct == null ? null : Math.max(0, Math.min(100, objective.progress_pct));
  const level = LEVELS[objective.level] ?? [objective.level, objective.level];

  return (
    <li className={cn("ma-exec__node", `is-${objective.level}`)}>
      <div className="ma-exec__node-row">
        <div className="ma-exec__node-main">
          <span className="ma-exec__node-kicker">
            {t(level[0], level[1])} · {owners.get(objective.owner) ?? objective.owner}
            {objective.deadline ? ` · ${t("حتى", "by")} ${formatDate(objective.deadline)}` : ""}
          </span>
          <strong dir="auto">{objective.title}</strong>
          {objective.description ? <span className="ma-exec__muted" dir="auto">{objective.description}</span> : null}
        </div>
        {editable ? <Button kind="ghost" sm icon="edit" label={t("تعديل", "Edit")} onClick={() => onEdit(objective)} /> : null}
      </div>
      {objective.metric ? (
        <div className="ma-exec__kr">
          <span className="ma-exec__kr-metric">{metric?.label ?? objective.metric}</span>
          <span className="ma-num">
            {t("الأساس", "Baseline")} {fmt(objective.baseline)} → {t("الهدف", "Target")} {fmt(objective.target)}
          </span>
          {objective.current != null ? (
            <span className="ma-num">
              {t("الآن", "Now")} {fmt(objective.current)}
            </span>
          ) : null}
          {progress != null ? (
            <span className="ma-exec__progress" role="img" aria-label={`${t("التقدّم", "Progress")} ${formatPercent(progress)}`}>
              <span className="ma-exec__progress-track">
                <span className="ma-exec__progress-fill" style={{ inlineSize: `${progress}%` }} />
              </span>
              <span className="ma-num">{formatPercent(progress)}</span>
            </span>
          ) : null}
          {objective.on_track != null ? (
            <Badge
              def={
                objective.on_track
                  ? { label: { ar: "على المسار", en: "On track" }, tone: "success" }
                  : { label: { ar: "خارج المسار", en: "Off track" }, tone: "danger" }
              }
            />
          ) : null}
        </div>
      ) : null}
      {kids.length ? (
        <ol className="ma-exec__tree">
          {kids.map((kid) => (
            <ObjectiveNode
              key={kid.objective_id}
              objective={kid}
              childrenOf={childrenOf}
              owners={owners}
              metrics={metrics}
              currency={currency}
              editable={editable}
              onEdit={onEdit}
            />
          ))}
        </ol>
      ) : null}
    </li>
  );
}

function ObjectiveEditor({
  objective,
  unit,
  onClose,
  onSaved,
}: {
  objective: Objective;
  unit?: KpiValue["unit"];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const [title, setTitle] = useState(objective.title);
  const [baseline, setBaseline] = useState(objective.baseline == null ? "" : String(objective.baseline));
  const [target, setTarget] = useState(objective.target == null ? "" : String(objective.target));
  const [deadline, setDeadline] = useState(objective.deadline ?? "");
  const [priority, setPriority] = useState(String(objective.priority));

  const toNumber = (value: string) => (value.trim() === "" ? null : Number(value));
  const save = useMutation({
    mutationFn: () =>
      editObjective(objective.objective_id, {
        title: title.trim(),
        ...(objective.metric ? { baseline: toNumber(baseline), target: toNumber(target) } : {}),
        deadline: deadline || null,
        priority: Number(priority),
      }),
    onSuccess: () => {
      toast.success(t("حُفظ الهدف.", "Objective saved."));
      onSaved();
    },
    onError: () => toast.error(t("تعذر حفظ الهدف.", "Could not save the objective.")),
  });
  const invalid =
    title.trim().length < 3 || (objective.metric != null && [baseline, target].some((v) => v.trim() !== "" && Number.isNaN(Number(v))));

  return (
    <Modal
      open
      onOpenChange={(open) => (open ? null : onClose())}
      size="sm"
      title={t("تعديل الهدف", "Edit objective")}
      footer={
        <>
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
          <Button kind="primary" label={t("حفظ", "Save")} disabled={invalid || save.isPending} onClick={() => save.mutate()} />
        </>
      }
    >
      <div className="ma-exec__form">
        <label className="ma-field">
          <span className="ma-label">{t("العنوان", "Title")}</span>
          <input className="ma-input" dir="auto" value={title} maxLength={300} onChange={(event) => setTitle(event.target.value)} />
        </label>
        {objective.metric ? (
          <div className="ma-exec__form-row">
            <label className="ma-field">
              <span className="ma-label">
                {t("الأساس", "Baseline")}
                {unit === "percent" ? " (%)" : ""}
              </span>
              <input className="ma-input ma-num" inputMode="decimal" dir="ltr" value={baseline} onChange={(event) => setBaseline(event.target.value)} />
            </label>
            <label className="ma-field">
              <span className="ma-label">
                {t("الهدف", "Target")}
                {unit === "percent" ? " (%)" : ""}
              </span>
              <input className="ma-input ma-num" inputMode="decimal" dir="ltr" value={target} onChange={(event) => setTarget(event.target.value)} />
            </label>
          </div>
        ) : null}
        <div className="ma-exec__form-row">
          <label className="ma-field">
            <span className="ma-label">{t("الموعد النهائي", "Deadline")}</span>
            <input className="ma-input" type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
          </label>
          <label className="ma-field">
            <span className="ma-label">{t("الأولوية (1 الأعلى)", "Priority (1 = highest)")}</span>
            <select className="ma-select" value={priority} onChange={(event) => setPriority(event.target.value)}>
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
            </select>
          </label>
        </div>
      </div>
    </Modal>
  );
}
