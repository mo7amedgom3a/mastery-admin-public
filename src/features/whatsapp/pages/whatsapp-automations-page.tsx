import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { emailQueries, whatsappQueries, type WaAutomation } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Badge, Button, Card, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { SelectField } from "@/components/ui/select";
import { WhatsappLinkEditor } from "@/features/whatsapp/components/link-editor";

type Filter = "all" | "on" | "off" | "admin";

/** Every automatic message, e-mail and WhatsApp side by side. */
export function WhatsappAutomationsPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const automations = useQuery(whatsappQueries.automations());
  const types = useQuery({ ...emailQueries.types(), enabled: useCan("emails.read") });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const openKey = params.get("open");
  const setOpen = (key: string | null) => setParams(key ? { open: key } : {}, { replace: true });

  const groups = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const found = new Map<string, WaAutomation[]>();
    for (const row of automations.data?.items ?? []) {
      const on = Boolean(row.link?.enabled);
      if (filter === "on" && !on) continue;
      if (filter === "off" && on) continue;
      if (filter === "admin" && row.audience !== "admin") continue;
      if (needle && !row.title.toLowerCase().includes(needle) && !row.type_key.includes(needle)) continue;
      found.set(row.group, [...(found.get(row.group) ?? []), row]);
    }
    return [...found.entries()];
  }, [automations.data, search, filter]);

  const columns: Column<WaAutomation>[] = [
    {
      key: "title", header: t("الرسالة", "Message"), sortValue: (row) => row.title,
      cell: (row) => (
        <div className="ma-em-type">
          <button type="button" className="ma-link" onClick={() => setOpen(row.type_key)}>{row.title}</button>
          <small>{row.audience === "admin" ? t("للفريق", "To staff") : t("للعميل", "To customers")}</small>
        </div>
      ),
    },
    { key: "email", header: t("البريد", "E-mail"), cell: (row) => <Badge def={row.email_enabled ? { label: { ar: "تعمل", en: "On" }, tone: "success" } : { label: { ar: "موقوفة", en: "Off" }, tone: "neutral" }} />, exportValue: (row) => row.email_enabled },
    {
      key: "whatsapp", header: t("واتساب", "WhatsApp"), sortValue: (row) => Number(Boolean(row.link?.enabled)),
      cell: (row) => (
        <div className="ma-em-type">
          <div className="ma-em-chips">
            <Badge def={row.link?.enabled ? { label: { ar: "تعمل", en: "On" }, tone: "success" } : { label: { ar: "لا تُرسل", en: "Off" }, tone: "neutral" }} />
            {row.link?.enabled && row.link.problem ? <Badge def={{ label: { ar: "القالب غير متاح", en: "Template unavailable" }, tone: "danger" }} /> : null}
            {row.link?.enabled && row.link.opt_in ? <Badge def={{ label: { ar: "للموافقين فقط", en: "Opted in only" }, tone: "info" }} /> : null}
          </div>
          {row.link ? <small dir="ltr">{row.link.template_name}</small> : null}
        </div>
      ),
    },
    {
      key: "week", header: t("واتساب آخر 7 أيام", "WhatsApp, last 7 days"),
      cell: (row) => {
        const week = row.last_7_days;
        const sent = (week.sent ?? 0) + (week.delivered ?? 0) + (week.read ?? 0);
        return (
          <span className="ma-em-stat">
            {t(`${formatNumber(sent)} أُرسلت`, `${formatNumber(sent)} sent`)}
            {week.failed ? t(` · ${formatNumber(week.failed)} فشلت`, ` · ${formatNumber(week.failed)} failed`) : ""}
            {week.skipped ? t(` · ${formatNumber(week.skipped)} لم تُرسل`, ` · ${formatNumber(week.skipped)} not sent`) : ""}
          </span>
        );
      },
    },
    { key: "open", header: "", exportable: false, cell: (row) => <Button sm label={row.link ? t("تعديل", "Edit") : t("اختيار قالب", "Choose template")} aria-label={`${row.title}: ${row.link ? t("تعديل", "Edit") : t("اختيار قالب", "Choose template")}`} onClick={() => setOpen(row.type_key)} /> },
  ];

  const opened = automations.data?.items.find((row) => row.type_key === openKey);
  const label = (group: string) => (group === "rules" ? t("قواعد الإرسال", "Sending rules") : types.data?.groups[group] ?? GROUPS[group]?.[t("ar", "en") as "ar" | "en"] ?? group);
  return (
    <>
      <PageHead
        title={t("الرسائل التلقائية على واتساب", "Automatic WhatsApp messages")}
        sub={t("اختر قالبًا معتمدًا لأي رسالة تلقائية، فتصل على واتساب مع البريد وفي نفس الوقت.", "Choose an approved template for any automatic message, and it arrives on WhatsApp together with the e-mail.")}
      />
      <div className="ma-em-row" style={{ marginBlockEnd: "var(--space-4)" }}>
        <input className="ma-input" type="search" style={{ maxWidth: 320 }} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("ابحث باسم الرسالة…", "Search messages…")} aria-label={t("بحث", "Search")} />
        <SelectField<Filter> label={t("عرض", "Show")} value={filter} onChange={setFilter}
          options={[{ value: "all", label: t("كل الرسائل", "All messages") }, { value: "on", label: t("تعمل على واتساب", "On for WhatsApp") }, { value: "off", label: t("لا تُرسل على واتساب", "Off for WhatsApp") }, { value: "admin", label: t("رسائل الفريق", "Staff messages") }]} />
      </div>
      {automations.isLoading ? <Loading /> : null}
      <ErrorAlert error={automations.error} />
      {groups.map(([group, rows]) => (
        <div className="ma-em-group" key={group}>
          <Card title={label(group)} flush><DataTable columns={columns} rows={rows} exportConfig={false} showColumnToggle={false} /></Card>
        </div>
      ))}
      {automations.data && !groups.length ? <p className="ma-em-stat">{t("لا نتائج.", "No matches.")}</p> : null}
      {openKey ? (
        <Modal open onOpenChange={(next) => (next ? null : setOpen(null))} size="lg" title={opened?.title ?? t("رسالة واتساب", "WhatsApp message")}
          footer={<>{opened ? <Button href={opened.rule_id ? `/emails/rules/${opened.rule_id}` : `/emails/types/${opened.type_key}`} label={t("رسالة البريد", "The e-mail")} /> : null}<Button kind="ghost" label={t("إغلاق", "Close")} onClick={() => setOpen(null)} /></>}>
          <WhatsappLinkEditor typeKey={openKey} />
        </Modal>
      ) : null}
    </>
  );
}

/** For staff without the e-mail scope, whose list of names comes with the e-mail types. */
const GROUPS: Record<string, { ar: string; en: string }> = {
  orders: { ar: "الطلبات والاشتراكات", en: "Orders & subscriptions" },
  support: { ar: "الدعم", en: "Support" },
  learning: { ar: "التعلّم", en: "Learning" },
};
