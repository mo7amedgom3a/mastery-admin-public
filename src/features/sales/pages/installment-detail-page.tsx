import { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  cancelInstallmentContract, chargeInstallmentContract, checkInstallmentContract, installmentsKeys, installmentsQueries, runInstallmentWorkflow, settleInstallmentContract, type InstallmentContractDetail, type InstallmentStopResult,
} from "@/lib/api";
import { formatDate, formatDateTime, formatMinor } from "@/lib/format";
import { chargedIn, formatUsd, type Priced } from "@/lib/usd";
import { InDollars } from "../components/in-dollars";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { customerHref, orderHref, productTabHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, Dl, ErrorAlert, Field, FormActions, Kpi, Loading, PageHead } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { PageState } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";

import { CONTRACT_STATUS, eventLabel, noticeLabel, PAYMENT_STATUS, STAGE } from "../installments/labels";

type Action = "cancel" | "settle";

function EndDialog({ contract, action, onClose }: { contract: InstallmentContractDetail; action: Action; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const settling = action === "settle";
  const rest = formatMinor(contract.remaining_minor, contract.currency_code);
  const run = useMutation<InstallmentStopResult>({
    mutationFn: () => settling
      ? settleInstallmentContract(contract.contract_id, { reference: reference.trim(), reason: reason.trim() })
      : cancelInstallmentContract(contract.contract_id, { reason: reason.trim() }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.all });
      if (result.stripe_stopped) toast.success(settling ? t("سُجّلت التسوية وأُوقفت الدفعات", "Settled, and payments stopped") : t("أُلغي العقد وأُوقفت الدفعات", "Cancelled, and payments stopped"));
      else toast.error(t("حُفظ القرار، ولم يستجب Stripe بعد. سنعيد إيقاف الدفعات تلقائيًا خلال دقائق.", "Saved, but Stripe has not confirmed yet. We retry stopping the payments within minutes."));
      onClose();
    },
  });
  const valid = reason.trim().length >= 3 && (!settling || reference.trim().length >= 3);
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={settling ? t("تسوية الباقي خارج Stripe", "Settle the rest outside Stripe") : t("إلغاء العقد", "Cancel the contract")}
      footer={
        <FormActions>
          <Button kind={settling ? "primary" : "danger"} disabled={!valid || run.isPending} onClick={() => run.mutate()}
            label={run.isPending ? t("جارٍ التنفيذ…", "Working…") : settling ? t("تسجيل التسوية", "Record settlement") : t("إلغاء العقد", "Cancel contract")} />
          <Button kind="ghost" label={t("تراجع", "Go back")} onClick={onClose} />
        </FormActions>
      }>
      <div className="grid gap-4">
        <p>
          {settling
            ? t(`سجّل أن ماستري استلمت ${rest} بطريقة أخرى. يصبح العقد مكتمل السداد وتتوقف الدفعات القادمة. لا يُسحب شيء من البطاقة.`, `Records that Mastery received ${rest} another way. The contract becomes paid in full and future payments stop. Nothing is charged to the card.`)
            : t(`لن تُحصَّل الدفعات الباقية وقدرها ${rest}. لا يُسترد ما دُفع ولا يُغلق الوصول؛ لكلٍّ منهما إجراء مستقل.`, `The remaining ${rest} will not be collected. This does not refund what was paid or close access; each is a separate action.`)}
        </p>
        {settling ? <Field id="settle-reference" label={t("مرجع الاستلام", "Payment reference")} required maxLength={200} value={reference} onChange={setReference} hint={t("مثل رقم الحوالة البنكية", "Such as the bank transfer number")} /> : null}
        <Field id="end-reason" type="textarea" rows={3} label={t("السبب", "Reason")} required maxLength={500} value={reason} onChange={setReason} hint={t("يُحفظ مع اسمك في سجل العقد", "Kept with your name in the contract history")} />
        <ErrorAlert error={run.error} />
      </div>
    </Modal>
  );
}

