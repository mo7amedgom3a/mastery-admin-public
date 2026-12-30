import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { syncWhatsappTemplates, testWhatsappConnection, whatsappKeys, whatsappQueries } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button, Card, Dl, ErrorAlert, Kpi, Loading, PageHead } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { GroupMessages } from "@/features/whatsapp/components/group-messages";
import { MyNumberCard } from "@/features/whatsapp/components/my-number-card";
import { waError, waTime } from "@/features/whatsapp/lib";

/** Is WhatsApp connected, what can be sent, and how the last 7 days went. */
export function WhatsappOverviewPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const overview = useQuery(whatsappQueries.overview());
  const test = useMutation({
    mutationFn: testWhatsappConnection,
    onSuccess: (channel) => toast.success(t("الاتصال يعمل", "Connected"), channel.name ?? String(channel.id)),
    onError: (error) => toast.error(t("تعذّر الاتصال", "Couldn't connect"), waError(error)),
  });
  const sync = useMutation({
    mutationFn: syncWhatsappTemplates,
    onSuccess: ({ count }) => {
      toast.success(t(`حُدّثت القوالب: ${formatNumber(count)}`, `Templates updated: ${formatNumber(count)}`));
      void queryClient.invalidateQueries({ queryKey: whatsappKeys.all });
    },
    onError: (error) => toast.error(t("تعذّر تحديث القوالب", "Couldn't update templates"), waError(error)),
  });
  const data = overview.data;
  const working = data?.enabled && data.configured;
  const messages = data?.messages;
  const arrived = messages ? messages.delivered + messages.read : 0;
  return (
    <>
      <PageHead
        title={t("واتساب", "WhatsApp")}
        sub={t("الرسائل التلقائية على واتساب عبر respond.io، بجانب رسائل البريد.", "Automatic WhatsApp messages through respond.io, beside the e-mails.")}
        actions={
          <>
            <Button icon="refresh" label={t("تحديث القوالب", "Update templates")} disabled={!working || sync.isPending} onClick={() => sync.mutate()} />
            <Button kind="primary" icon="send" href="/whatsapp/automations" label={t("الرسائل التلقائية", "Automatic messages")} />
          </>
        }
      />
      {overview.isLoading ? <Loading /> : null}
      <ErrorAlert error={overview.error} />
      {data && messages ? (
        <div className="ma-em-stack">
          {!data.configured ? (
            <Alert kind="warning" title={t("لم يُضف رمز respond.io بعد", "The respond.io token isn't set yet")}>
              {t("أضف RESPOND_IO_API_TOKEN إلى أسرار الخادم. حتى ذلك الحين لا تُرسل أي رسالة.", "Add RESPOND_IO_API_TOKEN to the server's secrets. Until then nothing is sent.")}
            </Alert>
          ) : !data.enabled ? (
            <Alert kind="warning" title={t("إرسال واتساب متوقف من الإعدادات", "WhatsApp sending is off in the settings")} />
          ) : !data.production ? (
            <Alert kind="info" title={t("بيئة تجريبية", "Test environment")}>
              {t("تصل الرسائل فقط إلى الأرقام في WHATSAPP_ALLOWED_NUMBERS.", "Messages only reach the numbers in WHATSAPP_ALLOWED_NUMBERS.")}
            </Alert>
          ) : null}
          <div className="ma-em-kpis">
            <Kpi label={t("وصلت في 7 أيام", "Delivered in 7 days")} value={formatNumber(arrived)} meta={t(`منها ${formatNumber(messages.read)} قُرئت`, `${formatNumber(messages.read)} of them read`)} />
            <Kpi label={t("بانتظار الإرسال", "Waiting")} value={formatNumber(messages.pending + messages.sending)} />
            <Kpi label={t("فشلت", "Failed")} value={formatNumber(messages.failed)} />
            <Kpi label={t("لم تُرسل", "Not sent")} value={formatNumber(messages.skipped)} meta={t("بلا رقم أو بلا موافقة", "No number or no consent")} />
          </div>
          <div className="ma-wa-studio">
            <Card title={t("الاتصال", "Connection")} actions={<Button sm label={t("فحص الاتصال", "Check connection")} disabled={!working || test.isPending} onClick={() => test.mutate()} />}>
              <Dl
                rows={[
                  [t("الحالة", "Status"), <Badge key="s" def={working ? { label: { ar: "يعمل", en: "On" }, tone: "success" } : { label: { ar: "متوقف", en: "Off" }, tone: "warning" }} />],
                  [t("القناة في respond.io", "respond.io channel"), <span key="c" dir="ltr">{data.channel_id}</span>],
                  [t("القوالب المعتمدة", "Approved templates"), t(`${formatNumber(data.templates.approved)} من ${formatNumber(data.templates.total)}`, `${formatNumber(data.templates.approved)} of ${formatNumber(data.templates.total)}`)],
                  [t("القوالب الخدمية", "Utility templates"), formatNumber(data.templates.utility)],
                  [t("آخر تحديث للقوالب", "Templates updated"), data.last_sync ? waTime(data.last_sync) : "—"],
                ]}
              />
            </Card>
            <MyNumberCard />
          </div>
          <GroupMessages />
        </div>
      ) : null}
    </>
  );
}
