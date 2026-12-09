import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Badge, Button, Card, ErrorAlert, Loading, type BadgeDef } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { askDepartment, executiveKeys, missionQueries, type DepartmentCard, type OrgChart } from "@/lib/api/agents/executive";
import { formatDateTime } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { usePartyName } from "../party";

const GRADE: Record<string, BadgeDef> = {
  good: { label: { ar: "جيد", en: "Good" }, tone: "success" },
  watch: { label: { ar: "يحتاج متابعة", en: "Watch" }, tone: "warning" },
  poor: { label: { ar: "ضعيف", en: "Poor" }, tone: "danger" },
};

/**
 * The four departments at a glance: health (the latest score computed by code), what they are working
 * on now, their last report and what their agents cost this month, with "ask this department".
 */
export function DepartmentsCard({ chart }: { chart: OrgChart }) {
  const t = useT();
  const departments = useQuery(missionQueries.departments());
  const [asking, setAsking] = useState<DepartmentCard | null>(null);
  return (
    <Card title={t("الإدارات", "Departments")}>
      {departments.isLoading ? <Loading /> : null}
      <ErrorAlert error={departments.error} />
      <div className="ma-exec__departments">
        {(departments.data ?? []).map((department) => (
          <DepartmentTile key={department.key} department={department} chart={chart} onAsk={() => setAsking(department)} />
        ))}
      </div>
      {asking ? <AskModal department={asking} onClose={() => setAsking(null)} /> : null}
    </Card>
  );
}

function DepartmentTile({ department, chart, onAsk }: { department: DepartmentCard; chart: OrgChart; onAsk: () => void }) {
  const t = useT();
  const lang = useLang();
  const name = usePartyName(chart);
  const health = department.health as { score?: number | null; grade?: string | null } | null;
  const report = department.last_report as { title?: string; created_at?: string } | null;
  return (
    <article className="ma-exec__department">
      <header className="ma-exec__plan-head">
        <strong>{department.title[lang] ?? department.title.en ?? department.key}</strong>
        {health?.grade ? <Badge def={GRADE[health.grade]} /> : <Badge def={{ label: { ar: "لا تقييم بعد", en: "Not scored yet" }, tone: "neutral" }} />}
      </header>
      <p className="ma-exec__muted">
        {health?.score != null ? `${t("الدرجة", "Score")} ${Math.round(health.score)} · ` : ""}
        {t("تكلفة الوكلاء", "Agents' cost")} <bdi dir="ltr">${department.cost_usd.toFixed(2)}</bdi>{" "}
        {t(`(${department.window_days} يومًا، ${department.runs} تشغيل)`, `(${department.window_days} days, ${department.runs} runs)`)}
      </p>
      <p className="ma-exec__muted">{department.specialists.map((key) => name(key)).join(" · ")}</p>
      {department.active_missions.length ? (
        <ul className="ma-exec__department-missions">
          {department.active_missions.map((mission) => {
            const item = mission as { mission_id: string; status: string; brief: string };
            return (
              <li key={item.mission_id} dir="auto">
                {item.brief.length > 90 ? `${item.brief.slice(0, 90)}…` : item.brief}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="ma-exec__muted">{t("لا مهام جارية.", "No mission in progress.")}</p>
      )}
      {report?.title ? (
        <p className="ma-exec__muted" dir="auto">
          {t("آخر تقرير:", "Last report:")} {report.title} · {formatDateTime(report.created_at)}
        </p>
      ) : null}
      <Button kind="soft" sm icon="message" label={t("اسأل هذه الإدارة", "Ask this department")} onClick={onAsk} />
    </article>
  );
}

function AskModal({ department, onClose }: { department: DepartmentCard; onClose: () => void }) {
  const t = useT();
  const lang = useLang();
  const queryClient = useQueryClient();
  const [question, setQuestion] = useState("");
  const ask = useMutation({
    mutationFn: () => askDepartment(department.key, question.trim()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: executiveKeys.all });
      toast.success(
        t("تعمل الإدارة على سؤالك.", "The department is on it."),
        t("يظهر الجواب في «التقارير» وصندوق المهام خلال دقائق.", "The answer appears under Reports and in the inbox in a few minutes."),
      );
      onClose();
    },
    onError: () => toast.error(t("تعذر إرسال السؤال.", "Could not send the question.")),
  });
  const title = department.title[lang] ?? department.title.en ?? department.key;
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(`اسأل ${title}`, `Ask ${title}`)}
      description={t(
        "يحقق المدير ومختصوه في سؤالك قراءةً فقط، ولا يغيّرون شيئًا.",
        "The manager and its specialists investigate read-only; they change nothing.",
      )}
      footer={
        <>
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
          <Button kind="primary" icon="send" label={t("أرسل", "Send")} disabled={question.trim().length < 10 || ask.isPending}
            aria-busy={ask.isPending} onClick={() => ask.mutate()} />
        </>
      }
    >
      <textarea
        className="ma-input"
        dir="auto"
        rows={4}
        maxLength={2000}
        value={question}
        placeholder={t("مثال: لماذا انخفضت مبيعات الدبلومات هذا الأسبوع؟", "e.g. Why did diploma sales drop this week?")}
        onChange={(event) => setQuestion(event.target.value)}
        aria-label={t("السؤال", "Question")}
      />
    </Modal>
  );
}
