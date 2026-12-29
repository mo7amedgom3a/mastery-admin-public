import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiDate } from "@/lib/dates";
import { cancelScheduledAccess, listScheduledAccess, ordersKeys, scheduledAccessKey, type ScheduledAccessChange } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Button, Card, ErrorAlert } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { DAY_MS, useRefreshEntitlements } from "@/features/entitlements/components/entitlement-model";

const REFRESH_MS = 60_000;
/** How long a change that could not be carried out stays on the page. */
const SHOW_FAILED_MS = 30 * DAY_MS;

const isWaiting = (row: ScheduledAccessChange) => row.status === "pending" || row.status === "running";

/** Products waiting to be added to or removed from the customer, and those that could not be. Hidden when there are none. */
export function ScheduledAccessCard({ customerRef }: { customerRef: string }) {
  const t = useT();
  const canCancel = useCan("subscribersManage.manage");
  const queryClient = useQueryClient();
  const refreshAccess = useRefreshEntitlements();
  const [cancelling, setCancelling] = useState<ScheduledAccessChange | null>(null);
  const [openedAt] = useState(() => Date.now());
  const changes = useQuery({
    queryKey: scheduledAccessKey(customerRef),
    queryFn: () => listScheduledAccess(customerRef),
    refetchInterval: (query) => (query.state.data?.some(isWaiting) ? REFRESH_MS : false),
  });
  const cancel = useMutation({
    mutationFn: (row: ScheduledAccessChange) => cancelScheduledAccess(customerRef, row.change_id),
    onSuccess: (rows) => {
      queryClient.setQueryData(scheduledAccessKey(customerRef), rows);
      setCancelling(null);
      toast.success(t("أُلغيت الجدولة", "Schedule cancelled"));
    },
  });

  // One was carried out while the page was open: show the customer's new access.
  const finished = changes.data?.filter((row) => row.status === "done").length;
  const seen = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (finished === undefined || finished === seen.current) return;
    const first = seen.current === undefined;
    seen.current = finished;
    if (first) return;
    refreshAccess();
    void queryClient.invalidateQueries({ queryKey: ordersKeys.all });
  }, [finished, refreshAccess, queryClient]);

  const rows = (changes.data ?? []).filter((row) => isWaiting(row) || (row.status === "failed" && openedAt - apiDate(row.finished_at ?? row.run_at).getTime() < SHOW_FAILED_MS));
  if (changes.error) return <div className="ma-section-gap"><ErrorAlert error={changes.error} title={t("تعذّر تحميل التغييرات المجدولة", "Couldn't load the scheduled changes")} /></div>;
  if (!rows.length) return null;
  const titleOf = (row: ScheduledAccessChange) => row.title || row.slug;

  return (
    <Card className="ma-section-gap" title={t("تغييرات مجدولة", "Scheduled changes")}>
      <DataTable<ScheduledAccessChange> rows={rows} exportConfig={false} showColumnToggle={false} columns={[
        {
          key: "product",
          header: t("المنتج", "Product"),
          cell: (row) => <span className="block"><bdi className="ma-cell-main">{titleOf(row)}</bdi><span className="ma-cell-sub block"><bdi>{row.reason}</bdi></span></span>,
        },
        {
          key: "action",
          header: t("الإجراء", "Action"),
          cell: (row) => <Badge def={row.action === "grant" ? { label: { ar: "إضافة", en: "Add" }, tone: "success" } : { label: { ar: "حذف", en: "Remove" }, tone: "danger" }} />,
        },
        { key: "date", header: t("التاريخ", "Date"), cell: (row) => <span className="block whitespace-nowrap" title={formatDateTime(row.run_at)}>{formatDate(row.run_at)}{row.access_until ? <span className="ma-cell-sub block">{t("حتى", "until")} <bdi>{formatDate(row.access_until)}</bdi></span> : null}</span> },
        { key: "by", header: t("بواسطة", "By"), cell: (row) => <bdi>{row.created_by_name}</bdi> },
        {
          key: "status",
          header: t("الحالة", "Status"),
          cell: (row) => row.status === "failed"
            ? <span className="block"><Badge def={{ label: { ar: "لم يُنفَّذ", en: "Not done" }, tone: "danger" }} />{row.message ? <span className="ma-cell-sub block"><bdi>{row.message}</bdi></span> : null}</span>
            : <Badge def={{ label: { ar: "بانتظار موعده", en: "Waiting" }, tone: "warning" }} />,
        },
        {
          key: "actions",
          header: "",
          align: "end",
          cell: (row) => canCancel && row.status === "pending"
            ? <Button sm kind="ghost" label={t("إلغاء الجدولة", "Cancel schedule")} aria-label={`${t("إلغاء الجدولة", "Cancel schedule")} ${titleOf(row)}`} onClick={() => { cancel.reset(); setCancelling(row); }} />
            : null,
        },
      ]} />
      <ConfirmModal
        open={cancelling !== null}
        onOpenChange={(open) => !open && setCancelling(null)}
        title={t("إلغاء هذه الجدولة؟", "Cancel this schedule?")}
        message={cancelling ? titleOf(cancelling) : ""}
        description={cancel.error ? cancel.error.message : cancelling?.action === "revoke"
          ? t("يبقى المنتج لدى العميل.", "The customer keeps the product.")
          : t("لن يُضاف المنتج للعميل.", "The product will not be added.")}
        confirmLabel={t("إلغاء الجدولة", "Cancel schedule")}
        cancelLabel={t("رجوع", "Back")}
        loading={cancel.isPending}
        onConfirm={() => cancelling && cancel.mutate(cancelling)}
      />
    </Card>
  );
}
