import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import {
  customerPosthogEvents,
  customerPosthogKeys,
  customerPosthogQueries,
  customerPosthogSessions,
  type PostHogCursor,
  type PostHogCustomerError,
  type PostHogCustomerEvent,
  type PostHogCustomerSession,
} from "@/lib/api";
import { riyadhBounds } from "@/lib/dates";
import { dateValue } from "@/lib/export/columns";
import { formatDateTime, formatDurationSeconds, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { DataTable, type Column } from "@/components/ui/data-table";
import { DateRangePicker, type DateRangeValue } from "@/components/ui/date-range-picker";
import { Button, Card, Dl, Empty, ErrorAlert, Kpi, Loading } from "@/components/ui/kit";
import { SearchBox } from "@/components/ui/paged-list";
import { SelectField } from "@/components/ui/select";
import { countryName, eventName } from "@/features/customers/posthog-events";
import { dayOptions } from "@/features/observability/obs-utils";

type View = "sessions" | "events" | "errors";
const ALL = "all";
const DEVICES: [string, string, string][] = [["Desktop", "كمبيوتر", "Desktop"], ["Mobile", "جوال", "Mobile"], ["Tablet", "جهاز لوحي", "Tablet"]];

const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ") || "—";
const firstPage = null as PostHogCursor | null;

function RecordingLink({ url }: { url: string | null }) {
  const t = useT();
  if (!url) return <span className="ma-cell-sub">{t("لا تسجيل", "No recording")}</span>;
  return <a className="ma-link" href={url} target="_blank" rel="noreferrer">{t("افتح التسجيل", "Open recording")}</a>;
}

/** The customer in PostHog: country, device and first source, then their visits, events and browser errors. */
export function CustomerPosthogCard({ customerId }: { customerId: string }) {
  const t = useT();
  const lang = useLang();
  const [view, setView] = useState<View>("sessions");
  const [days, setDays] = useState("30");
  const [session, setSession] = useState<PostHogCustomerSession | null>(null);
  const profile = useQuery(customerPosthogQueries.profile(customerId));
  const p = profile.data;
  const sinceDays = Number(days);

  const showEvents = (row: PostHogCustomerSession) => {
    setSession(row);
    setView("events");
  };
  const device = (value: string | null | undefined) => {
    const known = DEVICES.find(([key]) => key === value);
    return known ? t(known[1], known[2]) : value;
  };

  const views: [View, string][] = [
    ["sessions", t("الجلسات", "Sessions")],
    ["events", t("ما فعله العميل", "What they did")],
    ["errors", t("الأخطاء", "Errors")],
  ];

  return (
    <Card
      title={t("الجلسات والجهاز", "Sessions and device")}
      actions={p?.found ? <SelectField label={t("المدة", "Range")} value={days} onChange={setDays} options={dayOptions(t)} /> : null}
    >
      <ErrorAlert error={profile.error} />
      {profile.isLoading ? <Loading /> : null}
      {p && !p.available ? <Empty icon="alert" text={t("تعذر الوصول إلى PostHog الآن. حاول بعد قليل.", "PostHog can't be reached right now. Try again in a moment.")} action={<Button sm label={t("إعادة المحاولة", "Try again")} onClick={() => profile.refetch()} />} /> : null}
      {p?.available && !p.found ? <Empty icon="activity" text={t("لم يسجّل هذا العميل دخوله على الموقع الجديد خلال آخر سنة، فلا جلسات له.", "This customer hasn't signed in on the new site in the last year, so there are no sessions.")} /> : null}
      {p?.found ? (
        <>
          <div className="ma-kpis">
            <Kpi label={t("الدولة", "Country")} value={<bdi>{countryName(p.country_code, p.country, lang)}</bdi>} meta={<bdi>{p.city}</bdi>} field="var(--teal)" />
            <Kpi label={t("الجهاز", "Device")} value={<bdi>{device(p.device) ?? "—"}</bdi>} meta={<bdi>{join(p.os && `${p.os} ${p.os_version ?? ""}`.trim(), p.browser)}</bdi>} field="var(--sky)" />
            <Kpi label={t("كل الجلسات", "All sessions")} value={formatNumber(p.sessions ?? 0)} meta={t("خلال سنة", "In a year")} field="var(--yellow)" />
          </div>
          <div className="ma-section-gap">
            <Dl
              rows={[
                [t("آخر ظهور", "Last seen"), <span key="last" className="ma-num">{formatDateTime(p.last_seen)}</span>],
                [t("أول ظهور", "First seen"), <span key="first" className="ma-num">{formatDateTime(p.first_seen)}</span>],
                [t("لغة المتصفح والمنطقة الزمنية", "Browser language and time zone"), <bdi key="lang">{join(p.language, p.timezone)}</bdi>],
                [t("كل الدول", "All countries"), <bdi key="countries">{p.countries?.map((item) => countryName(item.code, item.name, lang)).join(" · ") || "—"}</bdi>],
                [t("أول مصدر", "First source"), <bdi key="source">{join(p.first_utm_source, p.first_utm_medium, p.first_utm_campaign) === "—" ? (p.first_referrer === "$direct" ? t("دخول مباشر", "Direct visit") : (p.first_referrer ?? "—")) : join(p.first_utm_source, p.first_utm_medium, p.first_utm_campaign)}</bdi>],
                [t("أول صفحة", "First page"), <bdi key="page" dir="ltr">{p.first_page ?? "—"}</bdi>],
              ]}
            />
          </div>
          <div className="ma-toolbar">
            {views.map(([key, label]) => (
              <Button key={key} sm kind={view === key ? "primary" : "ghost"} label={label} aria-pressed={view === key} onClick={() => setView(key)} />
            ))}
          </div>
          {view === "sessions" ? <Sessions customerId={customerId} days={sinceDays} device={device} onEvents={showEvents} /> : null}
          {view === "events" ? (
            <Events key={session?.session_id ?? ALL} customerId={customerId} days={sinceDays} device={device} countries={p.countries ?? []} session={session} onAllSessions={() => setSession(null)} lang={lang} />
          ) : null}
          {view === "errors" ? <Errors customerId={customerId} days={sinceDays} /> : null}
          <p className="ma-help ma-section-gap">{t("يفتح التسجيل في PostHog ويحتاج إلى حساب عليه. تُحفظ التسجيلات 30 يومًا.", "Recordings open in PostHog and need a PostHog login. They are kept for 30 days.")}</p>
        </>
      ) : null}
    </Card>
  );
}

function More({ query }: { query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown } }) {
  const t = useT();
  if (!query.hasNextPage) return null;
  return <div className="ma-section-gap"><Button sm label={t("عرض المزيد", "Show more")} disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()} /></div>;
}

