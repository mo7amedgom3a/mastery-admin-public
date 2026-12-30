import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { campaignQueries, type CampaignAudience } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Button, ErrorAlert, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { CampaignAudienceForm } from "@/features/emails/components/campaign-audience";

type Props = { audience: CampaignAudience | null; onChange: (audience: CampaignAudience | null) => void; disabled?: boolean; title?: string };

/** Which customers one automatic message is for: everyone, or those who meet the campaigns' filters. */
export function CustomerFilter({ audience, onChange, disabled = false, title }: Props) {
  const t = useT();
  const canFilter = useCan("emailCampaigns.read"); // the filters' options come from the campaigns
  const [draft, setDraft] = useState<CampaignAudience | null>(null);
  const options = useQuery({ ...campaignQueries.options(), enabled: draft !== null });
  return (
    <div className="ma-field">
      <span className="ma-label">{t("لمن تُرسل", "Who gets it")}</span>
      <div className="ma-em-row">
        <span className="ma-em-stat">
          {audience ? t("فقط العملاء الذين يطابقون الفلتر", "Only customers who match the filter") : t("كل عميل تخصه الرسالة", "Every customer the message is about")}
        </span>
        {canFilter && (audience || !disabled) ? (
          <Button sm label={disabled ? t("عرض الفلتر", "See the filter") : audience ? t("تعديل الفلتر", "Edit the filter") : t("تحديد العملاء", "Choose customers")} onClick={() => setDraft(audience ?? {})} />
        ) : null}
        {audience && !disabled ? <Button sm kind="ghost" icon="x" label={t("إزالة الفلتر", "Remove the filter")} onClick={() => onChange(null)} /> : null}
      </div>
      {draft ? (
        <Modal
          open
          onOpenChange={(next) => (next ? null : setDraft(null))}
          size="lg"
          title={title ?? t("من تصله هذه الرسالة على واتساب", "Who gets this message on WhatsApp")}
          footer={
            <>
              {disabled ? null : <Button kind="primary" label={t("استخدام الفلتر", "Use the filter")} onClick={() => { onChange(draft); setDraft(null); }} />}
              <Button kind="ghost" label={t("إغلاق", "Close")} onClick={() => setDraft(null)} />
            </>
          }
        >
          {options.data ? (
            <CampaignAudienceForm audience={draft} onChange={setDraft} options={options.data} disabled={disabled} title={t("الفلاتر", "Filters")} automatic />
          ) : options.error ? (
            <ErrorAlert error={options.error} />
          ) : (
            <Loading />
          )}
        </Modal>
      ) : null}
    </div>
  );
}
