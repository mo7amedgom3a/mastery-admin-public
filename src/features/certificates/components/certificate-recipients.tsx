import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  certificateKeys,
  certificateQueries,
  issueCertificates,
  type CertificateRecipient,
  type CertificateRequirement,
  type IssueCertificatesResult,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { pageSizeChoices, usePageSize } from "@/lib/use-page-size";
import { useCan } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Button, Card, ErrorAlert } from "@/components/ui/kit";
import { Pagination } from "@/components/ui/primitives";
import { CertificateActions, CertificateStatusBadge } from "@/features/certificates/components/certificate-actions";
import { useCertificateIssuer } from "@/features/certificates/hooks/use-certificate-issuer";

const PAGE = 50;

/**
 * Enrolled customers of a product (active entitlement, or a paid seat in a live-diploma cohort) and their
 * certificate. Admins issue to the selected customers or to everyone who doesn't have one yet. While the LMS
 * issues certificates (issuer `lms`) the list is read-only: the issue controls are hidden.
 */
export function CertificateRecipients({
  productRef,
  productId,
  isLiveDiploma,
}: {
  productRef: string;
  productId: string;
  isLiveDiploma: boolean;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const issuer = useCertificateIssuer();
  const canIssue = useCan("certificates.issue") && issuer === "b2c";
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = usePageSize("certificates:recipients", PAGE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);
  const params = { q: q.trim() || undefined, limit: pageSize, offset };
  const recipients = useQuery(certificateQueries.recipients(productRef, params));
  const rows = recipients.data?.items ?? [];
  const selectable = rows.filter((row) => !row.certificate_id);

  const issue = useMutation({
    mutationFn: (customerIds: string[] | null) =>
      issueCertificates(
        customerIds
          ? { product_id: productId, customer_ids: customerIds, all_eligible: false }
          : { product_id: productId, all_eligible: true },
      ),
    onSuccess: (result) => {
      setSelected(new Set());
      setConfirmAll(false);
      announce(result);
      queryClient.invalidateQueries({ queryKey: certificateKeys.all });
    },
  });

  function announce(result: IssueCertificatesResult) {
    const parts = [
      t(`صدرت ${result.issued}`, `${result.issued} issued`),
      result.pending_name ? t(`${result.pending_name} بانتظار الاسم بالإنجليزية`, `${result.pending_name} waiting for an English name`) : null,
      result.skipped ? t(`${result.skipped} تم تخطيها`, `${result.skipped} skipped`) : null,
      result.errors ? t(`${result.errors} فشلت`, `${result.errors} failed`) : null,
    ].filter(Boolean);
    (result.errors ? toast.error : toast.success)(t("نتيجة الإصدار", "Issue result"), parts.join(" · "));
  }

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const allOnPage = selectable.length > 0 && selectable.every((row) => selected.has(row.customer_id));

  return (
    <Card
      title={t("المستلمون", "Recipients")}
      className="ma-section-gap"
      actions={
        canIssue ? (
          <div style={{ display: "flex", gap: 8 }}>
            <Button
              sm
              kind="primary"
              icon="award"
              label={t(`إصدار للمحدد (${selected.size})`, `Issue to selected (${selected.size})`)}
              disabled={selected.size === 0 || issue.isPending}
              onClick={() => issue.mutate([...selected])}
            />
            <Button
              sm
              kind="soft"
              label={t("إصدار للجميع المؤهلين", "Issue to all eligible")}
              disabled={issue.isPending}
              onClick={() => setConfirmAll(true)}
            />
          </div>
        ) : null
      }
    >
      <ErrorAlert error={recipients.error ?? issue.error} />
      <DataTable<CertificateRecipient>
        rows={rows}
        loading={recipients.isLoading}
        exportConfig={false}
        empty={t("لا يوجد عملاء لديهم وصول نشط.", "No customers with active access.")}
        toolbar={
          <input
            className="ma-input"
            type="search"
            placeholder={t("ابحث بالبريد أو الاسم", "Search email or name")}
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setOffset(0);
            }}
            style={{ maxWidth: 280 }}
          />
        }
        columns={[
          ...(canIssue
            ? [
                {
                  key: "select",
                  header: "",
                  width: "36px",
                  cell: (row: CertificateRecipient) =>
                    row.certificate_id ? null : (
                      <Checkbox
                        aria-label={t("تحديد", "Select")}
                        checked={selected.has(row.customer_id)}
                        onCheckedChange={(on) => toggle(row.customer_id, on === true)}
                      />
                    ),
                },
              ]
            : []),
          {
            key: "customer",
            header: t("العميل", "Customer"),
            cell: (row) => (
              <div>
                <div>{row.full_name ?? "—"}</div>
                <bdi className="ma-member__meta">{row.email}</bdi>
              </div>
            ),
          },
          {
            key: "name",
            header: t("الاسم على الشهادة", "Name on certificate"),
            cell: (row) =>
              row.certificate_name ? (
                <bdi dir="ltr">{row.certificate_name}</bdi>
              ) : (
                <span className="ma-member__meta">{t("غير محدد", "Not set")}</span>
              ),
          },
          {
            key: "progress",
            header: t("التقدّم", "Progress"),
            cell: (row) =>
              row.progress_percent != null ? <bdi className="ma-num">{Math.round(row.progress_percent)}%</bdi> : "—",
          },
          {
            key: "requirements",
            header: t("الشروط", "Requirements"),
            cell: (row) => <RequirementChips row={row} />,
          },
          ...(isLiveDiploma
            ? [
                {
                  key: "access",
                  header: t("الوصول", "Access"),
                  cell: (row: CertificateRecipient) =>
                    row.cohort_id ? t("مقعد في دفعة", "Cohort seat") : t("اشتراك", "Entitlement"),
                },
              ]
            : []),
          {
            key: "status",
            header: t("الشهادة", "Certificate"),
            cell: (row) =>
              row.certificate_status ? (
                <CertificateStatusBadge status={row.certificate_status} />
              ) : (
                <Badge def={{ label: { ar: "لم تصدر", en: "Not issued" }, tone: "neutral" }} />
              ),
          },
          {
            key: "code",
            header: t("الرمز", "Code"),
            cell: (row) => (row.public_code ? <bdi className="ma-num">{row.public_code}</bdi> : "—"),
          },
          {
            key: "actions",
            header: "",
            align: "end",
            cell: (row) =>
              row.certificate_id ? (
                <CertificateActions
                  certificateId={row.certificate_id}
                  status={row.certificate_status ?? ""}
                  publicCode={row.public_code}
                  recipientName={row.certificate_name ?? row.full_name}
                />
              ) : canIssue ? (
                <Button sm kind="ghost" label={t("إصدار", "Issue")} disabled={issue.isPending} onClick={() => issue.mutate([row.customer_id])} />
              ) : null,
          },
        ]}
        footer={
          recipients.data ? (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              {canIssue && selectable.length ? (
                <label className="ma-check">
                  <Checkbox
                    checked={allOnPage}
                    onCheckedChange={(on) => selectable.forEach((row) => toggle(row.customer_id, on === true))}
                  />
                  <span>{t("تحديد كل من لم تصدر له شهادة في هذه الصفحة", "Select everyone on this page without a certificate")}</span>
                </label>
              ) : (
                <span />
              )}
              <Pagination total={recipients.data.total} limit={pageSize} offset={offset} onPage={setOffset} pageSizes={pageSizeChoices(PAGE)} onPageSize={(size) => { setPageSize(size); setOffset(0); }} />
            </div>
          ) : null
        }
      />
      <ConfirmModal
        open={confirmAll}
        onOpenChange={setConfirmAll}
        tone="warning"
        title={t("إصدار للجميع المؤهلين", "Issue to all eligible")}
        message={t(
          "ستصدر شهادة لكل عميل يستوفي شروط إصدار الشهادة ولم تصدر له شهادة بعد (ولا يملك شهادة من LMS)، وسيصله بريد بالشهادة.",
          "Every customer who meets the certificate requirements and has no certificate yet (nor one from the LMS) gets one, and an email with the PDF.",
        )}
        confirmLabel={t("إصدار", "Issue")}
        loading={issue.isPending}
        onConfirm={() => issue.mutate(null)}
      />
    </Card>
  );
}

