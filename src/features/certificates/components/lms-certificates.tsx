import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { certificateKeys, certificateQueries, setLmsCertificateVisibility, type LmsAdminCertificate } from "@/lib/api";
import { LmsNameCorrection } from "@/features/certificates/components/lms-name-correction";
import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { AppLink } from "@/components/ui/app-link";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { Badge, Button, Card, ErrorAlert, Field } from "@/components/ui/kit";
import { Pagination } from "@/components/ui/primitives";

const PAGE_SIZE = 25;

/** The note shown wherever certificates are managed while the LMS issues them. */
export function LmsIssuerNote({ style }: { style?: React.CSSProperties }) {
  const t = useT();
  return (
    <p className="ma-help" style={{ margin: 0, ...style }}>
      {t(
        "تُصدر الشهادات من منصة LMS بتصميمها الموحد. من هنا تتحكم في ظهورها للمتعلمين وتصحح الاسم المطبوع عليها.",
        "Certificates are issued by the LMS in its unified design. Here you control whether learners see them and correct the printed name.",
      )}
    </p>
  );
}

/**
 * Certificates issued by the LMS (the only issuer while the backend reports `lms`). Admins search them, open
 * the public verification page, and hide one from the learner's certificates page and download (public
 * verification is unaffected) or show it again, and correct the name printed on a customer's certificates.
 */