/** Charges a customer's card, so it is confirmed with the amount in sight. */
function ChargeDialog({ contract, onClose }: { contract: InstallmentContractDetail; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const part = contract.installments.find((p) => p.status === "failed");
  const run = useMutation({
    mutationFn: () => chargeInstallmentContract(contract.contract_id),
    onSuccess: (result) => {
      queryClient.setQueryData(installmentsKeys.detail(contract.contract_id), result.contract);
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.workflow(contract.contract_id) });
      if (result.paid) toast.success(t("سُدد القسط وعاد الوصول إن كان متوقفًا", "Paid. Access is back if it had stopped"));
      else toast.error(t("رفض البنك العملية. السبب في جدول الدفعات.", "The bank declined it. The reason is in the payments table."));
      onClose();
    },
  });
  if (!part) return null;
  const amount = formatMinor(part.amount_minor, contract.currency_code);
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={t("سحب القسط المتأخر الآن", "Charge the late payment now")}
      footer={
        <FormActions>
          <Button kind="primary" disabled={run.isPending} label={run.isPending ? t("جارٍ السحب…", "Charging…") : t(`اسحب ${amount}`, `Charge ${amount}`)} onClick={() => run.mutate()} />
          <Button kind="ghost" label={t("تراجع", "Go back")} onClick={onClose} />
        </FormActions>
      }>
      <div className="grid gap-4">
        <p>{t("تُسحب الدفعة", "Payment")} {part.number} <bdi className="ma-num">({amount})</bdi> {t("من البطاقة المحفوظة", "is charged to the saved card")} <bdi>{contract.card_brand} •••• {contract.card_last4}</bdi>.</p>
        <p className="ma-help">{t("محاولة إضافية لا تغيّر موعد المحاولة التلقائية القادمة.", "An extra try: the date of the next automatic one doesn't change.")}</p>
        <ErrorAlert error={run.error} />
      </div>
    </Modal>
  );
}

/** The contract's stage and its long-running workflow. */
function FollowUpCard({ contractId, canManage, open }: { contractId: string; canManage: boolean; open: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const workflow = useQuery(installmentsQueries.workflow(contractId));
  const run = useMutation({
    mutationFn: () => runInstallmentWorkflow(contractId),
    onSuccess: () => {
      toast.success(t("بدأت المتابعة الآن", "Following up now"));
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.workflow(contractId) });
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.detail(contractId) });
    },
  });
  const w = workflow.data;
  const state = !w ? "" : w.running === null ? t("لم يستجب نظام المتابعة", "The follow-up system didn't answer") : w.running ? t("تعمل", "Running") : open ? t("متوقفة، وتُعاد تلقائيًا خلال يوم", "Stopped; restarted by itself within a day") : t("انتهت", "Finished");
  return (
    <Card title={t("المتابعة التلقائية", "Automatic follow-up")}
      actions={canManage && open && w ? <Button sm disabled={run.isPending} label={run.isPending ? t("جارٍ التشغيل…", "Running…") : t("تابع الآن", "Follow up now")} onClick={() => run.mutate()} /> : null}>
      <div className="grid gap-3">
        {workflow.isLoading ? <Loading /> : null}
        <ErrorAlert error={workflow.error ?? run.error} />
        {w ? (
          <Dl
            rows={[
              [t("المرحلة", "Stage"), <Badge key="stage" def={STAGE[w.stage]} />],
              ...(w.next_at ? [[w.stage === "next_payment" ? t("السحب القادم", "Next charge") : t("المحاولة القادمة", "Next try"), formatDateTime(w.next_at)] as [string, string]] : []),
              [t("الحالة", "Status"), state],
              ...(w.error ? [[t("آخر خطأ", "Last error"), <bdi key="error" style={{ overflowWrap: "anywhere" }}>{w.error}</bdi>] as [string, React.ReactNode]] : []),
            ]}
          />
        ) : null}
      </div>
    </Card>
  );
}

function detailText(detail: unknown, contract: Priced, t: ReturnType<typeof useT>): string {
  const d = (detail ?? {}) as Record<string, unknown>;
  const money = d.amount_minor ?? d.not_collected_minor;
  return [
    d.number != null ? t(`الدفعة ${String(d.number)}`, `Payment ${String(d.number)}`) : null,
    typeof money === "number" ? formatUsd(money, contract) : null,
    d.attempt != null ? t(`المحاولة ${String(d.attempt)}`, `Attempt ${String(d.attempt)}`) : null,
    d.days_late != null ? t(`متأخر ${String(d.days_late)} يومًا`, `${String(d.days_late)} days late`) : null,
    d.last4 != null ? `•••• ${String(d.last4)}` : null,
    d.reference ?? null, d.code ?? null, d.reason ?? null,
  ].filter(Boolean).join(" · ");
}

