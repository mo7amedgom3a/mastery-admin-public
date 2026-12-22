import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { emailKeys, emailQueries, saveEmailTypeSettings, type EmailCategory, type EmailTypeRow } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, Card, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { CATEGORY_TONE, studioError } from "@/features/emails/lib";

/**
 * Email studio home: every e-mail the platform sends, grouped by area. Each row shows its switch, how many
 * versions are live, and the last 7 days of sends. Turning a type off stops it for every customer (security
 * e-mails can't be turned off).
 */
export function EmailTypesPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const canPublish = useCan("emails.publish");
  const types = useQuery(emailQueries.types());
  const [category, setCategory] = useState<"all" | EmailCategory>("all");
  const [search, setSearch] = useState("");
  const [pendingOff, setPendingOff] = useState<EmailTypeRow | null>(null);

  const toggle = useMutation({
    mutationFn: (row: EmailTypeRow) => saveEmailTypeSettings(row.key, { enabled: !row.enabled, rotation: row.rotation }),
    onSuccess: (_, row) => {
      toast.success(row.enabled ? t("أُوقف النوع", "Type turned off") : t("شُغّل النوع", "Type turned on"), row.title);
      setPendingOff(null);
      void queryClient.invalidateQueries({ queryKey: emailKeys.all });
    },
    onError: (error) => toast.error(t("تعذّر الحفظ", "Couldn't save"), studioError(error)?.message),
  });

  const groups = useMemo(() => {
    const data = types.data;
    if (!data) return [];
    const needle = search.trim().toLowerCase();
    const rows = data.items.filter(
      (row) =>
        (category === "all" || row.category === category) &&
        (!needle || row.title.toLowerCase().includes(needle) || row.key.includes(needle) || row.description.toLowerCase().includes(needle)),
    );
    const byGroup = new Map<string, EmailTypeRow[]>();
    for (const row of rows) byGroup.set(row.group, [...(byGroup.get(row.group) ?? []), row]);
    return [...byGroup.entries()].map(([group, items]) => ({ group, label: data.groups[group] ?? group, items }));
  }, [types.data, category, search]);

  const columns: Column<EmailTypeRow>[] = [
    {
      key: "title",
      header: t("الرسالة", "E-mail"),
      cell: (row) => (
        <div className="ma-em-type">
          <AppLink to={`/emails/types/${row.key}`}>{row.title}</AppLink>
          <small>{row.description}</small>
        </div>
      ),
      sortValue: (row) => row.title,
    },
    {
      key: "tags",
      header: t("النوع", "Kind"),
      cell: (row) => (
        <div className="ma-em-chips">
          <Badge def={{ label: { ar: row.category_label, en: row.category }, tone: CATEGORY_TONE[row.category] }} />
          <Badge def={{ label: { ar: row.audience_label, en: row.audience }, tone: "neutral" }} />
          {row.locked ? <Badge def={{ label: { ar: "لا تُوقف", en: "Always on" }, tone: "neutral" }} /> : null}
          {row.rotating ? <Badge def={{ label: { ar: "نصوص متناوبة", en: "Rotating copy" }, tone: "info" }} /> : null}
        </div>
      ),
      exportValue: (row) => row.category,
    },
    {
      key: "versions",
      header: t("النسخ", "Versions"),
      cell: (row) => (
        <span className="ma-em-stat">
          {t(`${formatNumber(row.templates.active ?? 0)} فعّالة`, `${formatNumber(row.templates.active ?? 0)} active`)}
          {row.templates.draft ? t(` · ${formatNumber(row.templates.draft)} مسودة`, ` · ${formatNumber(row.templates.draft)} draft`) : ""}
        </span>
      ),
      sortValue: (row) => row.templates.active ?? 0,
    },
    {
      key: "stats",
      header: t("آخر 7 أيام", "Last 7 days"),
      cell: (row) => (
        <span className="ma-em-stat">
          {t(`${formatNumber(row.stats_7d.sent ?? 0)} أُرسلت`, `${formatNumber(row.stats_7d.sent ?? 0)} sent`)}
          {row.stats_7d.suppressed ? t(` · ${formatNumber(row.stats_7d.suppressed)} أُوقفت`, ` · ${formatNumber(row.stats_7d.suppressed)} suppressed`) : ""}
          {row.stats_7d.failed ? t(` · ${formatNumber(row.stats_7d.failed)} فشلت`, ` · ${formatNumber(row.stats_7d.failed)} failed`) : ""}
        </span>
      ),
      sortValue: (row) => row.stats_7d.sent ?? 0,
    },
    {
      key: "last",
      header: t("آخر إرسال", "Last sent"),
      cell: (row) => <span className="ma-em-stat">{row.last_sent_at ? formatDateTime(row.last_sent_at) : "—"}</span>,
      sortValue: (row) => row.last_sent_at ?? "",
    },
    {
      key: "enabled",
      header: t("تعمل", "On"),
      cell: (row) => {
        const disabled = !canPublish || (row.locked && row.enabled) || toggle.isPending;
        return (
          <label className="ma-em-switch" aria-disabled={disabled}>
            <Checkbox
              checked={row.enabled}
              disabled={disabled}
              aria-label={t(`تشغيل ${row.title}`, `${row.title} on`)}
              onCheckedChange={() => (row.enabled ? setPendingOff(row) : toggle.mutate(row))}
            />
            {row.enabled ? t("تعمل", "On") : t("موقوفة", "Off")}
          </label>
        );
      },
      exportValue: (row) => row.enabled,
    },
  ];

  const categories = types.data?.categories;

  return (
    <>
      <PageHead
        title={t("أنواع الرسائل", "E-mail types")}
        sub={t(
          "كل رسالة يرسلها الموقع: عدّل نصها وتصميمها، أو أوقفها، ثم تابع ما أُرسل في السجل.",
          "Every e-mail the site sends: edit its copy and design, or turn it off, then follow what was sent in the log.",
        )}
        actions={
          <>
            <Button icon="layers" href="/emails/layouts" label={t("التصاميم", "Layouts")} />
            <Button icon="history" href="/emails/log" label={t("سجل الإرسال", "Sent log")} />
          </>
        }
      />
      <div className="ma-em-row" style={{ marginBlockEnd: "var(--space-4)" }}>
        <input
          className="ma-input"
          type="search"
          style={{ maxWidth: 320 }}
          placeholder={t("ابحث باسم الرسالة…", "Search e-mails…")}
          aria-label={t("بحث", "Search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <SelectField
          label={t("الفئة", "Category")}
          value={category}
          onChange={setCategory}
          options={[
            { value: "all" as const, label: t("كل الفئات", "All categories") },
            ...(categories ? (Object.entries(categories) as [EmailCategory, string][]).map(([value, label]) => ({ value, label })) : []),
          ]}
        />
      </div>
      {types.isLoading ? <Loading /> : null}
      <ErrorAlert error={types.error} />
      {groups.map(({ group, label, items }) => (
        <div className="ma-em-group" key={group}>
          <Card title={label} flush>
            <DataTable columns={columns} rows={items} exportConfig={false} showColumnToggle={false} />
          </Card>
        </div>
      ))}
      {types.data && groups.length === 0 ? <p className="ma-em-stat">{t("لا نتائج.", "No matches.")}</p> : null}

      <ConfirmModal
        open={pendingOff !== null}
        onOpenChange={(open) => (open ? null : setPendingOff(null))}
        title={t("إيقاف هذه الرسالة؟", "Turn this e-mail off?")}
        message={pendingOff?.title ?? ""}
        description={t(
          "لن تُرسل لأي عميل حتى تعيد تشغيلها. تُسجَّل كل محاولة في السجل بحالة «أُوقفت».",
          "No customer gets it until you turn it back on. Each skipped send shows in the log as “Suppressed”.",
        )}
        confirmLabel={t("إيقاف", "Turn off")}
        tone="warning"
        loading={toggle.isPending}
        onConfirm={() => pendingOff && toggle.mutate(pendingOff)}
      />
    </>
  );
}
