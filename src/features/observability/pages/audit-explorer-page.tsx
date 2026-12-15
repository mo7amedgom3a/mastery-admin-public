import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import { observabilityQueries, searchObsAudit, type AuditVia, type ObsAuditParams, type ObsAuditRow } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { pageSizeChoices, usePageSize } from "@/lib/use-page-size";
import { AppLink } from "@/components/ui/app-link";
import { Button, Card, Dl, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/primitives";
import { SearchBox } from "@/components/ui/paged-list";
import { SelectField } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
import { JsonDiff, ObsError, RequestLink, StatusCode, ViaBadge } from "@/features/observability/components/shared";
import { dayOptions, realTs } from "@/features/observability/obs-utils";

const PAGE_SIZE = 50;

/** Filters that other pages link in with (`?actor_id=…`, `?entity_type=…&entity_id=…`, …). */
const LINKED_FILTERS = ["actor_id", "entity_type", "entity_id", "request_id", "action"] as const;

function ActorCell({ row }: { row: ObsAuditRow }) {
  if (row.actor_name || row.actor_email) {
    return (
      <span>
        <span className="ma-cell-main">{row.actor_name || row.actor_email}</span>
        {row.actor_name && row.actor_email ? (
          <>
            <br />
            <bdi className="ma-cell-sub">{row.actor_email}</bdi>
          </>
        ) : null}
      </span>
    );
  }
  return <bdi className="ma-cell-sub">{row.actor_id ? `${row.actor_type} · ${row.actor_id.slice(0, 8)}` : row.actor_type}</bdi>;
}

export default function AuditExplorerPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = usePageSize("observability:audit", PAGE_SIZE);
  const [q, setQ] = useState("");
  const [days, setDays] = useState("30");
  const [via, setVia] = useState<"all" | AuditVia>("all");
  const [actorType, setActorType] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "success" | "failed">("all");
  const [method, setMethod] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);

  const linked = Object.fromEntries(
    LINKED_FILTERS.map((key) => [key, params.get(key) || undefined]).filter(([, value]) => value),
  ) as Partial<Record<(typeof LINKED_FILTERS)[number], string>>;

  const filters: ObsAuditParams = {
    ...linked,
    q: q.trim() || undefined,
    days: Number(days),
    via: via === "all" ? undefined : via,
    actor_type: actorType === "all" ? undefined : actorType,
    status: statusFilter === "all" ? undefined : statusFilter,
    method: method === "all" ? undefined : method,
    limit: pageSize,
    offset,
  };
  const reset = <V,>(set: (value: V) => void) => (value: V) => {
    set(value);
    setOffset(0);
  };

  const page = useQuery(observabilityQueries.audit(filters));
  const detail = useQuery({ ...observabilityQueries.auditEntry(selected ?? ""), enabled: Boolean(selected) });
  const entry = detail.data;
  const history = useQuery({
    ...observabilityQueries.resource(entry?.entity_type ?? "", entry?.entity_id ?? ""),
    enabled: Boolean(entry?.entity_type && entry?.entity_id),
  });

  const columns: Column<ObsAuditRow>[] = [
    { key: "ts", header: t("الوقت", "When"), cell: (row) => formatDateTime(row.ts), exportValue: (row) => row.ts, exportKind: "datetime" },
    { key: "actor", header: t("الفاعل", "Actor"), cell: (row) => <ActorCell row={row} />, exportValue: (row) => row.actor_email || row.actor_id || row.actor_type },
    { key: "via", header: t("عبر", "Via"), cell: (row) => <ViaBadge via={row.via} actorType={row.actor_type} />, exportValue: (row) => row.via },
    { key: "action", header: t("الإجراء", "Action"), cell: (row) => <bdi className="ma-num">{row.action}</bdi>, exportValue: (row) => row.action },
    {
      key: "entity",
      header: t("السجل", "Record"),
      cell: (row) =>
        row.entity_type ? (
          <bdi className="ma-cell-sub">
            {row.entity_type}
            {row.entity_id ? ` · ${row.entity_id.slice(0, 12)}` : ""}
          </bdi>
        ) : (
          "—"
        ),
      exportValue: (row) => `${row.entity_type} ${row.entity_id}`.trim(),
    },
    { key: "status", header: t("الحالة", "Status"), align: "end", cell: (row) => <StatusCode code={row.status_code} />, exportValue: (row) => row.status_code || null, exportKind: "number" },
    { key: "request", header: t("الطلب", "Request"), cell: (row) => <RequestLink id={row.request_id} />, exportValue: (row) => row.request_id },
    {
      key: "open",
      header: "",
      exportable: false,
      cell: (row) => <Button sm kind="ghost" icon="eye" label={t("عرض", "View")} onClick={() => setSelected(row.id)} />,
    },
  ];

  const fetchAll = async (max: number) => {
    const size = 200;
    let rows: ObsAuditRow[] = [];
    for (let from = 0; rows.length < max; from += size) {
      const next = await searchObsAudit({ ...filters, limit: size, offset: from });
      rows = rows.concat(next.items);
      if (!next.items.length || rows.length >= next.total) break;
    }
    return { items: rows.slice(0, max), truncated: rows.length > max };
  };

  const linkedChips = Object.entries(linked);

  const toolbar = (
    <>
      <SearchBox
        placeholder={t("بحث في الإجراء أو المسار أو السجل…", "Search action, path or record…")}
        value={q}
        onChange={reset(setQ)}
      />
      <SelectField label={t("المدة", "Range")} value={days} onChange={reset(setDays)} options={dayOptions(t)} />
      <SelectField
        label={t("عبر", "Via")}
        value={via}
        onChange={reset(setVia)}
        options={[
          { value: "all", label: t("كل القنوات", "Any channel") },
          { value: "human", label: t("موظف", "Staff") },
          { value: "agent", label: t("وكيل ذكاء اصطناعي", "AI agent") },
          { value: "mcp", label: "MCP" },
        ]}
      />
      <SelectField
        label={t("نوع الفاعل", "Actor type")}
        value={actorType}
        onChange={reset(setActorType)}
        options={[
          { value: "all", label: t("كل الفاعلين", "Any actor") },
          { value: "admin", label: t("مشرف", "Admin") },
          { value: "system", label: t("النظام", "System") },
          { value: "customer", label: t("عميل", "Customer") },
        ]}
      />
      <SelectField
        label={t("الطريقة", "Method")}
        value={method}
        onChange={reset(setMethod)}
        options={[
          { value: "all", label: t("كل الطرق", "Any method") },
          ...["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => ({ value: m, label: m })),
        ]}
      />
      <SelectField
        label={t("النتيجة", "Result")}
        value={statusFilter}
        onChange={reset(setStatusFilter)}
        options={[
          { value: "all", label: t("كل النتائج", "Any result") },
          { value: "success", label: t("نجح", "Succeeded") },
          { value: "failed", label: t("فشل", "Failed") },
        ]}
      />
    </>
  );

  return (
    <>
      <PageHead
        title={t("مستكشف التدقيق", "Audit explorer")}
        sub={t(
          "السجل الكامل لكل ما فعله الموظفون والوكلاء والنظام في اللوحة: من، متى، عبر أي قناة، وما الذي تغيّر.",
          "The full history of what staff, AI agents and the system did in the admin: who, when, through which channel and what changed.",
        )}
        actions={<Button sm icon="refresh" label={t("تحديث", "Refresh")} onClick={() => page.refetch()} />}
      />

      {linkedChips.length ? (
        <div className="ma-toolbar" style={{ flexWrap: "wrap", gap: 8 }}>
          {linkedChips.map(([key, value]) => (
            <span key={key} className="ma-tag">
              <bdi>
                {key}: {value}
              </bdi>
            </span>
          ))}
          <Button sm kind="ghost" icon="x" label={t("إزالة التصفية", "Clear filters")} onClick={() => { setParams({}); setOffset(0); }} />
        </div>
      ) : null}

      <ObsError error={page.error} fallback={{ href: "/settings/audit/legacy", label: t("سجل التدقيق (آخر 15 يومًا)", "Audit log (last 15 days)") }} />

      <Card flush className="ma-section-gap">
        <DataTable
          columns={columns}
          rows={page.data?.items ?? []}
          toolbar={toolbar}
          loading={page.isLoading}
          empty={t("لا سجلات مطابقة.", "No matching entries.")}
          exportConfig={{ filename: "audit-explorer", title: t("مستكشف التدقيق", "Audit explorer"), pdf: true, fetchAll }}
          footer={
            page.data ? (
              <Pagination
                total={page.data.total}
                limit={page.data.limit}
                offset={page.data.offset}
                onPage={setOffset}
                pageSizes={pageSizeChoices(PAGE_SIZE)}
                onPageSize={(size) => {
                  setPageSize(size);
                  setOffset(0);
                }}
              />
            ) : null
          }
        />
      </Card>

      <Modal
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title={t("تفاصيل سجل التدقيق", "Audit entry")}
        size="xl"
      >
        {detail.isLoading ? (
          <Loading />
        ) : detail.error ? (
          <ObsError error={detail.error} />
        ) : entry ? (
          <div className="ma-stack">
            <Dl
              rows={[
                [t("الإجراء", "Action"), <bdi key="a" className="ma-num">{entry.action}</bdi>],
                [t("الفاعل", "Actor"), <ActorCell key="f" row={entry} />],
                [t("عبر", "Via"), <ViaBadge key="v" via={entry.via} actorType={entry.actor_type} />],
                [t("السجل", "Record"), <bdi key="r">{entry.entity_type} · {entry.entity_id || "—"}</bdi>],
                [t("الوقت", "When"), formatDateTime(entry.ts)],
                [t("الطلب", "Request"), <RequestLink key="q" id={entry.request_id} label={entry.request_id} />],
                [t("المسار", "Path"), <bdi key="p">{entry.method || "—"} {entry.path || ""}</bdi>],
                [t("الحالة / المدة", "Status / duration"), <span key="s"><StatusCode code={entry.status_code} /> · {entry.duration_ms >= 0 ? `${formatNumber(entry.duration_ms)} ms` : "—"}</span>],
              ]}
            />
            <JsonDiff before={entry.before_state} after={entry.after_state} />

            <Card title={t("تاريخ هذا السجل", "History of this record")}>
              {history.isLoading ? (
                <Loading />
              ) : history.data?.items.length ? (
                <ol className="ma-stack" style={{ gap: 6, margin: 0, paddingInlineStart: 18 }}>
                  {history.data.items.map((item) => (
                    <li key={item.id}>
                      <button type="button" className="ma-link ma-link--plain" style={{ background: "none", border: 0, padding: 0, cursor: "pointer", fontWeight: item.id === entry.id ? 700 : undefined }} onClick={() => setSelected(item.id)}>
                        {formatDateTime(realTs(item.ts))}
                      </button>{" "}
                      · <bdi className="ma-num">{item.action}</bdi> · <ViaBadge via={item.via} actorType={item.actor_type} />
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="ma-cell-sub">{t("لا تغييرات أخرى.", "No other changes.")}</p>
              )}
              {entry.entity_type && entry.entity_id ? (
                <p style={{ marginBlockStart: 8 }}>
                  <AppLink
                    className="ma-link"
                    to={`/observability/audit?entity_type=${encodeURIComponent(entry.entity_type)}&entity_id=${encodeURIComponent(entry.entity_id)}`}
                    onClick={() => setSelected(null)}
                  >
                    {t("كل السجلات لهذا الكيان", "All entries for this record")}
                  </AppLink>
                </p>
              ) : null}
            </Card>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
