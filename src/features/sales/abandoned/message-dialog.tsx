import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { campaignKeys, campaignQueries, createCampaign, type AbandonedView, type CampaignAudience } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Button, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { studioError } from "@/features/emails/lib";
import { PRESETS, VIEW_LABEL } from "./labels";

/** Picks a ready message for these customers and opens it as a campaign draft, where it is reviewed and sent. */
export function MessageDialog({ view, audience, onClose }: { view: AbandonedView; audience: CampaignAudience; onClose: () => void }) {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const options = useQuery(campaignQueries.options());
  const presets = PRESETS[view].flatMap((key) => options.data?.presets.filter((item) => item.key === key) ?? []);
  const [chosen, setChosen] = useState(PRESETS[view][0]);
  const [name, setName] = useState(() => `${t(VIEW_LABEL[view].ar, VIEW_LABEL[view].en)} · ${formatDate(new Date().toISOString())}`);
  const create = useMutation({
    mutationFn: () => createCampaign({ name: name.trim(), preset: chosen, audience }),
    onSuccess: (campaign) => {
      void queryClient.invalidateQueries({ queryKey: campaignKeys.all });
      navigate(`/emails/campaigns/${campaign.campaign_id}`);
    },
  });
  return (
    <Modal
      open
      onOpenChange={(open) => (open ? null : onClose())}
      title={t("رسالة إلى هؤلاء العملاء", "E-mail these customers")}
      footer={
        <>
          <Button kind="primary" label={create.isPending ? t("جارٍ التجهيز…", "Preparing…") : t("متابعة إلى الرسالة", "Continue to the message")} disabled={!name.trim() || create.isPending || !presets.length} onClick={() => create.mutate()} />
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
        </>
      }
    >
      <div className="ma-em-stack">
        <p>{t("تُفتح مسودة تعدّل فيها النص والكوبون وترى عدد العملاء. لا يُرسل شيء قبل أن تضغط إرسال.", "A draft opens, where you edit the text and coupon and see how many customers get it. Nothing is sent until you press send.")}</p>
        {view === "unpaid" ? <p className="ma-help">{t("لا تُحتسب عند الإرسال الطلبات الأحدث من ساعتين، فقد يكون العميل ما زال يدفع.", "Orders under 2 hours old don't count when it is sent: the customer may still be paying.")}</p> : null}
        {options.isLoading ? <Loading /> : null}
        <div className="ma-em-presets" role="group" aria-label={t("نوع الرسالة", "Type of e-mail")}>
          {presets.map((item) => (
            <button key={item.key} type="button" className="ma-em-var" aria-pressed={chosen === item.key} onClick={() => setChosen(item.key)}>
              <strong>{item.title}</strong>
              <span>{item.description}</span>
            </button>
          ))}
        </div>
        <Field id="abandoned-name" label={t("اسم الحملة (يراه الفريق فقط)", "Campaign name (only the team sees it)")} value={name} onChange={setName} required maxLength={200} />
        <ErrorAlert error={studioError(create.error)?.message ?? options.error} />
      </div>
    </Modal>
  );
}