export function LmsCertificates() {
  const t = useT();
  const queryClient = useQueryClient();
  const canWrite = useCan("certificates.write");
  const canRename = useCan("certificates.name");
  const [correcting, setCorrecting] = useState<LmsAdminCertificate | null>(null);
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [hiding, setHiding] = useState<LmsAdminCertificate | null>(null);
  const [reason, setReason] = useState("");
  const params = { q: q.trim() || undefined, page: Math.floor(offset / PAGE_SIZE) + 1, page_size: PAGE_SIZE };
  const query = useQuery(certificateQueries.lmsList(params));

  const visibility = useMutation({
    mutationFn: ({ code, hidden, why }: { code: string; hidden: boolean; why?: string }) =>
      setLmsCertificateVisibility(code, { hidden, reason: hidden ? why?.trim() || null : null }),
    onSuccess: (saved) => {
      toast.success(
        saved.hidden
          ? t("أُخفيت الشهادة عن المتعلم", "Certificate hidden from the learner")
          : t("أصبحت الشهادة ظاهرة للمتعلم", "Certificate visible to the learner again"),
      );
      setHiding(null);
      setReason("");
      queryClient.invalidateQueries({ queryKey: [...certificateKeys.all, "lms"] });
    },
    onError: (error) => toast.error(t("تعذّر تغيير ظهور الشهادة", "Couldn't change the certificate's visibility"), String(error)),
  });

  return (
    <Card flush>
      <div style={{ padding: "12px 16px 0" }}>
        <LmsIssuerNote />
      </div>
      <ErrorAlert error={query.error} />
      <DataTable<LmsAdminCertificate>
        rows={query.data?.items ?? []}
        loading={query.isLoading}
        exportConfig={false}
        empty={t("لا توجد شهادات LMS.", "No LMS certificates.")}
        toolbar={
          <input
            className="ma-input"
            type="search"
            placeholder={t("الرمز أو البريد أو الاسم", "Code, email or name")}
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setOffset(0);
            }}
            style={{ maxWidth: 300 }}
          />
        }
        columns={[
          {
            key: "recipient",
            header: t("المتعلم", "Learner"),
            cell: (row) => (
              <div>
                {row.customer_id ? (
                  <AppLink to={`/customers/${row.customer_id}`}>
                    <bdi>{row.customer_name ?? row.customer_email ?? "—"}</bdi>
                  </AppLink>
                ) : (
                  <bdi>{row.customer_name ?? "—"}</bdi>
                )}
                {row.customer_email ? (
                  <div className="ma-member__meta">
                    <bdi>{row.customer_email}</bdi>
                  </div>
                ) : null}
              </div>
            ),
          },
          {
            key: "title",
            header: t("الدورة / الدبلوم", "Course / diploma"),
            cell: (row) =>
              row.product_id ? (
                <AppLink to={`/learning/catalog/b2c:${row.product_id}?tab=certificate`}>
                  <bdi dir="ltr">{row.title ?? row.product_slug ?? row.product_id}</bdi>
                </AppLink>
              ) : (
                <bdi dir="ltr">{row.title ?? "—"}</bdi>
              ),
          },
          { key: "code", header: t("الرمز", "Code"), cell: (row) => <bdi className="ma-num">{row.public_code}</bdi> },
          { key: "issued", header: t("تاريخ الإصدار", "Issued"), cell: (row) => (row.issued_at ? formatDate(row.issued_at) : "—") },
          {
            key: "visibility",
            header: t("الظهور للمتعلم", "Learner visibility"),
            cell: (row) =>
              row.hidden ? (
                <div>
                  <Badge def={{ label: { ar: "مخفية", en: "Hidden" }, tone: "warning" }} />
                  {row.hidden_reason ? <div className="ma-member__meta">{row.hidden_reason}</div> : null}
                </div>
              ) : (
                <Badge def={{ label: { ar: "ظاهرة", en: "Visible" }, tone: "success" }} />
              ),
          },
          {
            key: "actions",
            header: "",
            align: "end",
            cell: (row) => (
              <div style={{ display: "inline-flex", gap: 6 }}>
                <Button
                  sm
                  kind="ghost"
                  label={t("صفحة التحقق", "Verify page")}
                  onClick={() => window.open(row.verify_url, "_blank", "noopener")}
                />
                {canRename && row.customer_id ? (
                  <Button sm kind="soft" label={t("تصحيح الاسم", "Correct name")} onClick={() => setCorrecting(row)} />
                ) : null}
                {canWrite ? (
                  row.hidden ? (
                    <Button
                      sm
                      kind="soft"
                      label={t("إظهار", "Show")}
                      disabled={visibility.isPending}
                      onClick={() => visibility.mutate({ code: row.public_code, hidden: false })}
                    />
                  ) : (
                    <Button
                      sm
                      kind="soft"
                      label={t("إخفاء", "Hide")}
                      disabled={visibility.isPending}
                      onClick={() => {
                        setReason("");
                        setHiding(row);
                      }}
                    />
                  )
                ) : null}
              </div>
            ),
          },
        ]}
        footer={
          query.data ? (
            <Pagination total={query.data.total} limit={PAGE_SIZE} offset={offset} onPage={setOffset} />
          ) : null
        }
      />

      <Modal
        open={hiding != null}
        onOpenChange={(open) => {
          if (!open) setHiding(null);
        }}
        title={t("إخفاء الشهادة عن المتعلم", "Hide the certificate from the learner")}
        description={t(
          "تختفي من صفحة شهادات المتعلم ولا يمكنه تحميلها. تبقى صفحة التحقق العامة كما هي.",
          "It leaves the learner's certificates page and can't be downloaded. Public verification is unaffected.",
        )}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setHiding(null)} />
            <Button
              kind="primary"
              label={visibility.isPending ? t("جارٍ الحفظ…", "Saving…") : t("إخفاء", "Hide")}
              disabled={visibility.isPending || !hiding}
              onClick={() => hiding && visibility.mutate({ code: hiding.public_code, hidden: true, why: reason })}
            />
          </>
        }
      >
        <Field
          id="lms-cert-hide-reason"
          label={t("السبب (اختياري)", "Reason (optional)")}
          value={reason}
          maxLength={500}
          onChange={setReason}
        />
        <ErrorAlert error={visibility.error} />
      </Modal>

      {correcting ? (
        <LmsNameCorrection key={correcting.public_code} certificate={correcting} onClose={() => setCorrecting(null)} />
      ) : null}
    </Card>
  );
}
