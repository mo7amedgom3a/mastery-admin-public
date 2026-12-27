import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { lmsSyncQueries, type LmsSyncIssue, type LmsSyncResource } from "@/lib/api";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Card, Empty, ErrorAlert, Loading } from "@/components/ui/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { DELIVERY_BADGE, ISSUE_LABEL, OPERATION_LABEL, RESOURCE_LABEL, WORKFLOW_TEXT } from "./shared";
import { SHORT_LIST, ShowAll } from "./show-all";

/** Every kind of record the sync keeps in step, with what still waits or needs a person. */
export function ResourcesCard({ resources }: { resources: LmsSyncResource[] }) {
  const t = useT();
  return (
    <Card flush title={t("البيانات المتزامنة", "Synced data")}>
      <Table data-testid="lms-sync-resources">
        <TableHeader>
          <TableRow>
            <TableHead>{t("النوع", "Data")}</TableHead>
            <TableHead>{t("المزامنة", "Sync")}</TableHead>
            <TableHead>{t("العدد", "Records")}</TableHead>
            <TableHead>{t("ينتظر", "Waiting")}</TableHead>
            <TableHead>{t("يحتاج مراجعة", "Needs review")}</TableHead>
            <TableHead>{t("آخر تغيير", "Last change")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {resources.map((row) => (
            <TableRow key={row.key}>
              <TableCell>{RESOURCE_LABEL[row.key] ? t(RESOURCE_LABEL[row.key].ar, RESOURCE_LABEL[row.key].en) : row.key}</TableCell>
              <TableCell className="ma-cell-sub">{t(WORKFLOW_TEXT[row.workflow].title.ar, WORKFLOW_TEXT[row.workflow].title.en)}</TableCell>
              <TableCell className="ma-num">{formatNumber(row.total)}</TableCell>
              <TableCell className="ma-num">{formatNumber(row.waiting)}</TableCell>
              <TableCell className="ma-num">{formatNumber(row.problems)}</TableCell>
              <TableCell>{formatDateTime(row.changed_at)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

export function DeliveriesCard() {
  const t = useT();
  const deliveries = useQuery(lmsSyncQueries.deliveries());
  const [all, setAll] = useState(false);
  return (
    <Card flush title={t("تغييرات لم تصل إلى LMS بعد", "Changes the LMS doesn't have yet")}
      actions={<ShowAll total={deliveries.data?.length ?? 0} open={all} onToggle={() => setAll(!all)} />}>
      {deliveries.isLoading ? <Loading /> : null}
      <ErrorAlert error={deliveries.error} />
      {deliveries.data?.length === 0 ? <Empty icon="check" text={t("كل التغييرات وصلت إلى LMS.", "The LMS has every change.")} /> : null}
      {deliveries.data?.length ? (
        <Table data-testid="lms-sync-deliveries">
          <TableHeader>
            <TableRow>
              <TableHead>{t("التغيير", "Change")}</TableHead>
              <TableHead>{t("المنتج", "Product")}</TableHead>
              <TableHead>{t("المتعلم", "Learner")}</TableHead>
              <TableHead>{t("نهاية الوصول على الموقع", "Access ends on the site")}</TableHead>
              <TableHead>{t("منذ", "Since")}</TableHead>
              <TableHead>{t("الحالة", "Status")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(all ? deliveries.data : deliveries.data.slice(0, SHORT_LIST)).map((row) => (
              <TableRow key={row.fulfillment_id}>
                <TableCell>{OPERATION_LABEL[row.operation] ? t(OPERATION_LABEL[row.operation].ar, OPERATION_LABEL[row.operation].en) : row.operation}</TableCell>
                <TableCell>{row.product_title ?? "—"}</TableCell>
                <TableCell><AppLink to={`/customers/b2c:${row.customer_id}`}>{t("فتح الحساب", "Open account")}</AppLink></TableCell>
                <TableCell>{row.expires_at ? formatDate(row.expires_at) : t("بلا نهاية", "No end date")}</TableCell>
                <TableCell>{formatDateTime(row.updated_at)}</TableCell>
                <TableCell><Badge def={DELIVERY_BADGE[row.status] ?? { label: { ar: row.status, en: row.status }, tone: "neutral" }} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </Card>
  );
}

export function IssuesCard({ issues }: { issues: LmsSyncIssue[] }) {
  const t = useT();
  if (!issues.length) return null;
  return (
    <Card flush title={t("مشكلات مفتوحة", "Open issues")}>
      <Table data-testid="lms-sync-issues">
        <TableHeader>
          <TableRow>
            <TableHead>{t("المشكلة", "Issue")}</TableHead>
            <TableHead>{t("العدد", "Count")}</TableHead>
            <TableHead>{t("آخر ظهور", "Last seen")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {issues.map((row) => (
            <TableRow key={`${row.issue_type}-${row.severity}`}>
              <TableCell>{ISSUE_LABEL[row.issue_type]
                ? t(ISSUE_LABEL[row.issue_type].ar, ISSUE_LABEL[row.issue_type].en)
                : <bdi dir="ltr">{row.issue_type.replace(/_/g, " ")}</bdi>}</TableCell>
              <TableCell className="ma-num">{formatNumber(row.total)}</TableCell>
              <TableCell>{formatDateTime(row.last_at)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