export default function InstallmentDetailPage() {
  const t = useT();
  const { id = "" } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const canManage = useCan("installments.manage");
  const detail = useQuery(installmentsQueries.detail(id));
  const [action, setAction] = useState<Action | "charge" | null>(null);
  const check = useMutation({
    mutationFn: () => checkInstallmentContract(id),
    onSuccess: (contract) => {
      queryClient.setQueryData(installmentsKeys.detail(id), contract);
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.workflow(id) });
      toast.success(t("طُوبق العقد مع Stripe", "Compared with Stripe"));
    },
  });
  const c = detail.data;
  const money = (value: number) => <span className="ma-num">{formatUsd(value, c ?? {})}</span>;
  const figure = (value: number) => <span className="ma-num">{formatUsd(value, c ?? {})}</span>;
  const open = c ? !["completed", "canceled", "abandoned", "pending_payment"].includes(c.status) : false;

  return (
    <>
      <PageHead
        back={{ href: "/sales/installments", label: t("التقسيط المباشر", "Installments") }}
        title={c?.title ?? t("عقد تقسيط", "Installment contract")}
        status={c ? <Badge def={CONTRACT_STATUS[c.status]} /> : null}
        sub={c ? <bdi className="ma-num">{c.contract_number}{c.livemode ? "" : ` · ${t("تجريبي", "Test mode")}`}</bdi> : undefined}
        actions={c && canManage ? (
          <>
            <Button label={check.isPending ? t("جارٍ المطابقة…", "Checking…") : t("مطابقة مع Stripe", "Check with Stripe")} disabled={check.isPending} onClick={() => check.mutate()} />
            {c.installments.some((p) => p.status === "failed") && (c.status === "past_due" || c.status === "collections") ? <Button kind="primary" label={t("اسحب القسط الآن", "Charge now")} onClick={() => setAction("charge")} /> : null}
            {open ? <Button label={t("تسوية الباقي", "Settle the rest")} onClick={() => setAction("settle")} /> : null}
            {open ? <Button kind="danger" label={t("إلغاء العقد", "Cancel contract")} onClick={() => setAction("cancel")} /> : null}
          </>
        ) : null}
      />
      <ErrorAlert error={check.error} title={t("تعذّرت المطابقة", "Could not check with Stripe")} />
      <PageState error={detail.error}>
        {!c ? <Loading /> : (
          <div className="ma-stack">
            {c.schedule_error ? <Alert kind="danger" title={t("لم تُجدول الدفعات الباقية في Stripe", "The remaining payments are not scheduled in Stripe")}>{t("نعيد المحاولة تلقائيًا كل 10 دقائق.", "We retry every 10 minutes.")} <bdi>{c.schedule_error}</bdi></Alert> : null}
            {c.access_suspended ? <Alert kind="warning" title={t("الوصول موقوف", "Access is suspended")}>{t("يعود تلقائيًا فور سداد القسط المتأخر.", "It returns by itself once the late payment is paid.")}</Alert> : null}
            {c.past_due_since ? <Alert kind="warning" title={t(`متأخر منذ ${formatDate(c.past_due_since)}`, `Late since ${formatDate(c.past_due_since)}`)}>{t("يصل العميل إلى رابط الدفع وتغيير البطاقة من صفحة «أقساطي».", "The customer can pay or change the card from their installments page.")}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi label={t("قيمة العقد", "Contract total")} value={figure(c.total_minor)} meta={chargedIn(c.total_minor, c) ? <>{t("يدفعه العميل", "The customer pays")} <bdi>{chargedIn(c.total_minor, c)}</bdi></> : undefined} />
              <Kpi label={t("المدفوع", "Paid")} value={figure(c.paid_minor)} meta={t(`${c.paid_count} من ${c.payments_count} دفعات`, `${c.paid_count} of ${c.payments_count} payments`)} />
              <Kpi label={t("المسترد", "Refunded")} value={figure(c.refunded_minor)} />
              <Kpi label={t("المتبقي", "Remaining")} value={figure(c.remaining_minor)} />
            </div>
            <Card flush title={t("جدول الدفعات", "Payments")}>
              <div className="ma-table-wrap">
                <table className="ma-table">
                  <thead>
                    <tr><th>#</th><th>{t("الموعد", "Due")}</th><th>{t("المبلغ", "Amount")}</th><th>{t("الحالة", "Status")}</th><th>{t("دُفعت في", "Paid on")}</th><th>{t("الطلب", "Order")}</th></tr>
                  </thead>
                  <tbody>
                    {c.installments.map((p) => (
                      <tr key={p.number}>
                        <td className="ma-num">{p.number}</td>
                        <td>{formatDate(p.due_at)}</td>
                        <td className="ma-num"><InDollars minor={p.amount_minor} row={c} /></td>
                        <td>
                          <Badge def={PAYMENT_STATUS[p.status]} />
                          {p.status === "failed" ? (
                            <span className="ma-cell-sub">
                              <bdi>{p.failure_message ?? p.failure_code ?? ""}</bdi> · {t(`عدد المحاولات: ${p.attempts}`, `Attempts: ${p.attempts}`)}
                              {p.next_attempt_at ? ` · ${t(`التالية ${formatDate(p.next_attempt_at)}`, `next ${formatDate(p.next_attempt_at)}`)}` : ""}
                            </span>
                          ) : null}
                        </td>
                        <td>{p.paid_at ? formatDateTime(p.paid_at) : "—"}</td>
                        <td>{p.order_id ? <AppLink className="ma-link" to={orderHref(`b2c:${p.order_id}`)}>{t("فتح الطلب", "Open order")}</AppLink> : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <div className="ma-cols ma-cols--main-side">
              <Card title={t("سجل العقد", "History")}>
                <ol className="ma-timeline">
                  {c.events.map((event, index) => {
                    const label = eventLabel(event.event_type);
                    const note = detailText(event.detail, c, t);
                    return (
                      <li key={`${event.created_at}-${index}`}>
                        <strong>{t(label.ar, label.en)}</strong>
                        {event.is_alert ? <div><Badge def={{ label: { ar: "تنبيه", en: "Alert" }, tone: "danger" }} /></div> : null}
                        <span className="ma-help">{formatDateTime(event.created_at)}{event.admin_name ? ` · ${event.admin_name}` : ""}</span>
                        {note ? <span><bdi>{note}</bdi></span> : null}
                      </li>
                    );
                  })}
                </ol>
              </Card>
              <div className="ma-stack">
              <FollowUpCard contractId={c.contract_id} canManage={canManage} open={open} />
              <Card title={t("البيانات", "Details")}>
                <Dl
                  rows={[
                    [t("العميل", "Customer"), <AppLink key="c" className="ma-link" to={customerHref(`b2c:${c.customer_id}`)}><bdi>{c.customer_email ?? c.customer_name ?? "—"}</bdi></AppLink>],
                    [t("المنتج", "Product"), <AppLink key="p" className="ma-link" to={c.kind === "subscription" ? c.plan_id ? `/subscriptions/plans/${c.plan_id}?tab=installments` : "/subscriptions/plans" : productTabHref(`b2c:${c.product_id}`, "installments")}><bdi>{c.title}</bdi></AppLink>],
                    [t("الطلب الأول", "First order"), <AppLink key="o" className="ma-link" to={orderHref(`b2c:${c.order_id}`)}>{t("فتح الطلب", "Open order")}</AppLink>],
                    [t("تاريخ الشراء", "Bought"), formatDateTime(c.created_at)],
                    [t("السعر قبل الخصم", "List price"), money(c.list_price_minor)],
                    [t("الخصم", "Discount"), <span key="d">{money(c.discount_minor)}{c.coupon_code ? <> · <bdi>{c.coupon_code}</bdi></> : null}</span>],
                    [t("الضريبة", "VAT"), money(c.tax_minor)],
                    ...(c.fx_rate && c.currency_code !== "USD" ? [[t("سعر الصرف المثبت", "Frozen exchange rate"), <span key="fx" className="ma-num">{c.fx_rate}</span>] as [string, React.ReactNode]] : []),
                    [t("البطاقة", "Card"), c.card_last4 ? <bdi key="card">{c.card_brand} •••• {c.card_last4}</bdi> : "—"],
                    ...(c.status_reason ? [[t("سبب الإنهاء", "Reason it ended"), c.status_reason] as [string, string]] : []),
                    [t("آخر إشعار للعميل", "Last notice to the customer"), c.last_notice_kind ? `${t(noticeLabel(c.last_notice_kind).ar, noticeLabel(c.last_notice_kind).en)} · ${formatDateTime(c.last_notice_at)}` : "—"],
                    [t("موافقات العميل", "Customer consents"), c.consents.length ? c.consents.map((x) => <div key={x.accepted_at}>{x.kind === "card_update" ? t("تغيير البطاقة", "Card change") : t("الشراء", "Purchase")} · {formatDateTime(x.accepted_at)} · <bdi>{x.terms_version}</bdi></div>) : "—"],
                    [t("جدولة Stripe", "Stripe schedule"), <bdi key="s" className="ma-num" style={{ overflowWrap: "anywhere" }}>{c.stripe_schedule_id ?? "—"}</bdi>],
                    [t("عميل Stripe", "Stripe customer"), <bdi key="sc" className="ma-num" style={{ overflowWrap: "anywhere" }}>{c.stripe_customer_id}</bdi>],
                  ]}
                />
              </Card>
              </div>
            </div>
          </div>
        )}
      </PageState>
      {c && action === "charge" ? <ChargeDialog contract={c} onClose={() => setAction(null)} /> : null}
      {c && action && action !== "charge" ? <EndDialog contract={c} action={action} onClose={() => setAction(null)} /> : null}
    </>
  );
}