function useDown() {
  const t = useT();
  return (pages: { available: boolean }[] | undefined) =>
    pages?.some((page) => !page.available) ? new Error(t("تعذر الوصول إلى PostHog الآن. حاول بعد قليل.", "PostHog can't be reached right now. Try again in a moment.")) : null;
}

type DeviceName = (value: string | null | undefined) => string | null | undefined;

function Sessions({ customerId, days, device, onEvents }: { customerId: string; days: number; device: DeviceName; onEvents: (row: PostHogCustomerSession) => void }) {
  const t = useT();
  const lang = useLang();
  const down = useDown();
  const list = useInfiniteQuery({
    queryKey: customerPosthogKeys.sessions(customerId, days),
    queryFn: ({ pageParam }) => customerPosthogSessions(customerId, { days, ...pageParam }),
    initialPageParam: firstPage,
    getNextPageParam: (last) => last.next,
    staleTime: 60_000,
  });
  const problems = (row: PostHogCustomerSession) =>
    [
      row.errors ? t(`أخطاء الصفحة: ${row.errors}`, `Page errors: ${row.errors}`) : null,
      row.console_errors ? t(`أخطاء وحدة التحكم: ${row.console_errors}`, `Console errors: ${row.console_errors}`) : null,
      row.rage_clicks ? t(`نقر متكرر بغضب: ${row.rage_clicks}`, `Rage clicks: ${row.rage_clicks}`) : null,
    ].filter(Boolean).join(" · ");
  const columns: Column<PostHogCustomerSession>[] = [
    { key: "started_at", header: t("البداية", "Started"), exportKind: "datetime", exportValue: (row) => dateValue(row.started_at), cell: (row) => <span className="ma-num">{formatDateTime(row.started_at)}</span> },
    { key: "duration", header: t("المدة", "Length"), exportKind: "number", exportValue: (row) => row.duration_seconds, cell: (row) => <span className="ma-num">{formatDurationSeconds(row.duration_seconds)}</span> },
    { key: "pages", header: t("الصفحات", "Pages"), align: "end", exportKind: "number", exportValue: (row) => row.pages, cell: (row) => <span className="ma-num">{formatNumber(row.pages)}</span> },
    { key: "where", header: t("المكان والجهاز", "Place and device"), exportValue: (row) => join(row.country, row.city, row.device, row.os, row.browser), cell: (row) => <><bdi>{join(countryName(row.country_code, row.country, lang), row.city)}</bdi><div className="ma-cell-sub"><bdi>{join(device(row.device), row.os, row.browser)}</bdi></div></> },
    { key: "problems", header: t("مشكلات", "Problems"), exportValue: problems, cell: (row) => problems(row) || <span className="ma-cell-sub">{t("لا مشكلات", "None")}</span> },
    { key: "events", header: t("الأحداث", "Events"), exportable: false, cell: (row) => <Button sm label={t("عرض", "Show")} aria-label={t(`عرض أحداث جلسة ${formatDateTime(row.started_at)}`, `Show the events of ${formatDateTime(row.started_at)}`)} onClick={() => onEvents(row)} /> },
    { key: "recording", header: t("التسجيل", "Recording"), exportValue: (row) => row.recording_url, cell: (row) => <RecordingLink url={row.recording_url} /> },
  ];
  return (
    <>
      <DataTable columns={columns} rows={list.data?.pages.flatMap((page) => page.items) ?? []} loading={list.isLoading} error={list.error ?? down(list.data?.pages)} empty={t("لا جلسات في هذه المدة.", "No sessions in this range.")} exportConfig={{ filename: `customer-sessions-${customerId.slice(0, 8)}`, title: t("جلسات العميل", "Customer sessions") }} />
      <More query={list} />
    </>
  );
}

