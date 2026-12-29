import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { apiDate } from "@/lib/dates";
import {
  getObsCustomerTimeline,
  observabilityKeys,
  observabilityQueries,
  type ObsTimelineItem,
  type ObsTimelineKind,
} from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Button, Card, Kpi, Loading } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { KindBadge, ObsError, RequestLink } from "@/features/observability/components/shared";
import { dayOptions, realTs } from "@/features/observability/obs-utils";
import { LogLines } from "@/features/observability/components/trace-panels";

const KINDS: ObsTimelineKind[] = ["behavior", "auth", "audit", "security"];
const KIND_LABEL: Record<ObsTimelineKind, [string, string]> = {
  behavior: ["التصفح", "Browsing"],
  auth: ["الدخول", "Sign-ins"],
  audit: ["تعديلات الإدارة", "Admin changes"],
  security: ["الأمن", "Security"],
};
const PAGE = 50;

type View = "timeline" | "sessions" | "errors";

function TimelineRow({ item }: { item: ObsTimelineItem }) {
  const [open, setOpen] = useState(false);
  const hasDetail = item.detail && Object.keys(item.detail).length > 0;
  return (
    <li style={{ borderBlockEnd: "1px solid var(--line)", padding: "8px 0" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span className="ma-cell-sub ma-num" style={{ minWidth: 150 }}>{formatDateTime(item.ts)}</span>
        <KindBadge kind={item.kind} />
        <bdi className="ma-num">{item.type}</bdi>
        {item.summary ? <bdi className="ma-cell-sub" style={{ overflow: "hidden", textOverflow: "ellipsis", maxWidth: 360, whiteSpace: "nowrap" }}>{item.summary}</bdi> : null}
        <span style={{ marginInlineStart: "auto", display: "inline-flex", gap: 8, alignItems: "center" }}>
          {item.request_id ? <RequestLink id={item.request_id} /> : null}
          {hasDetail ? (
            <button type="button" className="ma-link ma-link--plain" style={{ background: "none", border: 0, cursor: "pointer", padding: 0 }} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
              {open ? "−" : "+"}
            </button>
          ) : null}
        </span>
      </div>
      {open ? (
        <pre className="ma-code" dir="ltr" style={{ margin: "6px 0 0", maxHeight: 220 }}>
          {JSON.stringify(item.detail, null, 2)}
        </pre>
      ) : null}
    </li>
  );
}

/**
 * Customer 360 activity: one timeline across browsing, sign-ins, admin changes and security
 * events (full history from the event store), visits, and browser errors from Faro.
 */
export function CustomerActivityCard({ customerId }: { customerId: string }) {
  const t = useT();
  const canSeeSystem = useCan("obsSystem.read");
  const [view, setView] = useState<View>("timeline");
  const [days, setDays] = useState("30");
  const [kinds, setKinds] = useState<ObsTimelineKind[]>(KINDS);
  const daysNum = Number(days);

  const summary = useQuery(observabilityQueries.summary(customerId, daysNum));
  const timeline = useInfiniteQuery({
    queryKey: observabilityKeys.timeline(customerId, kinds, daysNum),
    queryFn: ({ pageParam }) => getObsCustomerTimeline(customerId, { kinds, days: daysNum, limit: PAGE, before: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_before,
    enabled: view === "timeline" && kinds.length > 0,
    staleTime: 60_000,
  });
  const sessions = useQuery({ ...observabilityQueries.sessions(customerId, daysNum), enabled: view === "sessions" });
  const errors = useQuery({ ...observabilityQueries.frontendErrors(customerId), enabled: view === "errors" && canSeeSystem });

  const items = timeline.data?.pages.flatMap((page) => page.items) ?? [];
  const s = summary.data;
  const toggleKind = (kind: ObsTimelineKind) =>
    setKinds((current) => (current.includes(kind) ? current.filter((k) => k !== kind) : [...current, kind]));

  const views: [View, string][] = [
    ["timeline", t("الخط الزمني", "Timeline")],
    ["sessions", t("الزيارات", "Visits")],
    ...(canSeeSystem ? ([["errors", t("أخطاء المتصفح", "Browser errors")]] as [View, string][]) : []),
  ];

  return (
    <Card
      title={t("نشاط العميل (360)", "Customer activity (360)")}
      className="ma-section-gap"
      actions={<SelectField label={t("المدة", "Range")} value={days} onChange={setDays} options={dayOptions(t)} />}
    >
      <ObsError error={summary.error} />
      {summary.isLoading ? <Loading /> : null}
      {s ? (
        <div className="ma-kpis">
          <Kpi label={t("آخر ظهور", "Last seen")} value={<span style={{ fontSize: 13 }}>{formatDateTime(realTs(s.behavior.last_seen))}</span>} icon="clock" field="var(--sky)" />
          <Kpi label={t("أحداث التصفح", "Browsing events")} value={<span className="ma-num">{formatNumber(s.behavior.events)}</span>} icon="activity" field="var(--teal)" />
          <Kpi label={t("أيام نشطة", "Active days")} value={<span className="ma-num">{formatNumber(s.behavior.active_days)}</span>} icon="calendar" field="var(--purple)" />
          <Kpi
            label={t("الدخول / الفشل", "Sign-ins / failures")}
            value={<span className="ma-num">{formatNumber(s.auth.events)} / <span style={{ color: s.auth.failures ? "var(--danger)" : undefined }}>{formatNumber(s.auth.failures)}</span></span>}
            icon="key"
            field="var(--coral)"
          />
          <Kpi label={t("أحداث أمنية", "Security events")} value={<span className="ma-num" style={{ color: s.security.serious ? "var(--danger)" : undefined }}>{formatNumber(s.security.events)}</span>} icon="shield" field="var(--danger)" />
          <Kpi label={t("تعديلات الإدارة", "Admin changes")} value={<span className="ma-num">{formatNumber(s.admin_changes.changes)}</span>} icon="edit" field="var(--yellow)" />
        </div>
      ) : null}

      <div className="ma-toolbar" style={{ gap: 6, flexWrap: "wrap", marginBlock: 12 }}>
        {views.map(([key, label]) => (
          <Button key={key} sm kind={view === key ? "primary" : "ghost"} label={label} onClick={() => setView(key)} />
        ))}
        {view === "timeline" ? (
          <span style={{ display: "inline-flex", gap: 6, marginInlineStart: "auto", flexWrap: "wrap" }}>
            {KINDS.map((kind) => (
              <Button key={kind} sm kind={kinds.includes(kind) ? "secondary" : "ghost"} label={t(...KIND_LABEL[kind])} onClick={() => toggleKind(kind)} />
            ))}
          </span>
        ) : null}
      </div>

      {view === "timeline" ? (
        <>
          <ObsError error={timeline.error} />
          {timeline.isLoading ? <Loading /> : null}
          {!timeline.isLoading && !items.length ? <p className="ma-cell-sub">{t("لا نشاط في هذه المدة.", "No activity in this range.")}</p> : null}
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {items.map((item) => (
              <TimelineRow key={`${item.kind}-${item.ref}-${item.ts}`} item={item} />
            ))}
          </ol>
          {timeline.hasNextPage ? (
            <div style={{ marginBlockStart: 10 }}>
              <Button sm label={t("تحميل المزيد", "Load more")} disabled={timeline.isFetchingNextPage} onClick={() => timeline.fetchNextPage()} />
            </div>
          ) : null}
        </>
      ) : null}

      {view === "sessions" ? (
        <>
          <ObsError error={sessions.error} />
          {sessions.isLoading ? <Loading /> : null}
          {sessions.data && !sessions.data.items.length ? <p className="ma-cell-sub">{t("لا زيارات في هذه المدة.", "No visits in this range.")}</p> : null}
          {sessions.data?.items.length ? (
            <div className="ma-table-wrap">
              <table className="ma-table">
                <thead>
                  <tr>
                    <th>{t("البداية", "Started")}</th>
                    <th>{t("المدة", "Length")}</th>
                    <th style={{ textAlign: "end" }}>{t("أحداث", "Events")}</th>
                    <th style={{ textAlign: "end" }}>{t("صفحات", "Pages")}</th>
                    <th>{t("الجهاز", "Device")}</th>
                    <th>{t("أهم الصفحات", "Top pages")}</th>
                    <th style={{ textAlign: "end" }}>{t("شراء / أخطاء", "Commerce / errors")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.data.items.map((row) => {
                    const minutes = Math.round((apiDate(row.ended_at).getTime() - apiDate(row.started_at).getTime()) / 60000);
                    return (
                      <tr key={row.session}>
                        <td>{formatDateTime(row.started_at)}</td>
                        <td className="ma-num">{minutes < 1 ? t("أقل من دقيقة", "< 1 min") : `${formatNumber(minutes)} ${t("د", "min")}`}</td>
                        <td className="ma-num" style={{ textAlign: "end" }}>{formatNumber(row.events)}</td>
                        <td className="ma-num" style={{ textAlign: "end" }}>{formatNumber(row.pages)}</td>
                        <td>{[row.device, row.country, row.locale].filter(Boolean).join(" · ") || "—"}</td>
                        <td><bdi className="ma-cell-sub">{row.top_paths.slice(0, 3).join(" · ") || "—"}</bdi></td>
                        <td className="ma-num" style={{ textAlign: "end" }}>
                          {formatNumber(row.commerce_events)} / <span style={{ color: row.errors ? "var(--danger)" : undefined }}>{formatNumber(row.errors)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : null}

      {view === "errors" ? (
        <>
          <ObsError error={errors.error} />
          {errors.isLoading ? <Loading /> : null}
          {errors.data ? (
            errors.data.configured === false ? (
              <p className="ma-cell-sub">{t("قراءة Grafana غير مفعّلة على الخادم.", "Grafana reads are not configured on the API.")}</p>
            ) : (
              <LogLines lines={errors.data.items} empty={t("لا أخطاء متصفح في آخر 7 أيام.", "No browser errors in the last 7 days.")} />
            )
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
