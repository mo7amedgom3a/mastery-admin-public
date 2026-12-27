import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";

import {
  campaignKeys,
  campaignQueries,
  checkCampaign,
  controlCampaign,
  deleteCampaign,
  duplicateCampaign,
  previewCampaign,
  saveCampaign,
  sendCampaign,
  testCampaign,
  type CampaignCheck,
  type CampaignDetail,
  type CampaignOptions,
  type CampaignRecipient,
  type RecipientStatus,
} from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, ErrorAlert, Field, Kpi, Loading, PageHead } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { AudienceCount, CampaignAudienceForm } from "@/features/emails/components/campaign-audience";
import { CampaignMessageForm } from "@/features/emails/components/campaign-message";
import { CouponOffers } from "@/features/emails/components/coupon-offers";
import { EmailPreviewPane } from "@/features/emails/components/email-preview";
import { CAMPAIGN_STATUS, RECIPIENT_STATUS, SKIP_REASON, UNPAID, askAgent, cleanAudience, useDebounced } from "@/features/emails/campaigns";
import { studioError } from "@/features/emails/lib";
import { Pager } from "@/features/emails/pages/email-campaigns-page";

/** One campaign: a draft is edited here, a sent one shows its progress. */
export function EmailCampaignPage() {
  const id = useParams().campaignId ?? "";
  const t = useT();
  const campaign = useQuery(campaignQueries.item(id));
  const options = useQuery(campaignQueries.options());
  if (campaign.isLoading || options.isLoading) return <Loading />;
  if (!campaign.data || !options.data) return <ErrorAlert error={campaign.error ?? options.error ?? t("غير موجودة", "Not found")} />;
  // Remount on each saved revision so the form starts from what is stored.
  return campaign.data.status === "draft" ? (
    <CampaignEditor key={`${id}:${campaign.data.revision}`} campaign={campaign.data} options={options.data} />
  ) : (
    <CampaignProgress key={id} campaign={campaign.data} />
  );
}

function useCampaignCache(id: string) {
  const queryClient = useQueryClient();
  return (next?: CampaignDetail) => {
    if (next) queryClient.setQueryData(campaignKeys.item(id), next);
    void queryClient.invalidateQueries({ queryKey: [...campaignKeys.all, "list"] });
    void queryClient.invalidateQueries({ queryKey: campaignKeys.item(id) });
  };
}

function useDuplicate(id: string) {
  const t = useT();
  const navigate = useNavigate();
  const refresh = useCampaignCache(id);
  return useMutation({
    mutationFn: () => duplicateCampaign(id),
    onSuccess: (copy) => {
      refresh();
      toast.success(t("نُسخت إلى مسودة جديدة", "Copied into a new draft"));
      navigate(`/emails/campaigns/${copy.campaign_id}`);
    },
    onError: (error) => toast.error(t("تعذّر النسخ", "Couldn't copy"), studioError(error)?.message),
  });
}

// ---------------------------------------------------------------- editor

