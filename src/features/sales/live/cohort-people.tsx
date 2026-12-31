import type { ReactNode } from "react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { liveDiplomaKeys, liveSalesKeys, notifyWaitlist, updateWaitlistEntry, type LiveAttempt, type LiveCohortSales, type LiveSale, type LiveSaved, type LiveWaiting } from "@/lib/api";
import { badgeLabel, dateValue } from "@/lib/export/columns";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { orderHref, shortRef } from "@/lib/refs";
import { orderStatusBadge, paymentProviderLabel } from "@/lib/status";
import { chargedIn, formatUsd, usdCurrency, usdMinor } from "@/lib/usd";
import { AppLink } from "@/components/ui/app-link";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Alert, Badge, Button, Card, ErrorAlert } from "@/components/ui/kit";
import type { ExportColumn } from "@/lib/export/types";
import { ANSWER_LABEL, refusalLabel } from "../abandoned/labels";
import { Acquired, acquiredLabel, givenBy, givenReason } from "../components/acquired";
import { OrderFollowUp } from "../components/order-follow-up";
import { FOLLOW_UP_STAGES } from "../follow-up-stages";
import { kindLabel, waitingBadge } from "./labels";

/** What a table is of: the start of its export's file name, and its title («الدفعة 23: …», or a product's name). */
export type Subject = { file: string; title: string };

type Person = Pick<LiveSale, "customer_id" | "email" | "full_name" | "phone" | "whatsapp">;

