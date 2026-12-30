import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { stopWhatsappBroadcast, whatsappKeys, whatsappQueries, type WaBroadcast } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Badge, Button, Card, type BadgeDef } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { toast } from "@/components/ui/toast";
import { waError, waTime } from "@/features/whatsapp/lib";

const waiting = (row: WaBroadcast) => (row.status === "sending" ? (row.messages.pending ?? 0) : 0);

function state(row: WaBroadcast): BadgeDef {
  if (row.status === "stopped") return { label: { ar: "أُوقفت", en: "Stopped" }, tone: "neutral" };
  return waiting(row) + (row.messages.sending ?? 0) > 0 ? { label: { ar: "قيد الإرسال", en: "Sending" }, tone: "info" } : { label: { ar: "انتهت", en: "Done" }, tone: "success" };
}

/** Messages the marketing assistant sent to a group of customers, and the way to stop one that is still going out. */
export function GroupMessages() {
  const t = useT();
  const queryClient = useQueryClient();
  const canSend = useCan("whatsapp.send");
  const [stopping, setStopping] = useState<WaBroadcast | null>(null);
  const sent = useQuery({
    ...whatsappQueries.broadcasts(),
    refetchInterval: (query) => (query.state.data?.items.some((row) => waiting(row) > 0) ? 15_000 : false),
  });
  const stop = useMutation({
    mutationFn: (id: string) => stopWhatsappBroadcast(id),
    onSuccess: ({ not_sent }) => toast.success(t(`أُوقفت ${formatNumber(not_sent)} رسالة لم تُرسل بعد`, `Held back ${formatNumber(not_sent)} messages`)),
    onError: (error) => toast.error(t("تعذّر الإيقاف", "Couldn't stop it"), waError(error)),
    onSettled: () => {
      setStopping(null);
      void queryClient.invalidateQueries({ queryKey: whatsappKeys.all });
    },
  });
  const columns: Column<WaBroadcast>[] = [
    { key: "name", header: t("الرسالة", "Message"), cell: (row) => <div className="ma-em-type"><span>{row.name}</span><small dir="ltr">{row.template_name}</small></div> },
    { key: "at", header: t("الوقت", "Time"), cell: (row) => <span className="ma-em-stat">{waTime(row.created_at)}</span> },
    { key: "customers", header: t("العملاء", "Customers"), cell: (row) => formatNumber(row.customers) },
    {
      key: "arrived", header: t("وصلت", "Delivered"),
      cell: ({ messages }) => <span className="ma-em-stat">{t(`${formatNumber((messages.delivered ?? 0) + (messages.read ?? 0))}، قُرئت ${formatNumber(messages.read ?? 0)}`, `${formatNumber((messages.delivered ?? 0) + (messages.read ?? 0))}, ${formatNumber(messages.read ?? 0)} read`)}</span>,
    },
    { key: "state", header: t("الحالة", "Status"), cell: (row) => <Badge def={state(row)} /> },
    { key: "stop", header: "", cell: (row) => (canSend && waiting(row) > 0 ? <Button sm label={t("إيقاف", "Stop")} onClick={() => setStopping(row)} /> : null) },
  ];
  return (
    <Card flush title={t("رسائل المجموعات", "Group messages")} actions={<Button sm href="/whatsapp/log?type_key=broadcast" label={t("كل رسالة في السجل", "Each message in the log")} />}>
      <DataTable
        columns={columns}
        rows={sent.data?.items ?? []}
        loading={sent.isLoading}
        error={sent.error}
        exportConfig={false}
        empty={t("لا رسائل بعد. اطلبها من مساعد التسويق، ولا تُرسل قبل موافقتك.", "None yet. Ask the marketing assistant for one; it only goes out after you approve it.")}
      />
      <ConfirmModal
        open={stopping !== null}
        onOpenChange={(open) => (open ? null : setStopping(null))}
        title={t("إيقاف هذه الرسالة؟", "Stop this message?")}
        message={stopping?.name ?? ""}
        description={t("لا تُرسل لمن ينتظرها. ما أُرسل لا يُسحب.", "Those still waiting won't get it. What was sent can't be taken back.")}
        confirmLabel={t("إيقاف", "Stop")}
        loading={stop.isPending}
        onConfirm={() => stopping && stop.mutate(stopping.broadcast_id)}
      />
    </Card>
  );
}