function CampaignEditor({ campaign, options }: { campaign: CampaignDetail; options: CampaignOptions }) {
  const t = useT();
  const navigate = useNavigate();
  const id = campaign.campaign_id;
  const refresh = useCampaignCache(id);
  const canWrite = useCan("emailCampaigns.write");
  const canSend = useCan("emailCampaigns.send");
  const canTest = useCan("emailCampaigns.test");
  const canStudio = useCan("emails.read");
  const canAsk = useCan("agents.use");
  const [name, setName] = useState(campaign.name);
  const [audience, setAudience] = useState(campaign.audience);
  const [message, setMessage] = useState(campaign.message);
  const [replace, setReplace] = useState(false);
  const [checked, setChecked] = useState<CampaignCheck | null>(null);
  const [removing, setRemoving] = useState(false);

  const who = cleanAudience(audience);
  const audienceDirty = JSON.stringify(who) !== JSON.stringify(cleanAudience(campaign.audience));
  const messageDirty = replace || JSON.stringify(message) !== JSON.stringify(campaign.message);
  const dirty = audienceDirty || messageDirty || name.trim() !== campaign.name;
  const formLocked = campaign.custom_html && !replace;
  const counting = useDebounced(JSON.stringify(who), 500);
  const count = useQuery({
    ...campaignQueries.audience(id, campaign.category, JSON.parse(counting)),
    placeholderData: keepPreviousData,
    enabled: canWrite,
  });

  const store = async () => {
    if (!dirty) return campaign;
    return saveCampaign(id, {
      revision: campaign.revision,
      name: name.trim(),
      audience: audienceDirty ? who : undefined,
      message: messageDirty ? message : undefined,
      replace_html: replace,
    });
  };
  const failed = (title: string) => (error: unknown) => {
    // Also after a failed test or check: the save before it went through, so the stored revision moved on.
    refresh();
    toast.error(title, studioError(error)?.message);
  };
  const save = useMutation({
    mutationFn: store,
    onSuccess: (next) => {
      refresh(next);
      toast.success(t("حُفظت", "Saved"));
    },
    onError: failed(t("تعذّر الحفظ", "Couldn't save")),
  });
  // Both act on what is stored, so the form is saved first. The dialog lives in the page's state: it is opened
  // before the save is shown, and the editor remounts only once it closes.
  const review = useMutation({
    mutationFn: async () => {
      const saved = await store();
      return { saved, check: await checkCampaign(id) };
    },
    onSuccess: ({ check }) => setChecked(check),
    onError: failed(t("تعذّر الفحص", "Couldn't check the campaign")),
  });
  const test = useMutation({
    mutationFn: async () => {
      const saved = await store();
      return { saved, sent: await testCampaign(id) };
    },
    onSuccess: ({ saved, sent }) => {
      toast.success(t("أُرسلت نسخة تجريبية", "Test sent"), sent.sent_to);
      refresh(saved);
    },
    onError: failed(t("تعذّر إرسال التجربة", "Couldn't send the test")),
  });
  const remove = useMutation({
    mutationFn: () => deleteCampaign(id),
    onSuccess: () => {
      refresh();
      navigate("/emails/campaigns", { replace: true });
    },
    onError: failed(t("تعذّر الحذف", "Couldn't delete")),
  });
  const duplicate = useDuplicate(id);
  const busy = save.isPending || review.isPending || test.isPending;

  return (
    <>
      <PageHead
        back={{ href: "/emails/campaigns", label: t("الحملات والتذكيرات", "Campaigns & reminders") }}
        title={campaign.name}
        status={<Badge def={CAMPAIGN_STATUS.draft} />}
        actions={
          <>
            {canAsk && canWrite ? (
              <Button
                icon="sparkle"
                label={t("اطلب من المساعد", "Ask the assistant")}
                onClick={() => askAgent(t(`في الحملة «${campaign.name}» (${id}): `, `In the campaign “${campaign.name}” (${id}): `))}
              />
            ) : null}
            {canTest ? <Button icon="mail" label={t("أرسل تجربة لي", "Send me a test")} disabled={busy} onClick={() => test.mutate()} /> : null}
            {canWrite ? <Button icon="check" label={t("حفظ", "Save")} disabled={!dirty || busy || !name.trim()} onClick={() => save.mutate()} /> : null}
            {canSend ? <Button kind="primary" icon="mail" label={t("مراجعة وإرسال", "Review and send")} disabled={busy || !name.trim()} onClick={() => review.mutate()} /> : null}
          </>
        }
      />

      <div className="ma-studio ma-em-campaign">
        <div className="ma-em-stack">
          <Card>
            <Field id="campaign-name" label={t("اسم الحملة (يراه الفريق فقط)", "Campaign name (only the team sees it)")} value={name} onChange={setName} maxLength={200} disabled={!canWrite} required />
          </Card>
          <CampaignAudienceForm audience={audience} onChange={setAudience} options={options} disabled={!canWrite} />
          {formLocked ? (
            <Card title={t("2. الرسالة", "2. The message")}>
              <Alert kind="info" title={t("عُدّلت هذه الرسالة في المحرر المتقدم", "This message was edited in the advanced editor")}>
                <p>{t("ستُرسل كما تظهر في المعاينة. الكتابة هنا تستبدل ذلك التعديل.", "It is sent as the preview shows. Writing here replaces that edit.")}</p>
                <div className="ma-em-row">
                  {canStudio ? <Button sm icon="edit" href={`/emails/templates/${campaign.template_id}/studio`} label={t("افتح المحرر المتقدم", "Open the advanced editor")} /> : null}
                  {canWrite ? <Button sm kind="ghost" label={t("اكتبها هنا من جديد", "Write it here again")} onClick={() => setReplace(true)} /> : null}
                </div>
              </Alert>
            </Card>
          ) : (
            <CampaignMessageForm message={message} onChange={setMessage} placeholders={options.placeholders} disabled={!canWrite} />
          )}
          <Card title={t("3. كوبون للعملاء (اختياري)", "3. A coupon for the customers (optional)")}>
            <CouponOffers
              offers={message.coupons ?? []}
              onChange={(coupons) => setMessage((current) => ({ ...current, coupons }))}
              required={message.coupon_required ?? false}
              onRequired={(coupon_required) => setMessage((current) => ({ ...current, coupon_required }))}
              disabled={!canWrite}
            />
            {formLocked && message.coupons?.length ? (
              <Alert kind="info" title={t("ضع {{ coupon.code }} في المحرر المتقدم", "Put {{ coupon.code }} in the advanced editor")}>
                {t("الرسالة معدّلة هناك، فلا يُضاف الكوبون إليها تلقائيًا.", "The message was edited there, so the coupon isn't added to it for you.")}
              </Alert>
            ) : null}
          </Card>
          <div className="ma-em-row">
            {canWrite ? <Button sm kind="ghost" icon="copy" label={t("نسخ الحملة", "Duplicate")} disabled={duplicate.isPending} onClick={() => duplicate.mutate()} /> : null}
            {canStudio && !formLocked ? <Button sm kind="ghost" icon="edit" href={`/emails/templates/${campaign.template_id}/studio`} label={t("المحرر المتقدم (HTML)", "Advanced editor (HTML)")} /> : null}
            {canWrite ? <Button sm kind="ghost" icon="trash" label={t("حذف المسودة", "Delete draft")} onClick={() => setRemoving(true)} /> : null}
          </div>
        </div>

        <div className="ma-em-stack ma-em-side">
          <AudienceCount preview={count.data} error={count.error} loading={count.isFetching} unpaid={who.mode !== "list" && Boolean(who.order_statuses?.some((status) => UNPAID.includes(status)))} />
          <Card title={t("المعاينة (ببيانات تجريبية)", "Preview (sample data)")}>
            <EmailPreviewPane input={formLocked ? null : message} render={(body, signal) => previewCampaign(id, body, signal)} showText={false} startWidth="mobile" />
          </Card>
        </div>
      </div>

      {checked ? (
        <SendDialog
          check={checked}
          onClose={() => {
            setChecked(null);
            refresh(review.data?.saved);
          }}
          onSent={refresh}
        />
      ) : null}
      <ConfirmModal
        open={removing}
        onOpenChange={setRemoving}
        title={t("حذف المسودة؟", "Delete the draft?")}
        message={campaign.name}
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

function SendDialog({ check, onClose, onSent }: { check: CampaignCheck; onClose: () => void; onSent: (next: CampaignDetail) => void }) {
  const t = useT();
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState("");
  const id = check.campaign.campaign_id;
  const send = useMutation({
    mutationFn: () =>
      sendCampaign(id, {
        revision: check.campaign.revision,
        expected_count: check.count,
        scheduled_at: when === "later" ? new Date(at).toISOString() : null,
      }),
    onSuccess: (next) => {
      toast.success(when === "later" ? t("جُدولت الحملة", "Campaign scheduled") : t("بدأ الإرسال", "Sending started"));
      onSent(next);
    },
  });
  const blocked = check.problems.length > 0;
  // Without a coupon some get no e-mail. Known only when every customer was counted.
  const reach = check.coupons?.required && check.coupons.counted >= check.count ? check.count - check.coupons.none : check.count;
  return (
    <Modal
      open
      onOpenChange={(open) => (open ? null : onClose())}
      title={blocked ? t("لا يمكن الإرسال بعد", "Not ready to send") : t(`إرسال إلى ${formatNumber(reach)} عميل؟`, `Send to ${formatNumber(reach)} customers?`)}
      footer={
        <>
          {blocked ? null : (
            <Button
              kind="primary"
              icon="mail"
              label={when === "later" ? t("جدولة الإرسال", "Schedule") : t(`أرسل إلى ${formatNumber(reach)}`, `Send to ${formatNumber(reach)}`)}
              disabled={send.isPending || (when === "later" && !at)}
              onClick={() => send.mutate()}
            />
          )}
          <Button kind="ghost" label={blocked ? t("العودة للتعديل", "Back to editing") : t("إلغاء", "Cancel")} onClick={onClose} />
        </>
      }
    >
      <div className="ma-em-stack">
        <p>{check.campaign.message.subject}</p>
        {blocked ? (
          <ul className="ma-em-findings">
            {check.problems.map((problem) => (
              <li key={problem} className="is-error">{problem}</li>
            ))}
          </ul>
        ) : (
          <>
            <div className="ma-em-seg" role="group" aria-label={t("موعد الإرسال", "When to send")}>
              <button type="button" aria-pressed={when === "now"} onClick={() => setWhen("now")}>{t("الآن", "Now")}</button>
              <button type="button" aria-pressed={when === "later"} onClick={() => setWhen("later")}>{t("في موعد", "At a time")}</button>
            </div>
            {when === "later" ? (
              <Field
                id="send-at"
                type="datetime-local"
                label={t("الموعد (بتوقيت جهازك)", "Time (your device's time zone)")}
                hint={t("تُحسب قائمة العملاء من جديد عند الموعد.", "The list of customers is worked out again at that time.")}
                value={at}
                onChange={setAt}
              />
            ) : null}
            {check.opted_out ? <p className="ma-em-stat">{t(`${formatNumber(check.opted_out)} أوقفوا هذه الرسائل ولن تصلهم.`, `${formatNumber(check.opted_out)} opted out and won't get it.`)}</p> : null}
            {check.coupons ? <CouponCounts coupons={check.coupons} total={check.count} /> : null}
            <p className="ma-em-stat">{t("منهم: ", "Including: ")}{check.sample.map((person) => person.full_name || person.email).join("، ")}</p>
            <p className="ma-em-stat">{t("تُرسل الرسائل بالتدريج، ويمكنك إيقافها في أي وقت.", "The e-mails go out gradually; you can stop them at any time.")}</p>
          </>
        )}
        <ErrorAlert error={studioError(send.error)?.message} />
      </div>
    </Modal>
  );
}

function CouponCounts({ coupons, total }: { coupons: NonNullable<CampaignCheck["coupons"]>; total: number }) {
  const t = useT();
  return (
    <div className="ma-field">
      <span className="ma-label">{t("الكوبون الذي سيصل كل عميل", "The coupon each customer gets")}</span>
      <ul className="ma-em-people">
        {coupons.items.map((item) => (
          <li key={item.code}>
            <span><strong><bdi>{item.code}</bdi></strong> · {t(`${formatNumber(item.count)} عميل`, `${formatNumber(item.count)} customers`)}</span>
          </li>
        ))}
        {coupons.none ? (
          <li>
            <span>
              {t("بلا كوبون", "No coupon")} · {t(`${formatNumber(coupons.none)} عميل`, `${formatNumber(coupons.none)} customers`)}
              {coupons.required ? t(" (لن تصلهم الرسالة)", " (they won't get the e-mail)") : null}
            </span>
          </li>
        ) : null}
      </ul>
      {total > coupons.counted ? <span className="ma-help">{t(`محسوب لأول ${formatNumber(coupons.counted)} عميل.`, `Worked out for the first ${formatNumber(coupons.counted)} customers.`)}</span> : null}
    </div>
  );
}

// ---------------------------------------------------------------- after sending

const PAGE = 50;

function CampaignProgress({ campaign }: { campaign: CampaignDetail }) {
  const t = useT();
  const id = campaign.campaign_id;
  const refresh = useCampaignCache(id);
  const canWrite = useCan("emailCampaigns.write");
  const canSend = useCan("emailCampaigns.send");
  const [status, setStatus] = useState<RecipientStatus | "all">("all");
  const [offset, setOffset] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const { counts } = campaign;
  const started = campaign.prepared_at !== null;
  const recipients = useQuery({
    ...campaignQueries.recipients(id, { status: status === "all" ? undefined : status, limit: PAGE, offset }),
    enabled: canWrite && started,
    placeholderData: keepPreviousData,
  });
  const control = useMutation({
    mutationFn: (action: "pause" | "resume" | "cancel") => controlCampaign(id, action),
    onSuccess: (next) => {
      setCancelling(false);
      refresh(next);
    },
    onError: (error) => {
      setCancelling(false);
      refresh();
      toast.error(t("تعذّر تغيير الحالة", "Couldn't change the status"), studioError(error)?.message);
    },
  });
  const duplicate = useDuplicate(id);
  const open = campaign.status === "scheduled" || campaign.status === "sending" || campaign.status === "paused";

  const columns: Column<CampaignRecipient>[] = [
    {
      key: "who",
      header: t("العميل", "Customer"),
      cell: (row) => (
        <div className="ma-em-type">
          <AppLink to={`/customers/${row.customer_id}`}>{row.full_name || row.email || row.customer_id}</AppLink>
          {row.full_name ? <small><bdi>{row.email}</bdi></small> : null}
        </div>
      ),
    },
    { key: "status", header: t("الحالة", "Status"), cell: (row) => <Badge def={RECIPIENT_STATUS[row.status]} /> },
    {
      key: "reason",
      header: t("السبب", "Reason"),
      cell: (row) => {
        const known = row.reason && row.status !== "sent" ? SKIP_REASON[row.reason] : null;
        return known ? t(known.ar, known.en) : row.status === "sent" ? "" : <span className="ma-em-stat" dir="ltr">{row.reason}</span>;
      },
    },
    ...(campaign.message.coupons?.length
      ? [{ key: "coupon", header: t("الكوبون", "Coupon"), cell: (row: CampaignRecipient) => <bdi>{row.coupon_code ?? "—"}</bdi> }]
      : []),
    { key: "when", header: t("الوقت", "Time"), cell: (row) => <span className="ma-em-stat">{row.sent_at ? formatDateTime(row.sent_at) : "—"}</span> },
  ];

  return (
    <>
      <PageHead
        back={{ href: "/emails/campaigns", label: t("الحملات والتذكيرات", "Campaigns & reminders") }}
        title={campaign.name}
        status={<Badge def={CAMPAIGN_STATUS[campaign.status]} />}
        sub={campaign.status === "scheduled" && campaign.scheduled_at ? t(`موعد الإرسال: ${formatDateTime(campaign.scheduled_at)}`, `Sends at ${formatDateTime(campaign.scheduled_at)}`) : undefined}
        actions={
          <>
            {canSend && (campaign.status === "scheduled" || campaign.status === "sending") ? <Button icon="clock" label={t("إيقاف مؤقت", "Pause")} disabled={control.isPending} onClick={() => control.mutate("pause")} /> : null}
            {canSend && campaign.status === "paused" ? <Button kind="primary" icon="refresh" label={t("استئناف", "Resume")} disabled={control.isPending} onClick={() => control.mutate("resume")} /> : null}
            {canSend && open ? <Button kind="ghost" icon="x" label={started ? t("إلغاء الباقي", "Cancel the rest") : t("إعادة إلى مسودة", "Back to draft")} disabled={control.isPending} onClick={() => (started ? setCancelling(true) : control.mutate("cancel"))} /> : null}
            {canWrite ? <Button icon="copy" label={t("نسخ الحملة", "Duplicate")} disabled={duplicate.isPending} onClick={() => duplicate.mutate()} /> : null}
          </>
        }
      />
      {campaign.status_reason ? <Alert kind="warning" title={campaign.status_reason} /> : null}

      <div className="ma-em-kpis">
        <Kpi label={t("أُرسلت", "Sent")} value={formatNumber(counts.sent)} />
        <Kpi label={campaign.status === "cancelled" ? t("أُلغيت قبل إرسالها", "Cancelled before sending") : t("بالانتظار", "Waiting")} value={formatNumber(started ? counts.pending : (campaign.expected_count ?? 0))} />
        <Kpi label={t("لم تُرسل", "Skipped")} value={formatNumber(counts.skipped)} />
        <Kpi label={t("فشلت", "Failed")} value={formatNumber(counts.failed)} />
        <Kpi label={t("دفعوا خلال 14 يومًا بعدها", "Paid within 14 days after")} value={formatNumber(campaign.purchased_after ?? 0)} />
      </div>

      <div className="ma-studio ma-em-campaign">
        {canWrite ? (
          <Card title={t("العملاء", "Customers")} flush>
            <DataTable
              columns={columns}
              rows={recipients.data?.items ?? []}
              loading={recipients.isLoading}
              error={recipients.error}
              showColumnToggle={false}
              exportConfig={false}
              empty={started ? t("لا أحد في هذه الحالة.", "Nobody in this state.") : t("تُجهّز القائمة عند بدء الإرسال.", "The list is made when sending starts.")}
              toolbar={
                <div className="ma-em-chips" role="group" aria-label={t("الحالة", "Status")}>
                  {(["all", "sent", "pending", "skipped", "failed"] as const).map((value) => (
                    <button key={value} type="button" className="ma-chip" aria-pressed={status === value} onClick={() => { setStatus(value); setOffset(0); }}>
                      {value === "all" ? t("الكل", "All") : t((RECIPIENT_STATUS[value].label as { ar: string }).ar, (RECIPIENT_STATUS[value].label as { en: string }).en)}
                    </button>
                  ))}
                </div>
              }
              footer={(recipients.data?.total ?? 0) > PAGE ? <Pager offset={offset} limit={PAGE} total={recipients.data?.total ?? 0} onChange={setOffset} /> : null}
            />
          </Card>
        ) : null}
        <Card title={t("الرسالة", "The message")}>
          <EmailPreviewPane input={null} render={(_body, signal) => previewCampaign(id, null, signal)} showText={false} startWidth="mobile" />
        </Card>
      </div>

      <ConfirmModal
        open={cancelling}
        onOpenChange={setCancelling}
        tone="warning"
        title={t("إلغاء ما بقي من الإرسال؟", "Cancel the rest?")}
        message={t(`لن تصل الرسالة إلى ${formatNumber(counts.pending)} عميل ينتظرونها.`, `${formatNumber(counts.pending)} waiting customers won't get it.`)}
        description={t("لا يمكن استئناف حملة ملغاة. لإيقافها لوقت قصير استخدم «إيقاف مؤقت».", "A cancelled campaign can't be resumed. To stop for a while, use Pause.")}
        confirmLabel={t("إلغاء الباقي", "Cancel the rest")}
        cancelLabel={t("رجوع", "Back")}
        loading={control.isPending}
        onConfirm={() => control.mutate("cancel")}
      />
    </>
  );
}
