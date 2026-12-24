import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  diagnosisKeys,
  diagnosisQueries,
  resyncFromLms,
  retryLmsDelivery,
  type CustomerCertificates,
  type CustomerCommerce,
  type CustomerLmsCheck,
  type LmsAccount,
  type LmsEnrollmentRow,
  type DiagnosisFinding,
  type DiagnosisSymptom,
  type FindingSeverity,
  type LmsResyncResult,
  type LmsRetryResult,
  type TimelineKind,
} from "@/lib/api";
import { formatDate, formatDateTime, formatMinor } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { Button, Card, Empty, ErrorAlert, Loading } from "@/components/ui/kit";
import { AppLink } from "@/components/ui/app-link";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { toast } from "@/components/ui/toast";
import { useCopilot } from "@/features/agents/store";

import "./customer-diagnosis.css";

const SYMPTOMS: [DiagnosisSymptom, string, string][] = [
  ["access", "الوصول للدورة", "Course access"],
  ["certificate", "الشهادة", "Certificate"],
  ["exam", "الاختبارات", "Exams"],
  ["payment", "الدفع", "Payment"],
  ["coupon", "الكوبون", "Coupon"],
  ["cart", "السلة", "Cart"],
  ["account", "تسجيل الدخول", "Sign-in"],
  ["subscription", "الاشتراك", "Subscription"],
  ["other", "الحالة كاملة", "Everything"],
];

const SEVERITY: Record<FindingSeverity, { badge: string; ar: string; en: string }> = {
  blocker: { badge: "danger", ar: "سبب المشكلة", en: "Blocker" },
  warning: { badge: "warning", ar: "قد يكون السبب", en: "Warning" },
  info: { badge: "info", ar: "معلومة", en: "Info" },
  ok: { badge: "success", ar: "سليم", en: "OK" },
};

const HANDOFF: Record<string, [string, string]> = {
  customer_success: ["مختص نجاح العملاء", "Customer Success"],
  offers: ["مختص العروض", "Offers"],
  subscriptions: ["مختص الاشتراكات", "Subscriptions"],
  catalog: ["مختص الكتالوج", "Catalog"],
  security: ["مختص الأمن", "Security"],
};

const TIMELINE_KINDS: [TimelineKind | "", string, string][] = [
  ["", "الكل", "All"],
  ["sign_in", "الدخول", "Sign-in"],
  ["activity", "النشاط", "Activity"],
  ["order", "الطلبات", "Orders"],
  ["payment", "المدفوعات", "Payments"],
  ["coupon", "الكوبونات", "Coupons"],
  ["certificate", "الشهادات", "Certificates"],
  ["exam", "الاختبارات", "Exams"],
  ["notification", "الإشعارات", "Notifications"],
  ["support", "التذاكر", "Tickets"],
  ["change", "التغييرات", "Changes"],
];

type Tab = "findings" | "timeline" | "certificates" | "commerce" | "lms";

/**
 * The customer's whole state for support: findings for the symptom they report (with the fix), and on the full
 * panel their timeline, certificates and requirements, cart / payments / coupons and the live LMS check.
 * `compact` (the ticket side panel) shows the symptom picker and the findings only.
 */
