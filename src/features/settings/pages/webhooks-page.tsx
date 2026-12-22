import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  createWebhookSubscription,
  deleteWebhookSubscription,
  replayInboundEvent,
  retryWebhookQueueItem,
  rotateWebhookSecret,
  testWebhookSubscription,
  updateWebhookSubscription,
  webhookKeys,
  webhookQueries,
  type InboundEvent,
  type InboundEventsParams,
  type WebhookDelivery,
  type WebhookQueueItem,
  type WebhookReceiver,
  type WebhookSubscription,
  type WebhookSubscriptionWithSecret,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Badge, Button, Card, Dl, ErrorAlert, Field, Loading, PageHead, type BadgeDef } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

const ACTIVE: BadgeDef = { label: { ar: "فعّال", en: "Active" }, tone: "success" };
const PAUSED: BadgeDef = { label: { ar: "موقوف", en: "Paused" }, tone: "neutral" };
const SECRET_SET: BadgeDef = { label: { ar: "السر مضبوط", en: "Secret set" }, tone: "success" };
const SECRET_MISSING: BadgeDef = { label: { ar: "السر غير مضبوط", en: "No secret" }, tone: "warning" };

const DELIVERY_STATUS: Record<string, BadgeDef> = {
  done: { label: { ar: "تم", en: "Delivered" }, tone: "success" },
  failed: { label: { ar: "فشل", en: "Failed" }, tone: "danger" },
};

const QUEUE_STATUS: Record<string, BadgeDef> = {
  pending: { label: { ar: "بانتظار الإرسال", en: "Pending" }, tone: "info" },
  done: { label: { ar: "أُرسل", en: "Done" }, tone: "success" },
  dead: { label: { ar: "متوقف", en: "Dead" }, tone: "danger" },
};

const INBOUND_STATUS: Record<string, BadgeDef> = {
  received: { label: { ar: "مستلم", en: "Received" }, tone: "info" },
  processing: { label: { ar: "قيد المعالجة", en: "Processing" }, tone: "warning" },
  processed: { label: { ar: "تمت المعالجة", en: "Processed" }, tone: "success" },
  failed: { label: { ar: "فشل", en: "Failed" }, tone: "danger" },
};

