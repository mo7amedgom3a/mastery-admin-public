import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { labBuildKeys, labBuildQueries, startLabBuild, type LabBuild, type LabBuildStatus } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, Card, ErrorAlert, Field, FormActions, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { toast } from "@/components/ui/toast";

import { BUILD_STATUS, BUILD_STATUSES, phaseLabel, questionText } from "./model";

/**
 * Learning → Practice labs → Lab builds: labs the labs agent builds in the background. A build starts from
 * the copilot ("build me a lab for…") or from a brief here, runs for as long as it needs, and ends with a
 * review request a person approves. Staff follow each build, answer its questions and cancel it.
 */
export function LabBuildsPage() {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LabBuildStatus | "">("");
  const [mine, setMine] = useState(false);
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const builds = useQuery(labBuildQueries.list({ status: status || undefined, mine: mine || undefined, limit: 100 }));
  const canWrite = can("labs.write");

  const start = useMutation({
    mutationFn: () => startLabBuild({ title: title.trim(), brief: brief.trim() }),
    onSuccess: (build) => {
      toast.success(t(`بدأ البناء #${build.number}`, `Build #${build.number} started`));
      void queryClient.invalidateQueries({ queryKey: labBuildKeys.all });
      navigate(`/learning/labs/builds/${build.build_id}`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  const columns: Column<LabBuild>[] = [
    {
      key: "title",
      header: t("البناء", "Build"),
      width: "22rem",
      exportValue: (row) => `#${row.number} ${row.title}`,
      cell: (row) => (
        <AppLink className="ma-link ma-link--plain" to={`/learning/labs/builds/${row.build_id}`}>
          <span className="ma-cell-main">#{row.number} · <bdi>{row.title}</bdi></span>
          {row.question && row.status === "needs_input" ? (
            <span className="ma-cell-sub" style={{ color: "var(--warning, #b7791f)" }}>{t("سؤال: ", "Asks: ")}<bdi>{questionText(row, t)}</bdi></span>
          ) : (
            <span className="ma-cell-sub">{t(`${row.rounds} جولة`, `${row.rounds} round(s)`)}</span>
          )}
        </AppLink>
      ),
    },
    {
      key: "status",
      header: t("الحالة", "Status"),
      exportValue: (row) => row.status,
      cell: (row) => <Badge def={BUILD_STATUS[row.status]} />,
    },
    {
      key: "progress",
      header: t("التقدّم", "Progress"),
      width: "12rem",
      exportValue: (row) => row.progress,
      cell: (row) => {
        const phase = phaseLabel(row.phase);
        return (
          <div className="ma-progress">
            <div className="ma-progress__row"><span>{t(phase.ar, phase.en)}</span><span>{row.progress}%</span></div>
            <div className="ma-progress__track"><div className="ma-progress__bar" style={{ width: `${Math.max(2, row.progress)}%` }} /></div>
          </div>
        );
      },
    },
    {
      key: "updated",
      header: t("آخر نشاط", "Last activity"),
      exportKind: "datetime",
      sortable: true,
      sortValue: (row) => row.updated_at,
      exportValue: (row) => row.updated_at,
      cell: (row) => formatDateTime(row.updated_at),
    },
  ];

  const ready = title.trim().length >= 3 && brief.trim().length >= 40;

  return (
    <>
      <PageHead
        back={{ href: "/learning/labs", label: t("المختبرات", "Labs") }}
        title={t("بناء المختبرات في الخلفية", "Lab builds")}
        sub={t(
          "مختبرات يبنيها مختص المختبرات في الخلفية: يختار المحرّك والشخصيات والسيناريوهات، يبني ويفحص، ثم يفتح طلب مراجعة. تابع كل بناء وأجب عن أسئلته هنا. لا يُنشر شيء قبل أن يعتمده شخص.",
          "Labs the labs agent builds in the background: it picks the engine, people and scenarios, builds and checks them, then opens a review request. Follow each build and answer its questions here. Nothing is published until a person approves it.",
        )}
        actions={canWrite && !composing ? <Button kind="primary" label={t("بناء مختبر جديد", "Build a new lab")} onClick={() => setComposing(true)} /> : null}
      />
      {composing ? (
        <Card title={t("ما المختبر المطلوب؟", "What lab do you need?")}>
          <Field id="build-title" label={t("عنوان مبدئي", "Working title")} value={title} onChange={setTitle} required />
          <Field
            id="build-brief"
            type="textarea"
            rows={6}
            required
            label={t("الوصف", "Brief")}
            hint={t(
              "من يتدرّب، المهارة والموقف، الشركة والأرقام، من يقابل المتدرّب، عدد السيناريوهات، وما الأداء الجيد والضعيف. كلما كان أوضح قلّت أسئلة الوكيل.",
              "Who trains, the skill and situation, the company and numbers, who the learner meets, how many scenarios, and what good and poor play look like. The clearer it is, the fewer questions the agent asks.",
            )}
            value={brief}
            onChange={setBrief}
          />
          <FormActions>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setComposing(false)} />
            <Button kind="primary" label={t("ابدأ البناء", "Start the build")} disabled={!ready || start.isPending} onClick={() => start.mutate()} />
          </FormActions>
        </Card>
      ) : null}
      <div className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }} role="group" aria-label={t("تصفية بالحالة", "Filter by status")}>
        {[["", { ar: "الكل", en: "All" }] as const, ...BUILD_STATUSES.map((key) => [key, BUILD_STATUS[key].label] as const)].map(([key, label]) => (
          <button key={key || "all"} type="button" aria-pressed={status === key} className="ma-chip" onClick={() => setStatus(key)}>
            {t(label.ar, label.en)}
          </button>
        ))}
        <button type="button" aria-pressed={mine} className="ma-chip" onClick={() => setMine((value) => !value)}>
          {t("ما بدأته أنا", "Started by me")}
        </button>
      </div>
      {builds.error ? <ErrorAlert error={builds.error} /> : null}
      {builds.isLoading ? <Loading /> : null}
      {builds.data ? (
        <Card title={t(`${builds.data.total} بناء`, `${builds.data.total} build(s)`)} flush>
          <DataTable
            columns={columns}
            rows={builds.data.items}
            empty={t("لا عمليات بناء بعد. اطلب من مختص المختبرات في المساعد بناء مختبر، أو ابدأ من هنا.", "No builds yet. Ask the labs agent in the copilot to build a lab, or start one here.")}
          />
        </Card>
      ) : null}
    </>
  );
}

export default LabBuildsPage;
