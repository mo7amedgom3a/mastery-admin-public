import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { expertChangesQueries, type ExpertChange } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Card, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";

import { ACTOR_BADGE, CHANGE_FILTERS, CHANGE_STATUS, TARGET_LABEL } from "../model";

/**
 * Trainers → Expert drafts: profile, page and blog changes experts (or their AI helper) sent for
 * review. Nothing an expert writes reaches the site until it is approved here.
 */
export function ExpertChangesPage() {
  const t = useT();
  const [status, setStatus] = useState<(typeof CHANGE_FILTERS)[number]>("submitted");
  const [targetType, setTargetType] = useState<string>("");
  const changes = useQuery(
    expertChangesQueries.list({ status, target_type: (targetType || undefined) as never, limit: 100 }),
  );

  const columns: Column<ExpertChange>[] = [
    {
      key: "title",
      header: t("الطلب", "Request"),
      width: "22rem",
      exportValue: (row) => row.title,
      cell: (row) => (
        <AppLink className="ma-link ma-link--plain" to={`/learning/expert-changes/${row.change_request_id}`}>
          <span className="ma-cell-main"><bdi>{row.title}</bdi></span>
          <span className="ma-cell-sub">
            {t(TARGET_LABEL[row.target_type]?.ar ?? row.target_type, TARGET_LABEL[row.target_type]?.en ?? row.target_type)}
            {row.target_id ? "" : ` · ${t("جديد", "new")}`}
          </span>
        </AppLink>
      ),
    },
    {
      key: "expert",
      header: t("الخبير", "Expert"),
      exportValue: (row) => row.expert_name,
      cell: (row) => (
        <AppLink className="ma-link" to={`/learning/instructors/${row.instructor_id}`}><bdi>{row.expert_name}</bdi></AppLink>
      ),
    },
    {
      key: "summary",
      header: t("ملاحظة الخبير", "Expert's note"),
      exportValue: (row) => row.summary,
      cell: (row) => <span className="ma-help" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{row.summary}</span>,
    },
    { key: "by", header: t("كتبها", "Written by"), exportValue: (row) => row.actor_type, cell: (row) => <Badge def={ACTOR_BADGE[row.actor_type]} /> },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <Badge def={CHANGE_STATUS[row.status]} /> },
    {
      key: "submitted",
      header: t("أُرسل", "Submitted"),
      exportKind: "datetime",
      sortable: true,
      sortValue: (row) => row.submitted_at ?? row.created_at,
      exportValue: (row) => row.submitted_at ?? row.created_at,
      cell: (row) => formatDateTime(row.submitted_at ?? row.created_at),
    },
  ];

  return (
    <>
      <PageHead
        back={{ href: "/learning/instructors", label: t("المدربون", "Instructors") }}
        title={t("مسودات الخبراء", "Expert drafts")}
        sub={t(
          "تعديلات الملفات الشخصية والصفحات والمقالات التي أرسلها الخبراء. الاعتماد يطبّقها على الموقع باسمك، والإعادة تحتاج ملاحظة يقرؤها الخبير.",
          "Profile, page and blog changes experts sent for review. Approving applies them to the site as you; sending back needs a note the expert reads.",
        )}
      />
      <div className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }} role="group" aria-label={t("تصفية بالحالة", "Filter by status")}>
        {CHANGE_FILTERS.map((key) => (
          <button key={key} type="button" aria-pressed={status === key} className="ma-chip" onClick={() => setStatus(key)}>
            {t(CHANGE_STATUS[key].label.ar, CHANGE_STATUS[key].label.en)}
            {key === "submitted" && changes.data?.pending ? ` (${changes.data.pending})` : ""}
          </button>
        ))}
        <span aria-hidden style={{ inlineSize: 12 }} />
        {[["", { ar: "كل الأنواع", en: "All types" }] as const, ...(["profile", "page_document", "blog_post", "product_page", "consultation_service"] as const).map((key) => [key, TARGET_LABEL[key]] as const)].map(([key, label]) => (
          <button key={key || "all"} type="button" aria-pressed={targetType === key} className="ma-chip" onClick={() => setTargetType(key)}>
            {t(label.ar, label.en)}
          </button>
        ))}
      </div>
      {changes.error ? <ErrorAlert error={changes.error} /> : null}
      {changes.isLoading ? <Loading /> : null}
      {changes.data ? (
        <Card title={t(`${changes.data.total} طلب`, `${changes.data.total} request(s)`)} flush>
          <DataTable
            columns={columns}
            rows={changes.data.items}
            empty={status === "submitted" ? t("لا مسودات بانتظار المراجعة.", "Nothing is waiting for review.") : t("لا طلبات.", "No requests.")}
          />
        </Card>
      ) : null}
    </>
  );
}

export default ExpertChangesPage;