function CopySecret({ value }: { value: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="ma-field" style={{ gap: 4 }}>
      <div className="ma-cell-flex" style={{ justifyContent: "space-between", gap: 8 }}>
        <span className="ma-label">{t("سر التوقيع", "Signing secret")}</span>
        <Button
          sm
          kind="ghost"
          icon={copied ? "check" : "copy"}
          label={copied ? t("تم النسخ", "Copied") : t("نسخ", "Copy")}
          onClick={() => {
            void navigator.clipboard?.writeText(value);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          }}
        />
      </div>
      <pre dir="ltr" style={{ margin: 0, fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-all", background: "var(--fill-soft)", padding: "var(--space-2)", borderRadius: "var(--radius-control)" }}>{value}</pre>
    </div>
  );
}

type Draft = { id: string | null; name: string; url: string; events: string[]; active: boolean };

const EMPTY_DRAFT: Draft = { id: null, name: "", url: "https://", events: ["*"], active: true };

/**
 * Settings → Webhooks: outbound subscriptions (signed POSTs of domain events to partner URLs) with their
 * delivery log and event queue, and the inbound receivers with the events they stored.
 *
 * A signing secret is shown once (create, rotate). Receiver secrets are never shown: only whether each
 * is set. Replay is offered only for events the API marks replayable (never refunds or payouts).
 */
export function WebhooksPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const canSeeOutbound = useCan("webhooks.outbound");
  const canManage = useCan("webhooks.manage");
  const canReplay = useCan("integrations.manage");
  const [tab, setTab] = useState<"outbound" | "inbound">(canSeeOutbound ? "outbound" : "inbound");

  const catalog = useQuery({ ...webhookQueries.events(), enabled: canSeeOutbound });
  const subscriptions = useQuery({ ...webhookQueries.subscriptions(), enabled: canSeeOutbound && tab === "outbound" });
  const [deliveryFilter, setDeliveryFilter] = useState("");
  const deliveries = useQuery({
    ...webhookQueries.deliveries({ subscription_id: deliveryFilter || undefined, limit: 100 }),
    enabled: canSeeOutbound && tab === "outbound",
  });
  const queue = useQuery({ ...webhookQueries.queue({ limit: 50 }), enabled: tab === "outbound" });
  const receivers = useQuery({ ...webhookQueries.receivers(), enabled: tab === "inbound" });
  const [inboundParams, setInboundParams] = useState<InboundEventsParams>({ limit: 30, offset: 0 });
  const inbound = useQuery({ ...webhookQueries.inbound(inboundParams), enabled: tab === "inbound" });

  const [draft, setDraft] = useState<Draft | null>(null);
  const [secret, setSecret] = useState<WebhookSubscriptionWithSecret | null>(null);
  const [rotating, setRotating] = useState<WebhookSubscription | null>(null);
  const [deleting, setDeleting] = useState<WebhookSubscription | null>(null);
  const [replaying, setReplaying] = useState<InboundEvent | null>(null);
  const [viewing, setViewing] = useState<string>("");
  const detail = useQuery(webhookQueries.inboundEvent(viewing));

  const refresh = () => queryClient.invalidateQueries({ queryKey: webhookKeys.all });

  const save = useMutation({
    mutationFn: (value: Draft) => {
      const body = { name: value.name.trim(), url: value.url.trim(), events: value.events, active: value.active };
      return value.id ? updateWebhookSubscription(value.id, body) : createWebhookSubscription(body);
    },
    onSuccess: (result) => {
      setDraft(null);
      if ("signing_secret" in result) setSecret(result as WebhookSubscriptionWithSecret);
      else toast.success(t("حُفظ الاشتراك", "Subscription saved"));
      void refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: (row: WebhookSubscription) => updateWebhookSubscription(row.subscription_id, { active: !row.active }),
    onSuccess: (row) => {
      toast.success(row.active ? t("استؤنف الإرسال", "Sending resumed") : t("أُوقف الإرسال", "Sending paused"));
      void refresh();
    },
  });
  const test = useMutation({
    mutationFn: (row: WebhookSubscription) => testWebhookSubscription(row.subscription_id),
    onSuccess: (result) => {
      if (result.ok) toast.success(t(`استجاب المستقبل ${result.response_status}`, `Receiver answered ${result.response_status}`));
      else toast.error(t(`فشل الاختبار: ${result.response_status ?? result.error}`, `Test failed: ${result.response_status ?? result.error}`));
      void refresh();
    },
  });
  const rotate = useMutation({
    mutationFn: (row: WebhookSubscription) => rotateWebhookSecret(row.subscription_id),
    onSuccess: (result) => {
      setRotating(null);
      setSecret(result);
      void refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (row: WebhookSubscription) => deleteWebhookSubscription(row.subscription_id),
    onSuccess: () => {
      setDeleting(null);
      toast.success(t("حُذف الاشتراك", "Subscription deleted"));
      void refresh();
    },
  });
  const retry = useMutation({
    mutationFn: (row: WebhookQueueItem) => retryWebhookQueueItem(row.event_id),
    onSuccess: () => {
      toast.success(t("أُعيد الحدث إلى الطابور", "Event queued again"));
      void refresh();
    },
  });
  const replay = useMutation({
    mutationFn: (row: InboundEvent) => replayInboundEvent(row.webhook_id),
    onSuccess: () => {
      setReplaying(null);
      toast.success(t("أُعيدت معالجة الحدث", "Event replayed"));
      void refresh();
    },
  });

  const subscriptionName = (id: string) =>
    subscriptions.data?.find((row) => row.subscription_id === id)?.name ?? id.slice(0, 8);
  const eventOptions = catalog.data?.events ?? [];

  const subscriptionColumns: Column<WebhookSubscription>[] = [
    {
      key: "name",
      header: t("الاسم", "Name"),
      exportValue: (row) => row.name,
      cell: (row) => (
        <span>
          <span className="ma-cell-main">{row.name}</span>
          <span className="ma-cell-sub" dir="ltr"><bdi>{row.url}</bdi></span>
        </span>
      ),
    },
    {
      key: "events",
      header: t("الأحداث", "Events"),
      exportValue: (row) => row.events.join(", "),
      cell: (row) => (
        <span className="ma-cell-flex" style={{ gap: 4, flexWrap: "wrap" }}>
          {row.events.map((event) => (
            <Badge key={event} def={{ label: event === "*" ? { ar: "كل الأحداث", en: "All events" } : { ar: event, en: event }, tone: "neutral" }} />
          ))}
        </span>
      ),
    },
    { key: "active", header: t("الحالة", "Status"), exportValue: (row) => (row.active ? "active" : "paused"), cell: (row) => <Badge def={row.active ? ACTIVE : PAUSED} /> },
    { key: "secret_version", header: t("إصدار السر", "Secret version"), exportValue: (row) => row.secret_version, cell: (row) => <bdi>v{row.secret_version}</bdi> },
    {
      key: "updated",
      header: t("آخر تعديل", "Updated"),
      exportKind: "datetime",
      exportValue: (row) => row.updated_at ?? null,
      cell: (row) => (row.updated_at ? formatDateTime(row.updated_at) : "—"),
    },
    {
      key: "actions",
      header: "",
      exportable: false,
      align: "end",
      cell: (row) => (canManage ? (
        <span className="ma-cell-flex" style={{ gap: 4, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <Button sm kind="ghost" label={t("اختبار", "Test")} disabled={test.isPending} onClick={() => test.mutate(row)} />
          <Button sm kind="ghost" label={t("تعديل", "Edit")} onClick={() => setDraft({ id: row.subscription_id, name: row.name, url: row.url, events: row.events, active: row.active })} />
          <Button sm kind="ghost" label={row.active ? t("إيقاف", "Pause") : t("استئناف", "Resume")} disabled={toggle.isPending} onClick={() => toggle.mutate(row)} />
          <Button sm kind="ghost" label={t("تدوير السر", "Rotate secret")} onClick={() => setRotating(row)} />
          <Button sm kind="ghost" label={t("حذف", "Delete")} onClick={() => setDeleting(row)} />
        </span>
      ) : null),
    },
  ];

  const deliveryColumns: Column<WebhookDelivery>[] = [
    {
      key: "event",
      header: t("الحدث", "Event"),
      exportValue: (row) => row.event_name,
      cell: (row) => (
        <span>
          <span className="ma-cell-main"><bdi>{row.event_name}</bdi></span>
          <span className="ma-cell-sub" dir="ltr"><bdi>{row.event_key}</bdi></span>
        </span>
      ),
    },
    { key: "subscription", header: t("الاشتراك", "Subscription"), exportValue: (row) => subscriptionName(row.subscription_id), cell: (row) => subscriptionName(row.subscription_id) },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <Badge def={DELIVERY_STATUS[row.status]} /> },
    { key: "attempts", header: t("المحاولات", "Attempts"), exportKind: "number", exportValue: (row) => row.attempts, cell: (row) => row.attempts },
    {
      key: "response",
      header: t("الاستجابة", "Response"),
      exportValue: (row) => row.response_status ?? row.error ?? "",
      cell: (row) => (
        <span>
          <bdi>{row.response_status ?? "—"}</bdi>
          {row.duration_ms != null ? <span className="ma-cell-sub">{row.duration_ms} ms</span> : null}
          {row.error ? <span className="ma-cell-sub" dir="ltr"><bdi>{row.error.slice(0, 120)}</bdi></span> : null}
        </span>
      ),
    },
    { key: "updated", header: t("الوقت", "When"), exportKind: "datetime", exportValue: (row) => row.updated_at, cell: (row) => formatDateTime(row.updated_at) },
  ];

  const queueColumns: Column<WebhookQueueItem>[] = [
    {
      key: "event",
      header: t("الحدث", "Event"),
      exportValue: (row) => row.event_name,
      cell: (row) => (
        <span>
          <span className="ma-cell-main"><bdi>{row.event_name}</bdi></span>
          <span className="ma-cell-sub" dir="ltr"><bdi>{row.event_key}</bdi></span>
        </span>
      ),
    },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <Badge def={QUEUE_STATUS[row.status]} /> },
    { key: "attempts", header: t("المحاولات", "Attempts"), exportKind: "number", exportValue: (row) => row.attempts, cell: (row) => row.attempts },
    {
      key: "error",
      header: t("آخر خطأ", "Last error"),
      exportValue: (row) => row.last_error ?? "",
      cell: (row) => (row.last_error ? <span className="ma-cell-sub" dir="ltr"><bdi>{row.last_error.slice(0, 140)}</bdi></span> : "—"),
    },
    { key: "occurred", header: t("وقع في", "Occurred"), exportKind: "datetime", exportValue: (row) => row.occurred_at, cell: (row) => formatDateTime(row.occurred_at) },
    {
      key: "actions",
      header: "",
      exportable: false,
      align: "end",
      cell: (row) => (canReplay && row.status === "dead" ? (
        <Button sm kind="ghost" label={t("إعادة المحاولة", "Retry")} disabled={retry.isPending} onClick={() => retry.mutate(row)} />
      ) : null),
    },
  ];

  const receiverColumns: Column<WebhookReceiver>[] = [
    {
      key: "source",
      header: t("المصدر", "Source"),
      exportValue: (row) => row.source,
      cell: (row) => (
        <span>
          <span className="ma-cell-main"><bdi>{row.source}</bdi></span>
          <span className="ma-cell-sub" dir="ltr"><bdi>{row.path}</bdi></span>
        </span>
      ),
    },
    { key: "purpose", header: t("الغرض", "Purpose"), exportValue: (row) => row.purpose, cell: (row) => <span className="ma-help">{row.purpose}</span> },
    {
      key: "secret",
      header: t("السر", "Secret"),
      exportValue: (row) => (row.secret_set ? "set" : "missing"),
      cell: (row) => (
        <span>
          <Badge def={row.secret_set ? SECRET_SET : SECRET_MISSING} />
          <span className="ma-cell-sub" dir="ltr"><bdi>{row.secret_env.join(", ")}</bdi></span>
        </span>
      ),
    },
    {
      key: "last24",
      header: t("آخر ٢٤ ساعة", "Last 24 h"),
      exportValue: (row) => Object.entries(row.last_24h).map(([key, value]) => `${key}: ${value}`).join(", "),
      cell: (row) => {
        const entries = Object.entries(row.last_24h);
        return entries.length ? (
          <span className="ma-cell-flex" style={{ gap: 4, flexWrap: "wrap" }}>
            {entries.map(([key, value]) => <Badge key={key} def={{ label: { ar: `${INBOUND_STATUS[key]?.label.ar ?? key}: ${value}`, en: `${INBOUND_STATUS[key]?.label.en ?? key}: ${value}` }, tone: INBOUND_STATUS[key]?.tone ?? "neutral" }} />)}
          </span>
        ) : <span className="ma-help">{row.stored ? t("لا شيء", "None") : t("لا يُخزّن", "Not stored")}</span>;
      },
    },
    {
      key: "replay",
      header: t("إعادة المعالجة", "Replay"),
      exportValue: (row) => row.replay_rule,
      cell: (row) => <span className="ma-help">{row.replay_rule}</span>,
    },
  ];

  const inboundColumns: Column<InboundEvent>[] = [
    {
      key: "type",
      header: t("الحدث", "Event"),
      exportValue: (row) => row.event_type,
      cell: (row) => (
        <span>
          <span className="ma-cell-main"><bdi>{row.source} · {row.event_type}</bdi></span>
          <span className="ma-cell-sub" dir="ltr"><bdi>{row.external_event_id}</bdi></span>
        </span>
      ),
    },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <Badge def={INBOUND_STATUS[row.status]} /> },
    { key: "received", header: t("استُلم", "Received"), exportKind: "datetime", exportValue: (row) => row.received_at, cell: (row) => formatDateTime(row.received_at) },
    {
      key: "replayable",
      header: t("قابل لإعادة المعالجة", "Replayable"),
      exportValue: (row) => row.replayable,
      cell: (row) => <span className="ma-help" title={row.replay_reason}>{row.replayable ? t("نعم", "Yes") : t("لا", "No")}</span>,
    },
    {
      key: "actions",
      header: "",
      exportable: false,
      align: "end",
      cell: (row) => (
        <span className="ma-cell-flex" style={{ gap: 4, justifyContent: "flex-end" }}>
          <Button sm kind="ghost" label={t("عرض", "View")} onClick={() => setViewing(row.webhook_id)} />
          {canReplay && row.replayable ? <Button sm kind="ghost" label={t("إعادة المعالجة", "Replay")} onClick={() => setReplaying(row)} /> : null}
        </span>
      ),
    },
  ];

  const page = inbound.data;
  const offset = inboundParams.offset ?? 0;
  const limit = inboundParams.limit ?? 30;

  return (
    <>
      <PageHead
        title={t("الويبهوك", "Webhooks")}
        sub={t(
          "أرسل أحداث المنصة (الطلبات المدفوعة، الاشتراكات، الاستردادات، العملاء، الشهادات، المختبرات) موقّعة إلى أنظمة شركائك، وتابع الويبهوك الواردة من Stripe و Tamara وغيرها.",
          "Send signed platform events (paid orders, subscriptions, refunds, customers, certificates, labs) to partner systems, and watch the webhooks coming in from Stripe, Tamara and others.",
        )}
        actions={tab === "outbound" && canManage ? (
          <Button kind="primary" icon="plus" label={t("اشتراك جديد", "New subscription")} onClick={() => setDraft({ ...EMPTY_DRAFT })} />
        ) : null}
      />

      <div className="ma-cell-flex" style={{ gap: 8, marginBlockEnd: "var(--space-3)" }}>
        {canSeeOutbound ? (
          <Button kind={tab === "outbound" ? "primary" : "ghost"} label={t("الصادر", "Outbound")} onClick={() => setTab("outbound")} />
        ) : null}
        <Button kind={tab === "inbound" ? "primary" : "ghost"} label={t("الوارد", "Inbound")} onClick={() => setTab("inbound")} />
      </div>

      {tab === "outbound" ? (
        <>
          {catalog.data && !catalog.data.enabled ? (
            <Alert kind="warning" title={t("الإرسال الصادر متوقف في هذه البيئة", "Outbound sending is switched off in this environment")}>
              {t("فعّله بالمتغير WEBHOOKS_OUTBOUND_ENABLED=true. الأحداث تنتظر في الطابور.", "Turn it on with WEBHOOKS_OUTBOUND_ENABLED=true. Events wait in the queue.")}
            </Alert>
          ) : null}
          {catalog.data ? (
            <Card title={t("التوقيع", "Signing")}>
              <Dl rows={[
                [t("الترويسات", "Headers"), <bdi key="h" dir="ltr">{catalog.data.headers.join(" · ")}</bdi>],
                [t("التوقيع", "Signature"), <bdi key="s" dir="ltr">{catalog.data.signature}</bdi>],
              ]} />
            </Card>
          ) : null}

          {subscriptions.error ? <ErrorAlert error={subscriptions.error} /> : null}
          {subscriptions.isLoading ? <Loading /> : null}
          {subscriptions.data ? (
            <Card title={t("الاشتراكات", "Subscriptions")} flush>
              <DataTable columns={subscriptionColumns} rows={subscriptions.data} empty={t("لا اشتراكات بعد.", "No subscriptions yet.")} />
            </Card>
          ) : null}

          <Card
            title={t("سجل الإرسال", "Deliveries")}
            flush
            actions={subscriptions.data?.length ? (
              <Field
                id="delivery-filter"
                label={t("الاشتراك", "Subscription")}
                value={deliveryFilter}
                onChange={setDeliveryFilter}
                options={[["", t("الكل", "All")], ...subscriptions.data.map((row) => [row.subscription_id, row.name] as [string, string])]}
              />
            ) : null}
          >
            {deliveries.error ? <ErrorAlert error={deliveries.error} /> : null}
            <DataTable columns={deliveryColumns} rows={deliveries.data ?? []} empty={t("لا إرسال بعد.", "No deliveries yet.")} />
          </Card>

          <Card title={t("طابور الأحداث", "Event queue")} flush>
            {queue.error ? <ErrorAlert error={queue.error} /> : null}
            {queue.data ? (
              <div className="ma-cell-flex" style={{ gap: 6, padding: "var(--space-3)" }}>
                {Object.entries(queue.data.counts).map(([key, value]) => (
                  <Badge key={key} def={{ label: { ar: `${QUEUE_STATUS[key]?.label.ar ?? key}: ${value}`, en: `${QUEUE_STATUS[key]?.label.en ?? key}: ${value}` }, tone: QUEUE_STATUS[key]?.tone ?? "neutral" }} />
                ))}
              </div>
            ) : null}
            <DataTable columns={queueColumns} rows={queue.data?.items ?? []} empty={t("الطابور فارغ.", "The queue is empty.")} />
          </Card>
        </>
      ) : (
        <>
          <Alert kind="info" title={t("أسرار المستقبِلات", "Receiver secrets")}>
            {t(
              "لا تُعرض قيم الأسرار هنا أبدًا. تُضبط في متغيرات البيئة أو خزنة الإعدادات.",
              "Secret values are never shown here. They live in environment variables or the settings vault.",
            )}
          </Alert>
          {receivers.error ? <ErrorAlert error={receivers.error} /> : null}
          {receivers.isLoading ? <Loading /> : null}
          {receivers.data ? (
            <Card title={t("المستقبِلات", "Receivers")} flush>
              <DataTable columns={receiverColumns} rows={receivers.data} empty={t("لا مستقبلات.", "No receivers.")} />
            </Card>
          ) : null}

          <Card
            title={t("الأحداث الواردة", "Received events")}
            flush
            actions={
              <span className="ma-cell-flex" style={{ gap: 8 }}>
                <Field
                  id="inbound-source"
                  label={t("المصدر", "Source")}
                  value={inboundParams.source ?? ""}
                  onChange={(value) => setInboundParams((current) => ({ ...current, source: (value || undefined) as InboundEventsParams["source"], offset: 0 }))}
                  options={[["", t("الكل", "All")], ["stripe", "Stripe"], ["tamara", "Tamara"]]}
                />
                <Field
                  id="inbound-status"
                  label={t("الحالة", "Status")}
                  value={inboundParams.status ?? ""}
                  onChange={(value) => setInboundParams((current) => ({ ...current, status: (value || undefined) as InboundEventsParams["status"], offset: 0 }))}
                  options={[["", t("الكل", "All")], ...Object.entries(INBOUND_STATUS).map(([key, def]) => [key, t(def.label.ar, def.label.en)] as [string, string])]}
                />
              </span>
            }
          >
            {inbound.error ? <ErrorAlert error={inbound.error} /> : null}
            <DataTable columns={inboundColumns} rows={page?.items ?? []} empty={t("لا أحداث.", "No events.")} />
            {page && page.total > limit ? (
              <div className="ma-cell-flex" style={{ gap: 8, justifyContent: "flex-end", padding: "var(--space-3)" }}>
                <span className="ma-help">{offset + 1}–{Math.min(offset + limit, page.total)} / {page.total}</span>
                <Button sm kind="ghost" label={t("السابق", "Previous")} disabled={offset === 0} onClick={() => setInboundParams((current) => ({ ...current, offset: Math.max(0, offset - limit) }))} />
                <Button sm kind="ghost" label={t("التالي", "Next")} disabled={offset + limit >= page.total} onClick={() => setInboundParams((current) => ({ ...current, offset: offset + limit }))} />
              </div>
            ) : null}
          </Card>
        </>
      )}

      <Modal
        open={!!draft}
        onOpenChange={(value) => (value ? null : setDraft(null))}
        title={draft?.id ? t("تعديل الاشتراك", "Edit subscription") : t("اشتراك جديد", "New subscription")}
        description={draft?.id ? undefined : t("يظهر سر التوقيع مرة واحدة بعد الإنشاء.", "The signing secret is shown once, right after creation.")}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setDraft(null)} />
            <Button
              kind="primary"
              label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")}
              disabled={save.isPending || !draft?.name.trim() || !draft?.url.trim().startsWith("http") || !draft?.events.length}
              onClick={() => draft && save.mutate(draft)}
            />
          </>
        }
      >
        {draft ? (
          <>
            <Field id="webhook-name" label={t("الاسم", "Name")} value={draft.name} onChange={(value) => setDraft({ ...draft, name: value })} hint={t("مثل: نظام المحاسبة لدى الشريك", "e.g. Partner accounting system")} />
            <Field id="webhook-url" label={t("عنوان المستقبِل", "Receiver URL")} value={draft.url} onChange={(value) => setDraft({ ...draft, url: value })} dir="ltr" hint={t("https فقط؛ العناوين الخاصة مرفوضة.", "https only; private addresses are refused.")} />
            <fieldset className="ma-field" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
              <legend className="ma-label">{t("الأحداث", "Events")}</legend>
              <label className="ma-check" style={{ gap: 6 }}>
                <input type="checkbox" checked={draft.events.includes("*")} onChange={(event) => setDraft({ ...draft, events: event.target.checked ? ["*"] : [] })} />
                <strong>{t("كل الأحداث (ومنها المستقبلية)", "All events (including future ones)")}</strong>
              </label>
              {eventOptions.map((event) => (
                <label key={event.name} className="ma-check" style={{ gap: 6 }}>
                  <input
                    type="checkbox"
                    disabled={draft.events.includes("*")}
                    checked={draft.events.includes("*") || draft.events.includes(event.name)}
                    onChange={(change) => setDraft({
                      ...draft,
                      events: change.target.checked ? [...draft.events, event.name] : draft.events.filter((name) => name !== event.name),
                    })}
                  />
                  <span>
                    <bdi dir="ltr">{event.name}</bdi>
                    <span className="ma-cell-sub">{event.description}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="ma-check" style={{ gap: 6 }}>
              <input type="checkbox" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} />
              {t("فعّال (يرسل الآن)", "Active (sends now)")}
            </label>
            {save.error ? <ErrorAlert error={save.error} /> : null}
          </>
        ) : null}
      </Modal>

      <Modal
        open={!!secret}
        onOpenChange={(value) => (value ? null : setSecret(null))}
        title={t("انسخ سر التوقيع الآن", "Copy the signing secret now")}
        description={t(
          "لن يظهر مرة أخرى. أعطه لمطوّر الجهة المستقبِلة للتحقق من الترويسة X-Mastery-Signature.",
          "It will not be shown again. Give it to the receiving developer to verify the X-Mastery-Signature header.",
        )}
        footer={<Button kind="primary" label={t("تم", "Done")} onClick={() => setSecret(null)} />}
      >
        {secret ? (
          <>
            <Dl rows={[[t("الاشتراك", "Subscription"), secret.name], [t("إصدار السر", "Secret version"), `v${secret.secret_version}`]]} />
            <CopySecret value={secret.signing_secret} />
          </>
        ) : null}
      </Modal>

      <Modal
        open={!!viewing}
        onOpenChange={(value) => (value ? null : setViewing(""))}
        title={t("الحدث الوارد", "Received event")}
        description={t("الحقول التي تشبه بيانات الدخول مخفية.", "Credential-like fields are masked.")}
        footer={<Button kind="primary" label={t("إغلاق", "Close")} onClick={() => setViewing("")} />}
      >
        {detail.isLoading ? <Loading /> : null}
        {detail.error ? <ErrorAlert error={detail.error} /> : null}
        {detail.data ? (
          <>
            <Dl rows={[
              [t("المصدر", "Source"), detail.data.source],
              [t("النوع", "Type"), <bdi key="t" dir="ltr">{detail.data.event_type}</bdi>],
              [t("الحالة", "Status"), <Badge key="s" def={INBOUND_STATUS[detail.data.status]} />],
              [t("إعادة المعالجة", "Replay"), detail.data.replay_reason],
            ]} />
            {detail.data.personal_data_hidden ? (
              <p className="ma-help" style={{ margin: 0 }} role="note">
                {t(
                  "أُخفيت البيانات الشخصية للعميل في هذا الحدث (الاسم والبريد والهاتف والعنوان) لأن صلاحياتك لا تشمل المدفوعات أو بيانات العملاء.",
                  "The customer's personal data (name, email, phone, address) is hidden in this event because your permissions cover neither payments nor customer data.",
                )}
              </p>
            ) : null}
            <pre dir="ltr" style={{ margin: 0, fontSize: 12, maxHeight: 360, overflow: "auto", background: "var(--fill-soft)", padding: "var(--space-2)", borderRadius: "var(--radius-control)" }}>
              {JSON.stringify(detail.data.payload, null, 2)}
            </pre>
          </>
        ) : null}
      </Modal>

      <ConfirmModal
        open={!!rotating}
        onOpenChange={(value) => (value ? null : setRotating(null))}
        title={t("تدوير سر التوقيع", "Rotate signing secret")}
        message={t(
          `يتوقف السر الحالي لـ«${rotating?.name ?? ""}» فورًا، ويرفض المستقبِل الإرسال حتى يُحدَّث بالسر الجديد.`,
          `The current secret of “${rotating?.name ?? ""}” stops working at once; the receiver rejects deliveries until it has the new one.`,
        )}
        confirmLabel={t("تدوير", "Rotate")}
        tone="warning"
        loading={rotate.isPending}
        onConfirm={() => rotating && rotate.mutate(rotating)}
      />
      {rotate.error ? <ErrorAlert error={rotate.error} /> : null}

      <ConfirmModal
        open={!!deleting}
        onOpenChange={(value) => (value ? null : setDeleting(null))}
        title={t("حذف الاشتراك", "Delete subscription")}
        message={t(
          `يتوقف الإرسال إلى «${deleting?.name ?? ""}» نهائيًا. للإيقاف المؤقت استخدم «إيقاف».`,
          `Sending to “${deleting?.name ?? ""}” stops for good. Use Pause to stop temporarily.`,
        )}
        confirmLabel={t("حذف", "Delete")}
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
      {remove.error ? <ErrorAlert error={remove.error} /> : null}

      <ConfirmModal
        open={!!replaying}
        onOpenChange={(value) => (value ? null : setReplaying(null))}
        title={t("إعادة معالجة الحدث", "Replay event")}
        message={t(
          "يُعاد تنبيه مسار الدفع كما لو أعاد المزوّد الإرسال: يقرأ حالة الدفع من المزوّد ويُكمل الطلب مرة واحدة فقط. لا يُحصَّل أو يُسترد أي مبلغ.",
          "The payment workflow is woken as if the provider resent it: it re-reads the payment from the provider and completes the order at most once. Nothing is charged or refunded.",
        )}
        confirmLabel={t("إعادة المعالجة", "Replay")}
        tone="primary"
        loading={replay.isPending}
        onConfirm={() => replaying && replay.mutate(replaying)}
      />
      {replay.error ? <ErrorAlert error={replay.error} /> : null}
      {test.error ? <ErrorAlert error={test.error} /> : null}
      {retry.error ? <ErrorAlert error={retry.error} /> : null}
      {toggle.error ? <ErrorAlert error={toggle.error} /> : null}
    </>
  );
}

export default WebhooksPage;