const REQUIREMENT_LABELS: Record<CertificateRequirement["code"], { ar: string; en: string }> = {
  progress: { ar: "التقدّم", en: "Progress" },
  all_quizzes: { ar: "كل الاختبارات", en: "All quizzes" },
  chosen_quizzes: { ar: "الاختبارات المحددة", en: "Chosen quizzes" },
  access: { ar: "وصول نشط", en: "Active access" },
};

/** One chip per requirement (✓ met / ✗ not yet), the backend's detail as tooltip; plus the LMS certificate. */
function RequirementChips({ row }: { row: CertificateRecipient }) {
  const t = useT();
  const checks = row.requirements ?? [];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
      {checks.map((check) => {
        const label = REQUIREMENT_LABELS[check.code];
        const amount =
          check.current != null && check.target != null
            ? ` ${Math.round(check.current)}/${Math.round(check.target)}`
            : "";
        return (
          <span
            key={check.code}
            className={`ma-badge ma-badge--${check.met ? "success" : "warning"}`}
            title={check.detail}
          >
            {check.met ? "✓ " : "✗ "}
            {t(label.ar, label.en)}
            <bdi className="ma-num">{amount}</bdi>
          </span>
        );
      })}
      {row.lms_certificate_code ? (
        <span className="ma-badge ma-badge--info" title={t("أصدر LMS شهادة لهذه الدورة", "The LMS issued a certificate for this course")}>
          {t("لديه شهادة LMS: ", "Has LMS certificate: ")}
          <bdi className="ma-num">{row.lms_certificate_code}</bdi>
        </span>
      ) : null}
      {!checks.length && !row.lms_certificate_code ? "—" : null}
    </div>
  );
}