/** Name, e-mail and the numbers the team can use. WhatsApp is the one the customer left for a cohort. */
export function useContactColumns<T extends Person>(): { columns: Column<T>[]; extra: ExportColumn<T>[] } {
  const t = useT();
  return {
    columns: [
      {
        key: "customer",
        header: t("العميل", "Customer"),
        exportValue: (row) => row.full_name,
        cell: (row) => (
          <span className="block min-w-28">
            <AppLink className="ma-link ma-cell-main block" to={`/sales/summary?customer=${encodeURIComponent(`b2c:${row.customer_id}`)}`}><bdi>{row.full_name || row.email || "—"}</bdi></AppLink>
            {row.full_name && row.email ? <span className="ma-cell-sub block"><bdi>{row.email}</bdi></span> : null}
          </span>
        ),
      },
      {
        key: "contact",
        header: t("التواصل", "Contact"),
        exportHeader: t("واتساب", "WhatsApp"),
        exportValue: (row) => row.whatsapp,
        cell: (row) => (
          <span className="block whitespace-nowrap">
            {row.whatsapp ? <a className="ma-link block" dir="ltr" href={`https://wa.me/${row.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" aria-label={t(`واتساب ${row.whatsapp}`, `WhatsApp ${row.whatsapp}`)}>{t("واتساب", "WhatsApp")} {row.whatsapp}</a> : null}
            {row.phone && row.phone !== row.whatsapp ? <a className="ma-cell-sub block" dir="ltr" href={`tel:${row.phone}`}>{row.phone}</a> : null}
            {row.whatsapp || row.phone ? null : "—"}
          </span>
        ),
      },
    ],
    extra: [
      { key: "email", header: t("البريد الإلكتروني", "Email"), value: (row) => row.email },
      { key: "phone", header: t("رقم الجوال", "Phone"), value: (row) => row.phone },
    ],
  };
}

export function useFollowUpColumn<T extends Pick<LiveSale, "order_ref" | "follow_up_status">>(): Column<T> {
  const t = useT();
  const label = (row: T) => {
    const stage = FOLLOW_UP_STAGES.find((item) => item.value === row.follow_up_status);
    return stage ? t(stage.ar, stage.en) : row.follow_up_status;
  };
  return { key: "follow_up", header: t("حالة المتابعة", "Follow-up"), exportValue: label, cell: (row) => <OrderFollowUp orderRef={row.order_ref} value={row.follow_up_status} /> };
}

/** An amount in dollars, with what the card was charged under it. */
export function Money({ minor, row, children }: { minor: number; row: Pick<LiveSale, "currency_code" | "usd_rate">; children?: ReactNode }) {
  const charged = chargedIn(minor, row);
  return (
    <span className="block whitespace-nowrap">
      <span className="ma-num block">{formatUsd(minor, row)}</span>
      {charged ? <span className="ma-cell-sub block"><bdi>{charged}</bdi></span> : null}
      {children}
    </span>
  );
}

export function Buyers({ sales, of, toolbar }: { sales: LiveSale[]; of: Subject; toolbar?: ReactNode }) {
  const t = useT();
  const lang = useLang();
  const contact = useContactColumns<LiveSale>();
  const followUp = useFollowUpColumn<LiveSale>();
  const kind = (row: LiveSale) => t(kindLabel(row.kind).ar, kindLabel(row.kind).en);
  const courseLabel = t("بانتظار دورة LMS", "Waiting for the LMS course");
  const columns: Column<LiveSale>[] = [
    ...contact.columns,
    {
      key: "what",
      header: t("اشترى", "Bought"),
      sortable: true,
      sortValue: (row) => row.sold_at,
      exportValue: kind,
      cell: (row) => (
        <span className="block">
          <span className="block">{kind(row)}{row.seats > 1 ? ` × ${formatNumber(row.seats)}` : ""}{row.with_certificate ? t(" + شهادة CPD", " + CPD certificate") : ""}</span>
          <AppLink className="ma-link ma-cell-sub block whitespace-nowrap" to={orderHref(row.order_ref)}>{formatDate(row.sold_at)} <bdi>{shortRef(row.order_ref)}</bdi></AppLink>
          {row.status === "paid" ? null : <Badge def={orderStatusBadge(row.status)} />}
          {row.awaiting_course ? <span className="ma-cell-sub block">{courseLabel}</span> : null}
        </span>
      ),
    },
    {
      key: "how",
      header: t("كيف حصل عليه", "How they got it"),
      exportValue: (row) => acquiredLabel(row, lang),
      cell: (row) => <span className="block"><Acquired order={row} />{row.coupon_code ? <span className="ma-cell-sub block">{t("كوبون", "Coupon")} <bdi>{row.coupon_code}</bdi></span> : null}</span>,
    },
    {
      key: "paid",
      header: t("المبلغ المدفوع", "Paid"),
      align: "end",
      sortable: true,
      sortValue: (row) => usdMinor(row.amount_minor, row),
      exportKind: "money",
      exportCurrency: usdCurrency,
      cell: (row) => (
        <Money minor={row.amount_minor} row={row}>
          {row.refunded_minor ? <span className="ma-cell-sub block">{t("استُرد", "Refunded")} <bdi>{formatUsd(row.refunded_minor, row)}</bdi></span> : null}
          {row.contract_id ? <AppLink className="ma-link ma-cell-sub block" to={`/sales/installments/${row.contract_id}`}>{t(`قسط ${row.payments_made ?? 0} من ${row.payments_count ?? "؟"}`, `Instalment ${row.payments_made ?? 0} of ${row.payments_count ?? "?"}`)}{row.to_collect_minor ? <> · {t("باقي", "left")} <bdi>{formatUsd(row.to_collect_minor, row)}</bdi></> : null}</AppLink> : null}
        </Money>
      ),
    },
    followUp,
  ];
  return (
    <DataTable
      rows={sales}
      columns={columns}
      showColumnToggle={false}
      toolbar={toolbar}
      empty={t("لا مشتريات هنا بعد.", "Nobody has bought here yet.")}
      exportConfig={{
        filename: `${of.file}-buyers`,
        title: t(`المشترون، ${of.title}`, `Buyers, ${of.title}`),
        extraColumns: [
          ...contact.extra,
          { key: "status", header: t("الحالة", "Status"), value: (row) => [badgeLabel(orderStatusBadge(row.status), lang), row.awaiting_course ? courseLabel : null].filter(Boolean).join(" · ") },
          { key: "sold_at", header: t("تاريخ الشراء", "Purchase date"), kind: "datetime", value: (row) => dateValue(row.sold_at) },
          { key: "coupon", header: t("الكوبون", "Coupon"), value: (row) => row.coupon_code },
          { key: "refunded", header: t("المبلغ المسترد", "Refunded"), kind: "money", value: (row) => usdMinor(row.refunded_minor, row), currency: usdCurrency },
          { key: "to_collect", header: t("باقي الأقساط", "Instalments left"), kind: "money", value: (row) => usdMinor(row.to_collect_minor, row), currency: usdCurrency },
          { key: "given_by", header: t("أضافه الموظف", "Added by"), value: (row) => givenBy(row) },
          { key: "given_reason", header: t("سبب الإضافة", "Reason added"), value: (row) => givenReason(row) },
          { key: "order_id", header: t("رقم الطلب", "Order ID"), value: (row) => row.order_id },
        ],
      }}
    />
  );
}

/** Why they stopped, in plain words: what they told us first, else what the bank answered, else that they left the payment page. */
export function useStopReason() {
  const t = useT();
  const lang = useLang();
  return (row: Pick<LiveAttempt, "failure_code" | "payment_provider"> & { stop_reason?: string | null }): string => {
    const answer = row.stop_reason ? ANSWER_LABEL[row.stop_reason as keyof typeof ANSWER_LABEL] : undefined;
    if (answer) return t(answer.ar, answer.en);
    if (row.failure_code) {
      const refusal = refusalLabel(row.failure_code, null);
      return t(refusal.ar, refusal.en);
    }
    return row.payment_provider ? t(`لم يكمل صفحة ${paymentProviderLabel(row.payment_provider, lang)}`, `Didn't finish the ${paymentProviderLabel(row.payment_provider, lang)} page`) : t("لم يصل إلى صفحة الدفع", "Didn't reach the payment page");
  };
}

export function Unfinished({ attempts, of }: { attempts: LiveAttempt[]; of: Subject }) {
  const t = useT();
  const contact = useContactColumns<LiveAttempt>();
  const followUp = useFollowUpColumn<LiveAttempt>();
  const reason = useStopReason();
  const columns: Column<LiveAttempt>[] = [
    ...contact.columns,
    {
      key: "last",
      header: t("آخر محاولة", "Last try"),
      sortable: true,
      sortValue: (row) => row.last_at,
      exportKind: "datetime",
      exportValue: (row) => dateValue(row.last_at),
      cell: (row) => <AppLink className="ma-link block whitespace-nowrap" to={orderHref(row.order_ref)}>{formatDateTime(row.last_at)}</AppLink>,
    },
    { key: "tries", header: t("المحاولات", "Tries"), align: "end", sortable: true, sortValue: (row) => row.tries, exportKind: "number", cell: (row) => <span className="ma-num">{formatNumber(row.tries)}</span> },
    {
      key: "why",
      header: t("لماذا توقف", "Why they stopped"),
      exportValue: reason,
      cell: (row) => <span className="block"><span className="block">{reason(row)}</span><Badge def={orderStatusBadge(row.status)} /></span>,
    },
    { key: "amount", header: t("المبلغ", "Amount"), align: "end", sortable: true, sortValue: (row) => usdMinor(row.amount_minor, row), exportKind: "money", exportCurrency: usdCurrency, cell: (row) => <Money minor={row.amount_minor} row={row}>{row.coupon_code ? <span className="ma-cell-sub block"><bdi>{row.coupon_code}</bdi></span> : null}</Money> },
    followUp,
  ];
  return (
    <DataTable
      rows={attempts}
      columns={columns}
      showColumnToggle={false}
      empty={t("كل من بدأ الدفع أكمله.", "Everyone who started paying finished.")}
      exportConfig={{ filename: `${of.file}-unfinished`, title: t(`لم يكملوا الدفع، ${of.title}`, `Didn't finish paying, ${of.title}`), extraColumns: contact.extra }}
    />
  );
}

/** The waiting list of one cohort, or (without `cohort`) of the whole diploma. */
export function WaitingList({ rows, slug, cohort, of }: { rows: LiveWaiting[]; slug: string; cohort?: LiveCohortSales["cohort"]; of: Subject }) {
  const t = useT();
  const lang = useLang();
  const queryClient = useQueryClient();
  const canManage = useCan("liveDiplomas.update");
  const contact = useContactColumns<LiveWaiting>();
  const [asking, setAsking] = useState(false);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: liveSalesKeys.all });
    void queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.waitlist(slug) });
  };
  const change = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "waiting" | "cancelled" }) => updateWaitlistEntry(slug, id, status),
    onSuccess: refresh,
  });
  const notify = useMutation({ mutationFn: () => notifyWaitlist(slug, cohort!.cohort_id), onSuccess: refresh, onSettled: () => setAsking(false) });
  const wanted = (row: LiveWaiting) => (row.requested_cohort_id ? (cohort ? t("هذه الدفعة", "This cohort") : t("دفعة بعينها", "One cohort")) : t("أي دفعة قادمة", "Any coming cohort"));
  // The server e-mails only for an open cohort whose dates customers can see.
  const canNotify = canManage && cohort?.status === "open" && cohort.dates_confirmed && rows.some((row) => !row.bought);

  const columns: Column<LiveWaiting>[] = [
    ...contact.columns,
    { key: "joined", header: t("انضم في", "Joined"), sortable: true, sortValue: (row) => row.joined_at, exportKind: "date", exportValue: (row) => dateValue(row.joined_at), cell: (row) => <span className="whitespace-nowrap">{formatDate(row.joined_at)}</span> },
    { key: "wanted", header: t("ينتظر", "Waits for"), exportValue: wanted, cell: wanted },
    {
      key: "status",
      header: t("الحالة", "Status"),
      exportValue: (row) => badgeLabel(waitingBadge(row), lang),
      cell: (row) => <span className="block"><Badge def={waitingBadge(row)} />{row.emailed_at ? <span className="ma-cell-sub block">{t("آخر بريد", "Last e-mail")} {formatDate(row.emailed_at)}</span> : null}</span>,
    },
    ...(canManage ? [{
      key: "actions",
      header: "",
      align: "end" as const,
      cell: (row: LiveWaiting) => row.bought ? null : row.status === "cancelled"
        ? <Button sm label={t("إعادة", "Restore")} disabled={change.isPending} onClick={() => change.mutate({ id: row.waitlist_id, status: "waiting" })} />
        : <Button sm kind="ghost" label={t("إزالة", "Remove")} aria-label={t(`إزالة ${row.full_name || row.email} من القائمة`, `Remove ${row.full_name || row.email} from the list`)} disabled={change.isPending} onClick={() => change.mutate({ id: row.waitlist_id, status: "cancelled" })} />,
    }] : []),
  ];
  const sent = notify.data;
  return (
    <>
      <ErrorAlert error={change.error ?? notify.error} title={t("تعذّر تحديث قائمة الانتظار", "Couldn't update the waiting list")} />
      {sent ? (
        <Alert kind={sent.disabled ? "warning" : "success"} title={
          sent.disabled ? t("البريد متوقف على هذا الخادم، ولم يُرسل شيء.", "E-mail is off on this server; nothing was sent.")
            : sent.sent + sent.pending === 0 ? t("كل من في القائمة وصلهم البريد من قبل.", "Everyone on the list was already e-mailed.")
              : t(`أُرسل: ${sent.sent} · في الطريق: ${sent.pending}`, `Sent: ${sent.sent} · on the way: ${sent.pending}`)
        } />
      ) : null}
      <DataTable
        rows={rows}
        columns={columns}
        showColumnToggle={false}
        toolbar={canNotify ? <Button sm icon="mail" label={t("إبلاغ القائمة بالبريد", "E-mail the list")} disabled={notify.isPending} onClick={() => setAsking(true)} /> : undefined}
        empty={t("لا أحد في قائمة الانتظار.", "Nobody is on the waiting list.")}
        exportConfig={{ filename: `${of.file}-waiting`, title: t(`قائمة الانتظار، ${of.title}`, `Waiting list, ${of.title}`), extraColumns: contact.extra }}
      />
      <ConfirmModal
        open={asking}
        onOpenChange={setAsking}
        tone="primary"
        title={t("إبلاغ قائمة الانتظار؟", "E-mail the waiting list?")}
        message={t(`يصل بريد بأن التسجيل في الدفعة ${cohort?.cohort_number} مفتوح إلى من ينتظرون ولم يصلهم من قبل.`, `Everyone waiting who has not been told yet gets an e-mail that cohort ${cohort?.cohort_number} is open.`)}
        confirmLabel={t("إرسال", "Send")}
        loading={notify.isPending}
        onConfirm={() => notify.mutate()}
      />
    </>
  );
}