export function CustomerDiagnosisPanel({
  customerRef,
  compact = false,
  defaultSymptom = "other",
}: {
  customerRef: string;
  compact?: boolean;
  defaultSymptom?: DiagnosisSymptom;
}) {
  const t = useT();
  const [symptom, setSymptom] = useState<DiagnosisSymptom>(defaultSymptom);
  const [productDraft, setProductDraft] = useState("");
  const [product, setProduct] = useState("");
  const [tab, setTab] = useState<Tab>("findings");
  const openCompose = useCopilot((state) => state.openCompose);

  const askAgent = () => {
    const label = SYMPTOMS.find(([key]) => key === symptom);
    openCompose({
      specialist: "support",
      text: t(
        `شخّص مشكلة هذا العميل (${label?.[1] ?? symptom})${product ? ` في «${product}»` : ""} وجهّز الإصلاح أو الرد المناسب.`,
        `Diagnose this customer's ${label?.[2]?.toLowerCase() ?? symptom} problem${product ? ` with "${product}"` : ""} and prepare the fix or the reply.`,
      ),
    });
  };

  const tabs: [Tab, string, string][] = [
    ["findings", "التشخيص", "Diagnosis"],
    ["timeline", "النشاط", "Timeline"],
    ["certificates", "الشهادات", "Certificates"],
    ["commerce", "السلة والمدفوعات", "Cart & payments"],
    ["lms", "منصة التعلم", "LMS"],
  ];

  const body = (
    <>
      {!compact ? (
        <div className="ma-chips" role="tablist" aria-label={t("أقسام التشخيص", "Diagnosis sections")}>
          {tabs.map(([key, ar, en]) => (
            <button key={key} type="button" role="tab" className="ma-chip" aria-selected={tab === key} aria-pressed={tab === key} onClick={() => setTab(key)}>
              {t(ar, en)}
            </button>
          ))}
        </div>
      ) : null}

      {tab === "findings" || compact ? (
        <>
          <div className="ma-chips" role="group" aria-label={t("ما المشكلة؟", "What is the problem?")}>
            {SYMPTOMS.map(([key, ar, en]) => (
              <button key={key} type="button" className="ma-chip ma-chip--sm" aria-pressed={symptom === key} onClick={() => setSymptom(key)}>
                {t(ar, en)}
              </button>
            ))}
          </div>
          {!compact ? (
            <form
              className="ma-diag__filter"
              onSubmit={(event) => {
                event.preventDefault();
                setProduct(productDraft.trim());
              }}
            >
              <input
                className="ma-input"
                value={productDraft}
                onChange={(event) => setProductDraft(event.target.value)}
                placeholder={t("اسم الدورة أو الاختبار (اختياري)", "Course or quiz name (optional)")}
                aria-label={t("اسم الدورة أو الاختبار", "Course or quiz name")}
              />
              <Button type="submit" sm label={t("فحص", "Check")} icon="search" />
              {product ? <Button kind="ghost" sm label={t("مسح", "Clear")} onClick={() => { setProduct(""); setProductDraft(""); }} /> : null}
            </form>
          ) : null}
          <Findings customerRef={customerRef} symptom={symptom} product={product} compact={compact} />
        </>
      ) : null}
      {!compact && tab === "timeline" ? <TimelineView customerRef={customerRef} /> : null}
      {!compact && tab === "certificates" ? <CertificatesView customerRef={customerRef} /> : null}
      {!compact && tab === "commerce" ? <CommerceView customerRef={customerRef} /> : null}
      {!compact && tab === "lms" ? <LmsView customerRef={customerRef} /> : null}
    </>
  );

  if (compact) {
    return (
      <div className="ma-diag ma-diag--compact">
        {body}
        <Button kind="ghost" sm icon="sparkle" label={t("اطلب من وكيل الدعم", "Ask the Support agent")} onClick={askAgent} />
      </div>
    );
  }
  return (
    <Card
      title={t("تشخيص مشكلة العميل", "Diagnose the customer's problem")}
      actions={<Button sm icon="sparkle" label={t("اطلب من وكيل الدعم", "Ask the Support agent")} onClick={askAgent} />}
      className="ma-section-gap"
    >
      <div className="ma-diag">{body}</div>
    </Card>
  );
}

// ---------------------------------------------------------------- findings