function Events({ customerId, days, device, countries, session, onAllSessions, lang }: { customerId: string; days: number; device: DeviceName; countries: { code: string; name: string }[]; session: PostHogCustomerSession | null; onAllSessions: () => void; lang: "ar" | "en" }) {
  const t = useT();
  const down = useDown();
  const [name, setName] = useState(ALL);
  const [country, setCountry] = useState(ALL);
  const [deviceType, setDeviceType] = useState(ALL);
  const [period, setPeriod] = useState<DateRangeValue>(null);
  const [text, setText] = useState("");
  const [page, setPage] = useState("");
  const pick = (value: string) => (value === ALL ? undefined : value);
  // An older session stays reachable even when the chosen range is shorter than its age.
  const filters = { event: pick(name), country: pick(country), device: pick(deviceType), page: page || undefined, session_id: session?.session_id, days: session ? 365 : days, ...riyadhBounds(period) };
  const list = useInfiniteQuery({
    queryKey: customerPosthogKeys.events(customerId, filters),
    queryFn: ({ pageParam }) => customerPosthogEvents(customerId, { ...filters, ...pageParam }),
    initialPageParam: firstPage,
    getNextPageParam: (last) => last.next,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
  const names = list.data?.pages[0]?.event_names ?? [];
  const columns: Column<PostHogCustomerEvent>[] = [
    { key: "timestamp", header: t("الوقت", "Time"), exportKind: "datetime", exportValue: (row) => dateValue(row.timestamp), cell: (row) => <span className="ma-num">{formatDateTime(row.timestamp)}</span> },
    { key: "name", header: t("الحدث", "Event"), exportValue: (row) => eventName(row.name, lang), cell: (row) => <>{eventName(row.name, lang)}{row.agent || row.status ? <div className="ma-cell-sub"><bdi>{join(row.agent, row.status)}</bdi></div> : null}</> },
    { key: "page", header: t("الصفحة", "Page"), exportValue: (row) => row.page, cell: (row) => <bdi dir="ltr">{row.page ?? "—"}</bdi> },
    { key: "product", header: t("المنتج", "Product"), exportValue: (row) => row.product, cell: (row) => <bdi>{row.product ?? "—"}</bdi> },
    { key: "device", header: t("الجهاز", "Device"), exportValue: (row) => join(row.country_code, row.device, row.os, row.browser), cell: (row) => <bdi>{join(row.country_code, device(row.device), row.os, row.browser)}</bdi> },
  ];
  return (
    <>
      <div className="ma-toolbar">
        <SearchBox label={t("بحث في الصفحات", "Search pages")} placeholder={t("جزء من رابط الصفحة…", "Part of the page address…")} value={text} onChange={(value) => { setText(value); if (!value) setPage(""); }} onSubmit={(value) => setPage(value.trim())} />
        <SelectField label={t("الحدث", "Event")} value={name} onChange={setName} options={[{ value: ALL, label: t("كل الأحداث", "All events") }, ...[...new Set([...names, ...(name === ALL ? [] : [name])])].map((value) => ({ value, label: eventName(value, lang) }))]} />
        {countries.length > 1 ? <SelectField label={t("الدولة", "Country")} value={country} onChange={setCountry} options={[{ value: ALL, label: t("كل الدول", "All countries") }, ...countries.map((item) => ({ value: item.code, label: countryName(item.code, item.name, lang) }))]} /> : null}
        <SelectField label={t("الجهاز", "Device")} value={deviceType} onChange={setDeviceType} options={[{ value: ALL, label: t("كل الأجهزة", "All devices") }, ...DEVICES.map(([value, ar, en]) => ({ value, label: t(ar, en) }))]} />
        {session ? (
          <Button sm icon="x" label={t(`جلسة ${formatDateTime(session.started_at)}`, `Session of ${formatDateTime(session.started_at)}`)} aria-label={t("عرض كل الجلسات", "Show every session")} onClick={onAllSessions} />
        ) : (
          <DateRangePicker value={period} onChange={setPeriod} />
        )}
      </div>
      <DataTable columns={columns} rows={list.data?.pages.flatMap((item) => item.items) ?? []} loading={list.isLoading} error={list.error ?? down(list.data?.pages)} empty={t("لا أحداث بهذه الفلاتر.", "No events match these filters.")} exportConfig={{ filename: `customer-events-${customerId.slice(0, 8)}`, title: t("أحداث العميل", "Customer events") }} />
      <More query={list} />
    </>
  );
}

function Errors({ customerId, days }: { customerId: string; days: number }) {
  const t = useT();
  const down = useDown();
  const list = useQuery(customerPosthogQueries.errors(customerId, days));
  const columns: Column<PostHogCustomerError>[] = [
    { key: "message", header: t("الخطأ", "Error"), exportValue: (row) => `${row.type}: ${row.message}`, cell: (row) => <><bdi dir="ltr">{row.message || row.type}</bdi><div className="ma-cell-sub"><bdi dir="ltr">{row.type}</bdi></div></> },
    { key: "page", header: t("الصفحة", "Page"), exportValue: (row) => row.page, cell: (row) => <bdi dir="ltr">{row.page ?? "—"}</bdi> },
    { key: "seen", header: t("المرات", "Times"), align: "end", exportKind: "number", exportValue: (row) => row.seen, cell: (row) => <span className="ma-num">{formatNumber(row.seen)}</span> },
    { key: "sessions", header: t("الجلسات", "Sessions"), align: "end", exportKind: "number", exportValue: (row) => row.sessions, cell: (row) => <span className="ma-num">{formatNumber(row.sessions)}</span> },
    { key: "last_seen", header: t("آخر مرة", "Last time"), exportKind: "datetime", exportValue: (row) => dateValue(row.last_seen), cell: (row) => <span className="ma-num">{formatDateTime(row.last_seen)}</span> },
    { key: "recording", header: t("التسجيل", "Recording"), exportValue: (row) => row.recording_url, cell: (row) => <RecordingLink url={row.recording_url} /> },
  ];
  return <DataTable columns={columns} rows={list.data?.items ?? []} loading={list.isLoading} error={list.error ?? down(list.data ? [list.data] : undefined)} empty={t("لا أخطاء في هذه المدة.", "No errors in this range.")} exportConfig={{ filename: `customer-errors-${customerId.slice(0, 8)}`, title: t("أخطاء العميل", "Customer errors") }} />;
}
