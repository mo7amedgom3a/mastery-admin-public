import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { certificateQueries, listCertificates, type CertificateStatus, type IssuedCertificate } from "@/lib/api";
import { fetchAllPages } from "@/lib/export/fetch-all";
import { pageSizeChoices, usePageSize } from "@/lib/use-page-size";
import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { AppLink } from "@/components/ui/app-link";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Button, Card, ErrorAlert, PageHead } from "@/components/ui/kit";
import { Pagination } from "@/components/ui/primitives";
import { SelectField } from "@/components/ui/select";
import { CertificateActions, CertificateStatusBadge } from "@/features/certificates/components/certificate-actions";
import { CpdTemplateEditor } from "@/features/certificates/components/cpd-template-editor";
import { LmsCertificates } from "@/features/certificates/components/lms-certificates";
import { SignatureLibrary } from "@/features/certificates/components/signature-library";
import { useCertificateIssuer } from "@/features/certificates/hooks/use-certificate-issuer";
import { CertificatesPage as LegacyCertificateTemplates } from "@/pages/panels";

const PAGE = 50;

type Tab = "lms" | "issued" | "signatures" | "cpd" | "legacy";

/**
 * Every B2C certificate across products (search by code, email, name or title), with the same row actions as
 * a product's Certificate tab; the signatories' handwritten signatures; the official CPD certificate template (the page added for the CPD add-on); and
 * the legacy-platform certificate templates.
 *
 * While the backend reports issuer `lms` (the default) the LMS issues every certificate: the page opens on the
 * LMS certificates (visibility to learners), the B2C list stays read-only, and the signature library and CPD
 * template editor are hidden (not removed; they come back with issuer `b2c`).
 */
export function CertificatesPage() {
  const t = useT();
  const issuer = useCertificateIssuer();
  const lmsMode = issuer === "lms";
  const fallback: Tab = lmsMode ? "lms" : "issued";
  const allowed: Tab[] = lmsMode ? ["lms", "issued", "legacy"] : ["issued", "signatures", "cpd", "legacy"];
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab") as Tab | null;
  const tab: Tab = raw && allowed.includes(raw) ? raw : fallback;
  const setTab = (next: Tab) =>
    setParams((prev) => {
      const copy = new URLSearchParams(prev);
      if (next === fallback) copy.delete("tab");
      else copy.set("tab", next);
      return copy;
    });

  return (
    <>
      <PageHead
        title={t("الشهادات", "Certificates")}
        sub={
          lmsMode
            ? t(
                "شهادات المتعلمين. شروط استحقاق شهادة كل منتج من تبويب «الشهادة» في صفحة المنتج.",
                "Learners' certificates. Each product's certificate requirements are set in its Certificate tab.",
              )
            : t(
                "الشهادات الصادرة للعملاء. إعدادات كل شهادة وإصدارها من تبويب «الشهادة» في صفحة المنتج.",
                "Certificates issued to customers. Each product's certificate is set up and issued from its Certificate tab.",
              )
        }
        actions={
          <div style={{ display: "flex", gap: 8 }}>
            {lmsMode ? (
              <Button sm kind={tab === "lms" ? "primary" : "soft"} label={t("شهادات LMS", "LMS certificates")} onClick={() => setTab("lms")} />
            ) : null}
            <Button
              sm
              kind={tab === "issued" ? "primary" : "soft"}
              label={lmsMode ? t("شهادات B2C السابقة", "Earlier B2C certificates") : t("الصادرة", "Issued")}
              onClick={() => setTab("issued")}
            />
            {!lmsMode ? (
              <>
                <Button
                  sm
                  kind={tab === "signatures" ? "primary" : "soft"}
                  label={t("التواقيع", "Signatures")}
                  onClick={() => setTab("signatures")}
                />
                <Button sm kind={tab === "cpd" ? "primary" : "soft"} label={t("شهادة CPD", "CPD certificate")} onClick={() => setTab("cpd")} />
              </>
            ) : null}
            <Button
              sm
              kind={tab === "legacy" ? "primary" : "soft"}
              label={t("قوالب النظام القديم", "Legacy templates")}
              onClick={() => setTab("legacy")}
            />
          </div>
        }
      />
      {tab === "lms" ? (
        <LmsCertificates />
      ) : tab === "issued" ? (
        <IssuedCertificates />
      ) : tab === "signatures" ? (
        <SignatureLibrary />
      ) : tab === "cpd" ? <CpdTemplateEditor /> : <LegacyCertificateTemplates />}
    </>
  );
}