function Findings({ customerRef, symptom, product, compact }: { customerRef: string; symptom: DiagnosisSymptom; product: string; compact: boolean }) {
  const t = useT();
  const query = useQuery(diagnosisQueries.diagnosis(customerRef, symptom, product || undefined));
  if (query.isLoading) return <Loading label={t("جارٍ فحص بيانات العميل…", "Checking the customer's data…")} />;
  if (query.error) return <ErrorAlert error={query.error} />;
  const data = query.data;
  if (!data) return null;
  const findings = compact ? data.findings.filter((f) => f.severity !== "info").slice(0, 6) : data.findings;
  if (!findings.length) return <Empty icon="check" text={t("لا توجد ملاحظات لهذه المشكلة.", "Nothing found for this problem.")} />;
  return (
    <ul className="ma-diag__list">
      {findings.map((finding, index) => (
        <FindingRow key={`${finding.code}-${index}`} finding={finding} customerRef={customerRef} compact={compact} />
      ))}
      {compact && data.findings.length > findings.length ? (
        <li className="ma-diag__more">{t(`و${data.findings.length - findings.length} ملاحظات أخرى في ملف العميل`, `${data.findings.length - findings.length} more on the customer page`)}</li>
      ) : null}
    </ul>
  );
}

function FindingRow({ finding, customerRef, compact }: { finding: DiagnosisFinding; customerRef: string; compact: boolean }) {
  const t = useT();
  const lang = useLang();
  const severity = SEVERITY[finding.severity];
  return (
    <li className={`ma-diag__item ma-diag__item--${finding.severity}`}>
      <div className="ma-diag__head">
        <span className={`ma-badge ma-badge--${severity.badge}`}>{t(severity.ar, severity.en)}</span>
        <b>{lang === "ar" ? finding.title.ar : finding.title.en}</b>
        {finding.product_title && !compact ? <span className="ma-diag__product">{finding.product_title}</span> : null}
      </div>
      <p className="ma-diag__fact" dir="auto">{finding.fact}</p>
      {finding.cause && !compact ? <p className="ma-diag__cause" dir="auto">{finding.cause}</p> : null}
      {finding.customer_can_do && !compact ? (
        <p className="ma-diag__customer" dir="auto">
          <span>{t("ما يمكن للعميل فعله: ", "What the customer can do: ")}</span>
          {finding.customer_can_do}
        </p>
      ) : null}
      <FixAction finding={finding} customerRef={customerRef} />
    </li>
  );
}

function FixAction({ finding, customerRef }: { finding: DiagnosisFinding; customerRef: string }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const fix = finding.fix ?? "";
  const isRetry = fix === "customers.lms_retry_delivery";
  const isResync = fix === "customers.lms_resync";
  const mutation = useMutation({
    mutationFn: (): Promise<LmsRetryResult | LmsResyncResult> => {
      const body = { reason: reason.trim() || `Diagnosis: ${finding.title.en}`, product: isRetry ? finding.product_title ?? null : null };
      return isRetry ? retryLmsDelivery(customerRef, body) : resyncFromLms(customerRef, body);
    },
    onSuccess: () => {
      setOpen(false);
      setReason("");
      toast.success(
        isRetry ? t("أُعيد إرسال التسجيل لمنصة التعلم", "LMS enrollment queued again") : t("تمت مزامنة العميل من منصة التعلم", "Customer synced from the LMS"),
        isRetry ? t("يصل خلال دقائق؛ أعد الفحص للتأكد.", "It lands within minutes; check again to confirm.") : undefined,
      );
      void queryClient.invalidateQueries({ queryKey: diagnosisKeys.all(customerRef) });
    },
    onError: (error) => toast.error(t("تعذّر تنفيذ الإصلاح", "The fix failed"), error instanceof Error ? error.message : undefined),
  });

  if (!fix || finding.severity === "ok") return null;
  if (fix === "reply") return <span className="ma-tag ma-tag--soft ma-diag__fix">{t("يُحل بالرد على العميل", "Answer the customer")}</span>;
  if (fix.startsWith("handoff:")) {
    const [ar, en] = HANDOFF[fix.slice(8)] ?? [fix.slice(8), fix.slice(8)];
    return <span className="ma-tag ma-tag--lilac ma-diag__fix">{t(`قرار لدى ${ar}`, `Decision for ${en}`)}</span>;
  }
  if (fix === "certificates.issue") {
    return <span className="ma-tag ma-tag--green ma-diag__fix">{t("مستحق للشهادة: أصدرها من صفحة الشهادات أو اطلبها من الوكيل", "Earned: issue it from Certificates or ask the agent")}</span>;
  }
  if (!(isRetry || isResync)) return null;
  if (!can("customers.write")) return <span className="ma-tag ma-tag--soft ma-diag__fix">{t("يحتاج صلاحية تعديل العملاء", "Needs customer write access")}</span>;
  return (
    <>
      <Button
        sm
        kind="soft"
        icon="refresh"
        className="ma-diag__fix"
        label={isRetry ? t("إعادة التسجيل في منصة التعلم", "Retry LMS enrollment") : t("مزامنة من منصة التعلم", "Re-sync from the LMS")}
        onClick={() => setOpen(true)}
      />
      <ConfirmModal
        open={open}
        onOpenChange={setOpen}
        tone="primary"
        loading={mutation.isPending}
        title={isRetry ? t("إعادة التسجيل في منصة التعلم", "Retry the LMS enrollment") : t("مزامنة العميل من منصة التعلم", "Re-sync the customer from the LMS")}
        message={
          isRetry
            ? t("تعود مهام التسجيل الفاشلة للطابور وتُرسل الدورات الناقصة مرة أخرى. لا رسوم ولا وصول جديد.", "Failed enrollment tasks go back to the queue and missing courses are sent again. No charge, no new access.")
            : t("تُنسخ تسجيلات العميل وتقدمه واختباراته وشهاداته من منصة التعلم الآن، ثم تُصدر الشهادات المستحقة (ويُرسل للعميل بريد بها).", "The customer's LMS enrollments, progress, quizzes and certificates are copied now, then earned certificates are issued (the customer is emailed).")
        }
        description={
          <textarea
            className="ma-input ma-diag__reason"
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t("السبب (يُحفظ في سجل التدقيق)، مثل رقم التذكرة", "Reason (kept in the audit log), e.g. the ticket number")}
            aria-label={t("السبب", "Reason")}
          />
        }
        confirmLabel={t("تنفيذ", "Run")}
        onConfirm={() => mutation.mutate()}
      />
    </>
  );
}