export function Saved({ saved, of }: { saved: LiveSaved[]; of: Subject }) {
  const t = useT();
  const contact = useContactColumns<LiveSaved>();
  const places = (row: LiveSaved) => row.places.map((place) => (place === "cart" ? t("السلة", "Cart") : t("المفضلة", "Wishlist"))).join(" · ");
  return (
    <DataTable
      rows={saved}
      columns={[
        ...contact.columns,
        { key: "places", header: t("أين", "Where"), exportValue: places, cell: places },
        { key: "added", header: t("أضافه في", "Added"), sortable: true, sortValue: (row) => row.added_at, exportKind: "date", exportValue: (row) => dateValue(row.added_at), cell: (row) => <span className="whitespace-nowrap">{formatDate(row.added_at)}</span> },
      ]}
      empty={t("لا أحد وضع هذه الدفعة في السلة أو المفضلة دون محاولة الدفع.", "Nobody keeps this cohort in a cart or wishlist without trying to pay.")}
      exportConfig={{ filename: `${of.file}-saved`, title: t(`في السلة أو المفضلة، ${of.title}`, `In a cart or wishlist, ${of.title}`), extraColumns: contact.extra }}
    />
  );
}

const count = (labels: string[]): { label: string; value: number }[] => {
  const found = new Map<string, number>();
  for (const label of labels) found.set(label, (found.get(label) ?? 0) + 1);
  return [...found].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
};