function IssuedCertificates() {
  const t = useT();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<CertificateStatus | "">("");
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = usePageSize("certificates:issued", PAGE);
  const filters = { q: q.trim() || undefined, status: status || undefined };
  const query = useQuery(certificateQueries.list({ ...filters, limit: pageSize, offset }));

  return (
    <Card flush>
      <ErrorAlert error={query.error} />
      <DataTable<IssuedCertificate>
        rows={query.data?.items ?? []}
        loading={query.isLoading}
        empty={t("لا توجد شهادات.", "No certificates.")}
        exportConfig={{
          filename: "certificates",
          title: t("الشهادات الصادرة", "Issued certificates"),
          meta: {
            filters: [
              filters.q ? `${t("بحث", "Search")}: ${filters.q}` : "",
              filters.status ? `${t("الحالة", "Status")}: ${filters.status}` : "",
            ].filter(Boolean),
          },
          // Every certificate matching the search and status, not just this page.
          fetchAll: async (max, onProgress) => {
            const all = await fetchAllPages((from, limit) => listCertificates({ ...filters, limit, offset: from }), { pageSize: 200, max, onProgress });
            return { items: all.items, truncated: all.truncated };
          },
        }}
        toolbar={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              className="ma-input"
              type="search"
              placeholder={t("الرمز أو البريد أو الاسم أو العنوان", "Code, email, name or title")}
              value={q}
              onChange={(event) => {
                setQ(event.target.value);
                setOffset(0);
              }}
              style={{ maxWidth: 300 }}
            />
            <SelectField
              label={t("الحالة", "Status")}
              size="md"
              value={status}
              onChange={(next) => {
                setStatus(next as CertificateStatus | "");
                setOffset(0);
              }}
              options={[
                { value: "", label: t("كل الحالات", "All statuses") },
                { value: "issued", label: t("صادرة", "Issued") },
                { value: "pending_name", label: t("بانتظار الاسم", "Waiting for name") },
                { value: "revoked", label: t("ملغاة", "Revoked") },
              ]}
            />
          </div>
        }
        columns={[
          {
            key: "recipient",
            header: t("المستلم", "Recipient"),
            cell: (row) => (
              <div>
                <bdi dir="ltr">{row.recipient_name ?? "—"}</bdi>
                <div className="ma-member__meta">
                  <bdi>{row.customer_email}</bdi>
                </div>
              </div>
            ),
            exportValue: (row) => row.recipient_name,
          },
          {
            key: "title",
            header: t("الدورة / الدبلوم", "Course / diploma"),
            cell: (row) => (
              <AppLink to={`/learning/catalog/b2c:${row.product_id}?tab=certificate`}>
                <bdi dir="ltr">{row.title}</bdi>
              </AppLink>
            ),
            exportValue: (row) => row.title,
          },
          { key: "code", header: t("الرمز", "Code"), cell: (row) => <bdi className="ma-num">{row.public_code}</bdi>, exportValue: (row) => row.public_code },
          {
            key: "status",
            header: t("الحالة", "Status"),
            cell: (row) => (
              <span style={{ display: "inline-flex", gap: 6 }}>
                <CertificateStatusBadge status={row.status} />
                {row.cpd ? <Badge def={{ label: { ar: "CPD", en: "CPD" }, tone: "info" }} /> : null}
              </span>
            ),
            exportValue: (row) => row.status,
          },
          {
            key: "source",
            header: t("المصدر", "Source"),
            cell: (row) =>
              row.source === "auto"
                ? t("تلقائي", "Automatic")
                : row.source === "customer"
                  ? t("أصدرها المتعلم", "Learner")
                  : t("يدوي", "Admin"),
          },
          { key: "issued", header: t("تاريخ الإصدار", "Issued"), cell: (row) => formatDate(row.issued_at), exportValue: (row) => row.issued_at },
          {
            key: "actions",
            header: "",
            align: "end",
            exportable: false,
            cell: (row) => (
              <CertificateActions
                certificateId={row.certificate_id}
                status={row.status}
                publicCode={row.public_code}
                verifyUrl={row.verify_url}
                recipientName={row.recipient_name}
              />
            ),
          },
        ]}
        footer={
          query.data ? (
            <Pagination
              total={query.data.total}
              limit={pageSize}
              offset={offset}
              onPage={setOffset}
              pageSizes={pageSizeChoices(PAGE)}
              onPageSize={(size) => {
                setPageSize(size);
                setOffset(0);
              }}
            />
          ) : null
        }
      />
    </Card>
  );
}
