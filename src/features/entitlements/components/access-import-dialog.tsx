import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  entitlementAdminKeys,
  importAccessGrants,
  type AccessImportOutcome,
  type AccessImportResult,
  type AccessImportRow,
  type AccessImportRowResult,
} from "@/lib/api";
import { exportTableToExcel } from "@/lib/export/excel";
import { parseEmailSheet } from "@/lib/import/email-sheet";
import { useT } from "@/lib/i18n";
import { DataTable } from "@/components/ui/data-table";
import { Alert, Badge, Button, ErrorAlert, Field, FormActions, type BadgeDef } from "@/components/ui/kit";
import { ApiError } from "@/lib/api/client";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

const OUTCOMES: Record<AccessImportOutcome, BadgeDef> = {
  already_owned: { label: { ar: "لديه الوصول (لا إجراء)", en: "Already has access" }, tone: "neutral" },
  granted: { label: { ar: "إضافة الوصول", en: "Grant access" }, tone: "success" },
  created_granted: { label: { ar: "إنشاء حساب + إضافة", en: "Create account + grant" }, tone: "info" },
  invalid: { label: { ar: "بريد غير صالح", en: "Invalid email" }, tone: "warning" },
  failed: { label: { ar: "فشل", en: "Failed" }, tone: "danger" },
};
const DONE: Partial<Record<AccessImportOutcome, BadgeDef>> = {
  granted: { label: { ar: "تمت الإضافة", en: "Granted" }, tone: "success" },
  created_granted: { label: { ar: "أُنشئ الحساب وأُضيف", en: "Account created + granted" }, tone: "info" },
};

/**
 * Bulk access from a spreadsheet of emails for one product (QA BUG-051): preview what would happen to each
 * email, then apply, then download the report. Accounts that already have access are left alone; missing
 * accounts are created (the person signs in later with the same email).
 */