// ---------------------------------------------------------------- timeline

function TimelineView({ customerRef }: { customerRef: string }) {
  const t = useT();
  const [days, setDays] = useState(30);
  const [kind, setKind] = useState<TimelineKind | "">("");
  const query = useQuery(diagnosisQueries.timeline(customerRef, days, kind));
  return (
    <div className="ma-diag__section">
      <div className="ma-diag__toolbar">
        <div className="ma-chips" role="group" aria-label={t("نوع النشاط", "Activity kind")}>
          {TIMELINE_KINDS.map(([key, ar, en]) => (
            <button key={key || "all"} type="button" className="ma-chip ma-chip--sm" aria-pressed={kind === key} onClick={() => setKind(key)}>
              {t(ar, en)}
              {key && query.data?.counts?.[key] ? <span className="ma-diag__count">{query.data.counts[key]}</span> : null}
            </button>
          ))}
        </div>
        <select className="ma-input ma-diag__days" value={days} onChange={(event) => setDays(Number(event.target.value))} aria-label={t("الفترة", "Period")}>
          {[7, 30, 90, 365].map((value) => (
            <option key={value} value={value}>{t(`آخر ${value} يومًا`, `Last ${value} days`)}</option>
          ))}
        </select>
      </div>
      {query.isLoading ? <Loading /> : query.error ? <ErrorAlert error={query.error} /> : !query.data?.items.length ? (
        <Empty text={t("لا نشاط في هذه الفترة.", "No activity in this period.")} />
      ) : (
        <ol className="ma-diag__timeline">
          {query.data.items.map((item, index) => (
            <li key={`${item.at}-${index}`} className={`ma-diag__event ma-diag__event--${item.kind}`}>
              <time>{item.kind === "activity" ? formatDate(item.at) : formatDateTime(item.at)}</time>
              <span className="ma-tag ma-tag--soft">{t(...kindLabel(item.kind))}</span>
              <span className="ma-diag__event-title" dir="auto">{item.title}</span>
              {item.detail ? <span className="ma-diag__event-detail" dir="auto">{item.detail}</span> : null}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function kindLabel(kind: TimelineKind): [string, string] {
  const found = TIMELINE_KINDS.find(([key]) => key === kind);
  return found ? [found[1], found[2]] : [kind, kind];
}

// ---------------------------------------------------------------- certificates

function CertificatesView({ customerRef }: { customerRef: string }) {
  const t = useT();
  const query = useQuery(diagnosisQueries.certificates(customerRef));
  if (query.isLoading) return <Loading />;
  if (query.error) return <ErrorAlert error={query.error} />;
  const data = query.data as CustomerCertificates;
  return (
    <div className="ma-diag__section">
      <p className="ma-diag__note">
        {data.name_printable
          ? t(`الاسم المطبوع على الشهادات: ${data.name}`, `Name printed on certificates: ${data.name}`)
          : t("لا يوجد اسم بالإنجليزية: الشهادات تنتظر أن يحدده العميل في ملفه.", "No English name: certificates wait until the customer sets one in the profile.")}
      </p>
      {!data.products.length && !data.lms.length ? <Empty text={t("لا دورات تحمل شهادة.", "No courses that carry a certificate.")} /> : null}
      <ul className="ma-diag__list">
        {data.products.map((row) => (
          <li key={row.product_id} className="ma-diag__item">
            <div className="ma-diag__head">
              <b dir="auto">{row.title ?? row.product_id}</b>
              <CertificateState row={row} />
            </div>
            {row.requirements && !row.held && !row.lms_certificate ? (
              <ul className="ma-diag__checks">
                {row.requirements.checks.map((check) => (
                  <li key={check.code} className={check.met ? "is-met" : "is-unmet"}>
                    <span aria-hidden="true">{check.met ? "✓" : "✗"}</span> {checkLabel(check.code, t)}: <bdi>{check.detail}</bdi>
                  </li>
                ))}
              </ul>
            ) : null}
            {row.settings && !row.settings.enabled ? <p className="ma-diag__cause">{t("الشهادات غير مفعّلة لهذا المنتج.", "Certificates are off for this product.")}</p> : null}
            {row.error ? <p className="ma-diag__cause">{row.error}</p> : null}
          </li>
        ))}
        {!data.products.length
          ? data.lms.map((cert) => (
              <li key={cert.public_code} className="ma-diag__item">
                <div className="ma-diag__head">
                  <b dir="auto">{cert.title}</b>
                  <span className="ma-badge ma-badge--success">{t("شهادة من منصة التعلم", "LMS certificate")}</span>
                </div>
                {cert.verify_url ? <a className="ma-link" href={cert.verify_url} target="_blank" rel="noreferrer">{cert.public_code}</a> : null}
              </li>
            ))
          : null}
      </ul>
    </div>
  );
}

function CertificateState({ row }: { row: CustomerCertificates["products"][number] }) {
  const t = useT();
  if (row.held?.status === "issued") {
    return row.held.verify_url ? (
      <a className="ma-badge ma-badge--success" href={row.held.verify_url} target="_blank" rel="noreferrer">{t("صدرت", "Issued")} · {row.held.public_code}</a>
    ) : (
      <span className="ma-badge ma-badge--success">{t("صدرت", "Issued")}</span>
    );
  }
  if (row.held?.status === "pending_name") return <span className="ma-badge ma-badge--warning">{t("بانتظار الاسم", "Waiting for name")}</span>;
  if (row.held?.status === "revoked") return <span className="ma-badge ma-badge--danger">{t("ملغاة", "Revoked")}</span>;
  if (row.lms_certificate) return <span className="ma-badge ma-badge--success">{t("شهادة من منصة التعلم", "LMS certificate")}</span>;
  if (row.requirements?.met) return <span className="ma-badge ma-badge--info">{t("مستحقة ولم تصدر", "Earned, not issued")}</span>;
  return <span className="ma-badge">{t("لم تكتمل المتطلبات", "Requirements not met")}</span>;
}

function checkLabel(code: string, t: (ar: string, en?: string) => string): string {
  switch (code) {
    case "progress":
      return t("الإتمام", "Completion");
    case "all_quizzes":
      return t("كل الاختبارات", "All quizzes");
    case "chosen_quizzes":
      return t("الاختبارات المطلوبة", "Required quizzes");
    case "access":
      return t("وصول فعّال", "Active access");
    default:
      return code;
  }
}

// ---------------------------------------------------------------- cart, payments, coupons

const COUPON_RESULT: Record<string, [string, string]> = {
  applied: ["مقبول", "Applied"],
  invalid: ["رمز غير موجود", "No such code"],
  inactive: ["غير مفعّل", "Switched off"],
  not_started: ["لم يبدأ", "Not started"],
  expired: ["منتهي", "Expired"],
  not_applicable: ["لا يشمل السلة", "Not for these products"],
  min_not_met: ["أقل من الحد الأدنى", "Below the minimum"],
  limit_reached: ["استُهلك", "Used up"],
  not_eligible: ["غير مؤهل", "Not eligible"],
};

function CommerceView({ customerRef }: { customerRef: string }) {
  const t = useT();
  const query = useQuery(diagnosisQueries.commerce(customerRef));
  if (query.isLoading) return <Loading />;
  if (query.error) return <ErrorAlert error={query.error} />;
  const data = query.data as CustomerCommerce;
  return (
    <div className="ma-diag__grid">
      <section>
        <h3 className="ma-diag__subhead">{t("السلة", "Cart")}</h3>
        {data.cart?.items.length ? (
          <ul className="ma-diag__rows">
            {data.cart.items.map((item) => (
              <li key={item.product_id}><span dir="auto">{item.title ?? item.product_id}</span><bdi>{item.unit_price != null ? `${item.unit_price} ${data.cart?.currency_code}` : "—"}</bdi></li>
            ))}
          </ul>
        ) : (
          <p className="ma-diag__note">{t("السلة فارغة.", "The cart is empty.")}</p>
        )}
      </section>
      <section>
        <h3 className="ma-diag__subhead">{t("الكوبونات المجرّبة (90 يومًا)", "Coupons tried (90 days)")}</h3>
        {data.coupon_attempts.length ? (
          <ul className="ma-diag__rows">
            {data.coupon_attempts.slice(0, 12).map((attempt, index) => {
              const [ar, en] = COUPON_RESULT[attempt.result] ?? [attempt.result, attempt.result];
              return (
                <li key={`${attempt.code}-${index}`}>
                  <bdi className="ma-num">{attempt.code}</bdi>
                  <span className={`ma-badge ma-badge--${attempt.result === "applied" ? "success" : "danger"}`}>{t(ar, en)}</span>
                  <time>{formatDateTime(attempt.created_at)}</time>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="ma-diag__note">{t("لم يجرّب أي كوبون.", "No coupon tried.")}</p>
        )}
      </section>
      <section>
        <h3 className="ma-diag__subhead">{t("محاولات دفع فاشلة", "Failed payments")}</h3>
        {data.payment_failures.length ? (
          <ul className="ma-diag__rows">
            {data.payment_failures.slice(0, 8).map((failure, index) => (
              <li key={index}>
                <span>{failure.provider}</span>
                <bdi>{failure.amount_minor != null ? formatMinor(failure.amount_minor, failure.currency_code) : "—"}</bdi>
                <span className="ma-diag__event-detail" dir="auto">{failure.failure_message || failure.failure_code || failure.status}</span>
                <time>{formatDateTime(failure.created_at)}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ma-diag__note">{t("لا محاولات فاشلة.", "No failed attempts.")}</p>
        )}
      </section>
      <section>
        <h3 className="ma-diag__subhead">{t("الطلبات الأخيرة", "Recent orders")}</h3>
        {data.orders.length ? (
          <ul className="ma-diag__rows">
            {data.orders.slice(0, 8).map((order) => (
              <li key={order.order_id}>
                <span dir="auto">{order.items.join("، ") || order.order_id.slice(0, 8)}</span>
                <span className="ma-tag ma-tag--soft">{order.status}</span>
                <bdi>{order.total != null ? `${order.total.toFixed(2)} ${order.currency_code}` : "—"}</bdi>
                {order.coupon ? <bdi className="ma-num">{order.coupon}</bdi> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="ma-diag__note">{t("لا طلبات.", "No orders.")}</p>
        )}
      </section>
      <section>
        <h3 className="ma-diag__subhead">{t("الرصيد والنقاط", "Credit & points")}</h3>
        <ul className="ma-diag__rows">
          {data.vouchers.filter((voucher) => voucher.status === "active").map((voucher) => (
            <li key={voucher.voucher_id}><bdi className="ma-num">{voucher.code}</bdi><bdi>{formatMinor(voucher.balance_minor, voucher.currency_code)}</bdi>{voucher.expires_at ? <time>{formatDate(voucher.expires_at)}</time> : null}</li>
          ))}
          <li><span>{t("نقاط المكافآت", "Reward points")}</span><b>{data.reward_points.balance}</b></li>
        </ul>
      </section>
      {data.errors ? <ErrorAlert error={Object.values(data.errors).join(" · ")} title={t("تعذّر تحميل جزء", "Part could not load")} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------- LMS

function LmsView({ customerRef }: { customerRef: string }) {
  const t = useT();
  const query = useQuery(diagnosisQueries.lmsCheck(customerRef));
  if (query.isLoading) return <Loading label={t("جارٍ قراءة منصة التعلم…", "Reading the LMS…")} />;
  if (query.error) return <ErrorAlert error={query.error} />;
  const data = query.data as CustomerLmsCheck;
  const twins = data.twins ?? [];
  const active = data.enrollments.filter((row) => row.active);
  const ended = data.enrollments.filter((row) => !row.active);
  return (
    <div className="ma-diag__section">
      {data.lms_user_id == null ? (
        <Empty text={t("لا يوجد حساب في منصة التعلم بعد؛ يُنشأ عند أول تسجيل دخول.", "No LMS account yet; it is created at the first sign-in.")} />
      ) : (
        <p className="ma-diag__note">
          {t(`مستخدم منصة التعلم ${data.lms_user_id} · ${active.length} تسجيل فعّال من ${data.enrollments.length}`, `LMS user ${data.lms_user_id} · ${active.length} active of ${data.enrollments.length} enrollments`)}
        </p>
      )}
      {data.account ? <LmsAccountState account={data.account} /> : null}
      {data.error ? <ErrorAlert error={data.error} title={t("تعذّر الوصول لمنصة التعلم", "The LMS could not be read")} /> : null}
      {data.accounts_error ? <ErrorAlert error={data.accounts_error} title={t("تعذّر البحث عن حسابات أخرى", "Other accounts could not be searched")} /> : null}

      {twins.length ? (
        <>
          <h3 className="ma-diag__subhead">{t("حسابات أخرى بنفس رقم الجوال أو البريد", "Other accounts with the same phone or email")}</h3>
          <ul className="ma-diag__list">
            {twins.map((twin) => (
              <li key={twin.lms_user_id} className={`ma-diag__item ${twin.active_courses ? "ma-diag__item--blocker" : ""}`}>
                <div className="ma-diag__head">
                  <span className={`ma-badge ma-badge--${twin.active_courses ? "danger" : "info"}`}>
                    {twin.active_courses ? t(`${twin.active_courses} دورة فعّالة`, `${twin.active_courses} active course(s)`) : t("بلا دورات فعّالة", "No active courses")}
                  </span>
                  <b dir="ltr">{twin.email ?? "—"}</b>
                  {twin.customer_ref ? (
                    <AppLink to={`/customers/${twin.customer_ref.replace(/^b2c:/, "")}`} className="ma-link">{t("فتح ملف العميل", "Open customer")}</AppLink>
                  ) : (
                    <span className="ma-tag ma-tag--soft">{t("لم يدخل الموقع الجديد", "Never signed in on this site")}</span>
                  )}
                </div>
                <p className="ma-diag__fact">
                  {t(`مستخدم منصة التعلم ${twin.lms_user_id}`, `LMS user ${twin.lms_user_id}`)}
                  {twin.phone ? <> · <span dir="ltr">{twin.phone}</span></> : null}
                  {" · "}
                  {twin.matched_by === "email" ? t("نفس البريد", "same email") : twin.matched_by === "both" ? t("نفس الجوال والبريد", "same phone and email") : t("نفس رقم الجوال", "same phone number")}
                  {twin.active_courses ? <> · {t("العميل يدخل غالبًا بالبريد الخطأ: دوراته على هذا الحساب.", "The customer is probably signing in with the wrong email: the courses are on this account.")}</> : null}
                </p>
                <LmsAccountState account={twin} />
                <LmsCourseRows rows={twin.courses.filter((row) => row.active).slice(0, 20)} />
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {data.lms_user_id == null ? null : data.mismatches?.length ? (
        <ul className="ma-diag__list">
          {data.mismatches.map((row) => (
            <li key={`${row.product_id}-${row.lms_course_id}`} className="ma-diag__item ma-diag__item--blocker">
              <div className="ma-diag__head">
                <span className="ma-badge ma-badge--danger">{t("غير مسجّل", "Not enrolled")}</span>
                <b dir="auto">{row.title}</b>
              </div>
              <p className="ma-diag__fact">{t(`سُلّمت لدينا لكن منصة التعلم لا تعرض الدورة ${row.lms_course_id}.`, `Delivered on our side, but the LMS does not show course ${row.lms_course_id}.`)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ma-diag__note">{t("كل ما سلّمناه مسجّل في منصة التعلم.", "Everything we delivered is enrolled in the LMS.")}</p>
      )}
      <LmsCourseRows rows={active.slice(0, 40)} />
      {ended.length ? (
        <>
          <h3 className="ma-diag__subhead">{t("تسجيلات منتهية", "Ended enrollments")}</h3>
          <LmsCourseRows rows={ended.slice(0, 20)} />
        </>
      ) : null}
    </div>
  );
}

/** Whether an LMS account can sign in; silent when all is well. */
function LmsAccountState({ account }: { account: LmsAccount }) {
  const t = useT();
  const problems: [string, string][] = [];
  if (!account.email_confirmed) problems.push(["البريد غير مؤكَّد: منصة التعلم ترفض الدخول", "E-mail not confirmed: the LMS refuses the sign-in"]);
  if (account.stopped) problems.push(["الحساب موقوف", "Account stopped"]);
  if (account.trainee_active === false) problems.push(["سجل المتدرب غير نشط", "Learner record inactive"]);
  if (!problems.length) return null;
  return (
    <p className="ma-diag__head">
      {problems.map(([ar, en]) => (
        <span key={en} className="ma-badge ma-badge--warning">{t(ar, en)}</span>
      ))}
    </p>
  );
}

function LmsCourseRows({ rows }: { rows: LmsEnrollmentRow[] }) {
  const t = useT();
  if (!rows.length) return null;
  return (
    <ul className="ma-diag__rows">
      {rows.map((row) => (
        <li key={row.lms_course_id}>
          <span dir="auto">{row.title ?? row.lms_course_id}</span>
          {row.is_diploma ? <span className="ma-tag ma-tag--soft">{t("دبلومة", "Diploma")}</span> : null}
          {row.added_via === "staff" ? <span className="ma-tag ma-tag--soft">{t("أضافه موظف", "Added by staff")}</span> : null}
          {row.course_active === false ? <span className="ma-badge ma-badge--warning">{t("الدورة موقوفة", "Course off")}</span> : null}
          {row.progress_pct != null ? <span className="ma-tag ma-tag--soft">{row.progress_pct}%</span> : null}
          {row.has_certificate ? <span className="ma-badge ma-badge--success">{t("شهادة", "Certificate")}</span> : null}
          <time>{row.expires_at ? formatDate(row.expires_at) : t("مدى الحياة", "Lifetime")}</time>
        </li>
      ))}
    </ul>
  );
}