function CountList({ title, rows }: { title: string; rows: { label: string; value: number }[] }) {
  if (!rows.length) return null;
  return (
    <div className="ma-live-counts">
      <h3>{title}</h3>
      <ul>{rows.map((row) => <li key={row.label}><bdi>{row.label}</bdi><b className="ma-num">{formatNumber(row.value)}</b></li>)}</ul>
    </div>
  );
}

/** How the buyers paid, the coupons that sold, and what stopped the others. */
export function Breakdown({ sales, attempts }: { sales: LiveSale[]; attempts: LiveAttempt[] }) {
  const t = useT();
  const lang = useLang();
  const reason = useStopReason();
  const seats = sales.filter((row) => row.seats > 0 && row.status !== "refunded");
  if (!seats.length && !attempts.length) return null;
  return (
    <Card title={t("كيف اشتروا وما الذي أوقف غيرهم", "How they bought, and what stopped the others")}>
      <div className="ma-live-breakdown">
        <CountList title={t("كيف حصلوا عليه", "How they got it")} rows={count(seats.map((row) => acquiredLabel(row, lang)))} />
        <CountList title={t("الكوبونات", "Coupons")} rows={count(seats.flatMap((row) => row.coupon_code ?? []))} />
        <CountList title={t("سبب عدم إكمال الدفع", "Why paying wasn't finished")} rows={count(attempts.map(reason))} />
      </div>
    </Card>
  );
}
