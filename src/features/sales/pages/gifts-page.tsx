import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { giftsKeys, listGifts, resendGift, type Gift } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { dateValue } from "@/lib/export/columns";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, ErrorAlert, PageHead } from "@/components/ui/kit";
import { type Column } from "@/components/ui/data-table";
import { PagedList, type ListFilter } from "@/components/ui/paged-list";
import { toast } from "@/components/ui/toast";

import { GiftRecipientDialog } from "../components/gift-recipient-dialog";
import { GiftTiers } from "../components/gift-tiers";
import { GIFT_STATUS } from "../gift-status";

/** Products and plans customers bought for other people. */
export default function GiftsPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const canEdit = useCan("orders.write");
  const canSeeTiers = useCan("giftTiers.read");
  const [editing, setEditing] = useState<Gift | null>(null);
  const resend = useMutation({
    mutationFn: (gift: Gift) => resendGift(gift.gift_id),
    onSuccess: () => {
      toast.success(t("أُرسلت الهدية مجددًا", "Gift e-mailed again"));
      void queryClient.invalidateQueries({ queryKey: giftsKeys.all });
    },
  });
  const statusLabel = (status: Gift["status"]) => t(GIFT_STATUS[status].label.ar, GIFT_STATUS[status].label.en);

  const columns: Column<Gift>[] = [
    {
      key: "product", header: t("الهدية", "Gift"), exportValue: (row) => row.product_title,
      cell: (row) => (
        <AppLink className="ma-link ma-link--plain" to={`/sales/orders/${encodeURIComponent(`b2c:${row.order_id}`)}`}>
          <span className="ma-cell-main">{row.product_title}</span>
          <span className="ma-cell-sub">
            {row.billing_interval === "year" ? t("اشتراك سنة", "One-year plan") : row.billing_interval === "month" ? t("اشتراك شهر", "One-month plan") : t("تفاصيل الطلب", "Order")}
          </span>
        </AppLink>
      ),
    },
    {
      key: "sender", header: t("من", "From"), exportValue: (row) => row.sender_email ?? row.sender_name,
      cell: (row) => (
        <AppLink className="ma-link ma-link--plain" to={`/customers/${row.sender_customer_id}`}>
          <span className="ma-cell-main"><bdi>{row.sender_name}</bdi></span>
          <span className="ma-cell-sub"><bdi>{row.sender_email ?? "—"}</bdi></span>
        </AppLink>
      ),
    },
    {
      key: "recipient", header: t("إلى", "To"), exportValue: (row) => row.recipient_email,
      cell: (row) => (
        <>
          <span className="ma-cell-main"><bdi>{row.recipient_name}</bdi></span>
          <span className="ma-cell-sub"><bdi>{row.recipient_email}</bdi></span>
          {row.accepted_by ? <AppLink className="ma-link" to={`/customers/${row.accepted_by}`}>{t("الحساب الذي فتحها", "Account that opened it")}</AppLink> : null}
        </>
      ),
    },
    { key: "paid", header: t("دُفعت", "Paid"), exportKind: "datetime", exportValue: (row) => dateValue(row.paid_at), cell: (row) => (row.paid_at ? formatDate(row.paid_at) : "—") },
    {
      key: "emailed", header: t("آخر رسالة", "Last e-mail"), exportKind: "datetime", exportValue: (row) => dateValue(row.last_emailed_at),
      cell: (row) => (row.last_emailed_at ? <>{formatDateTime(row.last_emailed_at)}<span className="ma-cell-sub">{t(`أُرسلت ${row.emails_sent} مرة`, `Sent ${row.emails_sent}×`)}</span></> : t("لم تُرسل بعد", "Not sent yet")),
    },
    { key: "accepted", header: t("فُتحت في", "Opened"), exportKind: "datetime", exportValue: (row) => dateValue(row.accepted_at), cell: (row) => (row.accepted_at ? formatDate(row.accepted_at) : "—") },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => statusLabel(row.status), cell: (row) => <Badge def={GIFT_STATUS[row.status]} /> },
    ...(canEdit
      ? [{
          key: "actions", header: t("إجراءات", "Actions"), exportable: false,
          cell: (row: Gift) =>
            row.status === "sent" ? (
              <span className="flex flex-wrap gap-2">
                <Button sm label={t("إعادة الإرسال", "Resend")} disabled={!row.can_resend || resend.isPending} onClick={() => resend.mutate(row)} />
                <Button sm label={t("تصحيح البريد", "Correct address")} onClick={() => setEditing(row)} />
              </span>
            ) : null,
        } satisfies Column<Gift>]
      : []),
  ];

  const filters: ListFilter[] = [
    {
      key: "status",
      label: t("كل المدفوعة", "All paid"),
      options: (Object.keys(GIFT_STATUS) as Gift["status"][]).map((value) => ({ value, label: statusLabel(value) })),
    },
  ];

  return (
    <>
      <PageHead
        title={t("الهدايا", "Gifts")}
        sub={t("ما اشتراه العملاء لغيرهم. يبدأ الوصول عندما يفتح صاحب الهدية رابطها.", "What customers bought for other people. Access starts when the recipient opens the link.")}
      />
      <ErrorAlert error={resend.error} title={t("تعذّرت إعادة الإرسال", "Could not send again")} />
      <PagedList
        queryKeyBase={giftsKeys.all}
        fetchPage={({ query, offset, limit, filters: selected }) => listGifts({ query, status: (selected.status || undefined) as never, limit, offset })}
        columns={columns}
        searchPlaceholder={t("ابحث بالمُرسل أو المستلم أو المنتج…", "Search sender, recipient or product…")}
        filters={filters}
        empty={t("لا هدايا بعد.", "No gifts yet.")}
        exportConfig={{ filename: "gifts", title: t("الهدايا", "Gifts"), pdf: true, fetchSize: 100 }}
      />
      {canSeeTiers ? <GiftTiers /> : null}
      {editing ? <GiftRecipientDialog gift={editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