export function AccessImportDialog({ productId, productTitle, onClose }: { productId: string; productTitle?: string | null; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<AccessImportRow[]>([]);
  const [parseNote, setParseNote] = useState("");
  const [reason, setReason] = useState("دفع عبر رابط خارجي");
  const [report, setReport] = useState<AccessImportResult | null>(null);

  const run = useMutation({
    mutationFn: (dryRun: boolean) => importAccessGrants({ product_id: productId, reason: reason.trim(), rows, dry_run: dryRun }),
    onSuccess: (result) => {
      setReport(result);
      if (!result.dry_run) {
        void queryClient.invalidateQueries({ queryKey: entitlementAdminKeys.all });
        const given = result.summary.granted + result.summary.created_granted;
        toast.success(t(`تمت إضافة الوصول لـ ${given} عميل`, `Access given to ${given} customer(s)`));
      }
    },
  });

  async function pick(file: File | undefined) {
    if (!file) return;
    setReport(null);
    setFileName(file.name);
    try {
      const parsed = await parseEmailSheet(file);
      setRows(parsed.rows);
      setParseNote(
        parsed.rows.length
          ? t(`${parsed.rows.length} صف من عمود «${parsed.emailColumn}»`, `${parsed.rows.length} rows from column “${parsed.emailColumn}”`)
          : t("لم يُعثر على عمود بريد إلكتروني في الورقة الأولى.", "No email column found on the first sheet."),
      );
    } catch {
      setRows([]);
      setParseNote(t("تعذّرت قراءة الملف. استخدم ‎.xlsx أو ‎.csv.", "Could not read the file. Use .xlsx or .csv."));
    }
  }

  const applied = report && !report.dry_run;
  const badge = (row: AccessImportRowResult) => (applied ? DONE[row.outcome] : undefined) ?? OUTCOMES[row.outcome];
  const outcomeLabel = (row: AccessImportRowResult) => t(badge(row).label.ar, badge(row).label.en);
  const note = (row: AccessImportRowResult) => {
    if (row.message === "Not a valid email address") return t("صيغة البريد غير صحيحة", row.message);
    if (row.message === "Duplicate of an earlier row") return t("مكرر في صف سابق", row.message);
    if (row.message === "The customer already has active access to this product") return t("لديه وصول فعّال بالفعل", row.message);
    return row.message ?? "";
  };

  function download() {
    if (!report) return;
    void exportTableToExcel<AccessImportRowResult>({
      filename: `access-import-${new Date().toISOString().slice(0, 10)}`,
      title: t(`نتيجة الاستيراد: ${productTitle ?? ""}`, `Import result: ${productTitle ?? ""}`),
      rtl: true,
      generatedAtLabel: t("تاريخ التصدير", "Exported at"),
      columns: [
        { key: "row", header: t("الصف", "Row"), value: (row) => row.row, kind: "number" },
        { key: "email", header: t("البريد", "Email"), value: (row) => row.email },
        { key: "outcome", header: t("النتيجة", "Outcome"), value: outcomeLabel },
        { key: "message", header: t("ملاحظة", "Note"), value: note },
      ],
      rows: report.results,
    });
  }

  const summary = report?.summary;
  const tiles: [AccessImportOutcome, string][] = [
    ["already_owned", t("لديهم الوصول", "Already have access")],
    ["granted", applied ? t("أُضيف الوصول", "Granted") : t("سيُضاف الوصول", "To grant")],
    ["created_granted", applied ? t("حسابات جديدة", "New accounts") : t("حسابات ستُنشأ", "Accounts to create")],
    ["invalid", t("غير صالح", "Invalid")],
    ["failed", t("فشل", "Failed")],
  ];

  return (
    <Modal open onOpenChange={(open) => !open && onClose()} size="lg"
      title={t("استيراد عملاء من Excel", "Import customers from Excel")}
      description={productTitle ? t(`إضافة «${productTitle}» لقائمة إيميلات`, `Give “${productTitle}” to a list of emails`) : undefined}
      footer={
        <FormActions>
          {applied ? (
            <>
              <Button kind="primary" icon="download" label={t("تنزيل التقرير", "Download report")} onClick={download} />
              <Button kind="ghost" label={t("إغلاق", "Close")} onClick={onClose} />
            </>
          ) : (
            <>
              {report ? (
                <Button kind="primary" icon="check"
                  disabled={run.isPending || !(report.summary.granted + report.summary.created_granted)}
                  label={run.isPending ? t("جارٍ التنفيذ…", "Applying…") : t(`تنفيذ (${report.summary.granted + report.summary.created_granted})`, `Apply (${report.summary.granted + report.summary.created_granted})`)}
                  onClick={() => run.mutate(false)} />
              ) : null}
              <Button kind={report ? "ghost" : "primary"} icon="search"
                disabled={run.isPending || !rows.length || reason.trim().length < 3}
                label={run.isPending && !report ? t("جارٍ الفحص…", "Checking…") : t("فحص الملف", "Check file")}
                onClick={() => run.mutate(true)} />
              <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
            </>
          )}
        </FormActions>
      }>
      <div className="grid gap-3">
        <div className="ma-cell-flex" style={{ gap: "var(--space-3)", flexWrap: "wrap" }}>
          <input ref={input} type="file" hidden accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = ""; }} />
          <Button icon="upload" disabled={run.isPending || !!applied} label={fileName ? t("تغيير الملف", "Change file") : t("اختيار ملف Excel", "Choose Excel file")}
            onClick={() => input.current?.click()} />
          {fileName ? <span className="ma-cell-sub">{fileName} · {parseNote}</span> : (
            <span className="ma-cell-sub">{t("عمود «البريد» مطلوب؛ «الاسم» و«الجوال» اختياريان.", "An “Email” column is required; “Name” and “Phone” are optional.")}</span>
          )}
        </div>
        {!applied ? (
          <Field id="import-reason" type="textarea" rows={2} required label={t("السبب", "Reason")} value={reason}
            onChange={(next) => { setReason(next); setReport(null); }}
            hint={t("يُحفظ مع كل طلب ويظهر في السجل.", "Kept on each order and in the history.")} />
        ) : null}
        {run.error instanceof ApiError && run.error.status === 403 ? (
          <Alert kind="danger" title={t("لا تملك صلاحية المنح الجماعي", "You can't grant access in bulk")}>
            {t(
              "المنح الجماعي يحتاج صلاحيتي «منح الوصول جماعيًا» (admin:access:bulk_grant) وتعديل العملاء (admin:customers:write). اطلبهما من مسؤول الصلاحيات.",
              "Bulk grants need both “Bulk access grant” (admin:access:bulk_grant) and customer write (admin:customers:write). Ask an access admin for them.",
            )}
          </Alert>
        ) : (
          <ErrorAlert error={run.error} />
        )}
        {summary ? (
          <div className="ma-cell-flex" style={{ gap: "var(--space-2)", flexWrap: "wrap" }} role="status">
            {tiles.map(([key, label]) => (
              <span key={key} className="ma-tag">{label}: <strong>{summary[key]}</strong></span>
            ))}
          </div>
        ) : null}
        {report ? (
          <div style={{ maxHeight: 360, overflowY: "auto" }}>
            <DataTable<AccessImportRowResult>
              rows={report.results}
              columns={[
                { key: "row", header: "#", width: "56px", cell: (row) => row.row },
                { key: "email", header: t("البريد", "Email"), cell: (row) => row.email },
                { key: "outcome", header: t("النتيجة", "Outcome"), cell: (row) => <Badge def={badge(row)} /> },
                { key: "message", header: t("ملاحظة", "Note"), cell: note },
              ]}
              empty={t("لا صفوف.", "No rows.")}
            />
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
