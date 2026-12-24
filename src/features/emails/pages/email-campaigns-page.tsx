import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";

import { campaignKeys, campaignQueries, createCampaign, type CampaignAudience, type CampaignRow, type CampaignStatus } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, Card, ErrorAlert, Field, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { CAMPAIGN_STATUS, askAgent } from "@/features/emails/campaigns";
import { studioError } from "@/features/emails/lib";

const PAGE = 25;
const STATUSES = Object.keys(CAMPAIGN_STATUS) as CampaignStatus[];

/** `?new=1` opens the dialog; `email` starts a message to one customer, `status` a reminder about such orders. */
function startOf(params: URLSearchParams): { preset: string; audience?: CampaignAudience } {
  const email = params.get("email");
  if (email) return { preset: "blank", audience: { mode: "list", emails: [email] } };
  const status = params.get("status");
  if (status) return { preset: "unpaid_order", audience: { order_statuses: status.split(","), order_days: 30 } };
  return { preset: "unpaid_order" };
}

/** Campaigns and reminders staff send to groups of customers. */
export function EmailCampaignsPage() {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canWrite = useCan("emailCampaigns.write");
  const canAsk = useCan("agents.use");
  const [params, setParams] = useSearchParams();
  const start = startOf(params);
  const [status, setStatus] = useState<CampaignStatus | "all">("all");
  const [aboutOrder, setAboutOrder] = useState(false);
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [name, setName] = useState("");
  const [preset, setPreset] = useState(start.preset);
  const creating = canWrite && params.get("new") === "1";
  const list = useQuery({
    ...campaignQueries.list({ status: status === "all" ? undefined : status, about_order: aboutOrder, q: query.trim() || undefined, limit: PAGE, offset }),
    placeholderData: keepPreviousData,
  });
  const options = useQuery(campaignQueries.options());

  const close = () => setParams({}, { replace: true });
  const create = useMutation({
    mutationFn: () => createCampaign({ name: name.trim(), preset, audience: start.audience }),
    onSuccess: (campaign) => {
      void queryClient.invalidateQueries({ queryKey: campaignKeys.all });
      navigate(`/emails/campaigns/${campaign.campaign_id}`);
    },
  });

  const columns: Column<CampaignRow>[] = [
    {
      key: "name",
      header: t("الحملة", "Campaign"),
      cell: (row) => (
        <div className="ma-em-type">
          <AppLink to={`/emails/campaigns/${row.campaign_id}`}>{row.name}</AppLink>
          <small>{row.message.subject || t("بلا عنوان بعد", "No subject yet")}</small>
        </div>
      ),
    },
    { key: "status", header: t("الحالة", "Status"), cell: (row) => <Badge def={CAMPAIGN_STATUS[row.status]} /> },
    { key: "sent", header: t("أُرسلت", "Sent"), cell: (row) => <span className="ma-em-stat">{formatNumber(row.counts.sent)}</span> },
    { key: "pending", header: t("بالانتظار", "Waiting"), cell: (row) => <span className="ma-em-stat">{formatNumber(row.status === "cancelled" ? 0 : row.counts.pending)}</span> },
    { key: "by", header: t("أنشأها", "Created by"), cell: (row) => row.created_by_name ?? "—" },
    { key: "updated", header: t("آخر تعديل", "Updated"), cell: (row) => <span className="ma-em-stat">{formatDateTime(row.updated_at)}</span> },
  ];
  const total = list.data?.total ?? 0;

  return (
    <>
      <PageHead
        title={t("الحملات والتذكيرات", "Campaigns & reminders")}
        sub={t("اختر مجموعة من العملاء، مثل من لم يكمل الدفع، واكتب لهم رسالة وأرسلها الآن أو في موعد تحدده.", "Choose a group of customers, such as those who didn't finish paying, write to them, and send now or later.")}
        actions={
          <>
            {canAsk && canWrite ? (
              <Button icon="sparkle" label={t("اطلب من المساعد", "Ask the assistant")} onClick={() => askAgent(t("جهّز تذكيرًا للعملاء الذين ", "Prepare a reminder for customers who "))} />
            ) : null}
            {canWrite ? <Button kind="primary" icon="plus" label={t("حملة جديدة", "New campaign")} onClick={() => setParams({ new: "1" })} /> : null}
          </>
        }
      />
      <Card flush>
        <DataTable
          columns={columns}
          rows={list.data?.items ?? []}
          loading={list.isLoading}
          error={list.error}
          exportConfig={false}
          showColumnToggle={false}
          empty={t("لا حملات هنا بعد.", "No campaigns here yet.")}
          toolbar={
            <>
              <input
                className="ma-input"
                type="search"
                value={query}
                placeholder={t("ابحث باسم الحملة…", "Search by name…")}
                aria-label={t("ابحث باسم الحملة", "Search by name")}
                onChange={(event) => { setQuery(event.target.value); setOffset(0); }}
              />
              <div className="ma-em-chips" role="group" aria-label={t("النوع", "Kind")}>
                {[false, true].map((value) => (
                  <button key={String(value)} type="button" className="ma-chip" aria-pressed={aboutOrder === value} onClick={() => { setAboutOrder(value); setOffset(0); }}>
                    {value ? t("تذكيرات من صفحة الطلب", "From an order's page") : t("الحملات", "Campaigns")}
                  </button>
                ))}
              </div>
              <div className="ma-em-chips" role="group" aria-label={t("الحالة", "Status")}>
                {(["all", ...STATUSES] as const).map((value) => (
                  <button key={value} type="button" className="ma-chip" aria-pressed={status === value} onClick={() => { setStatus(value); setOffset(0); }}>
                    {value === "all" ? t("الكل", "All") : t((CAMPAIGN_STATUS[value].label as { ar: string }).ar, (CAMPAIGN_STATUS[value].label as { en: string }).en)}
                  </button>
                ))}
              </div>
            </>
          }
          footer={total > PAGE ? <Pager offset={offset} limit={PAGE} total={total} onChange={setOffset} /> : null}
        />
      </Card>

      <Modal
        open={creating}
        onOpenChange={(open) => (open ? null : close())}
        title={start.audience?.emails ? t("رسالة إلى عميل", "E-mail a customer") : t("حملة جديدة", "New campaign")}
        footer={
          <>
            <Button kind="primary" label={t("إنشاء المسودة", "Create draft")} disabled={!name.trim() || create.isPending} onClick={() => create.mutate()} />
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={close} />
          </>
        }
      >
        <div className="ma-em-stack">
          <p>{start.audience?.emails ? start.audience.emails.join("، ") : t("تبدأ مسودة. لا يُرسل شيء قبل أن تراجعها وتضغط إرسال.", "It starts as a draft. Nothing is sent until you review it and press send.")}</p>
          <Field id="campaign-name" label={t("الاسم (يراه الفريق فقط)", "Name (only the team sees it)")} value={name} onChange={setName} required maxLength={200} />
          <div className="ma-field">
            <span className="ma-label">{t("ابدأ من", "Start from")}</span>
            <div className="ma-em-presets" role="group" aria-label={t("ابدأ من", "Start from")}>
              {(options.data?.presets ?? []).map((item) => (
                <button key={item.key} type="button" className="ma-em-var" aria-pressed={preset === item.key} onClick={() => setPreset(item.key)}>
                  <strong>{item.title}</strong>
                  <span>{item.description}</span>
                </button>
              ))}
            </div>
            {start.audience ? <span className="ma-help">{t("يؤخذ النص من النموذج، والعملاء كما اخترتهم.", "The text comes from the template; the customers stay as you chose.")}</span> : null}
          </div>
          <ErrorAlert error={studioError(create.error)?.message ?? options.error} />
        </div>
      </Modal>
    </>
  );
}

export function Pager({ offset, limit, total, onChange }: { offset: number; limit: number; total: number; onChange: (offset: number) => void }) {
  const t = useT();
  return (
    <div className="ma-em-row ma-em-pager">
      <span className="ma-em-stat">
        {formatNumber(offset + 1)}–{formatNumber(Math.min(offset + limit, total))} {t("من", "of")} {formatNumber(total)}
      </span>
      <Button sm label={t("السابق", "Previous")} disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))} />
      <Button sm label={t("التالي", "Next")} disabled={offset + limit >= total} onClick={() => onChange(offset + limit)} />
    </div>
  );
}
