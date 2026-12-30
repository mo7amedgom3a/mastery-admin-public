import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

import {
  campaignQueries,
  dryRunEmailRule,
  emailKeys,
  emailQueries,
  saveEmailRule,
  setEmailRuleStatus,
  type CouponOffer,
  type EmailCapKind,
  type EmailEventsCatalogue,
  type EmailRuleCondition,
  type EmailRuleDetail,
  type EmailRuleDryRun,
  type EmailRuleFields,
  type EmailRuleJob,
  type EmailRuleStatus,
  type EmailTemplateRow,
} from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { MultiSelect } from "@/components/ui/multi-select";
import { toast } from "@/components/ui/toast";
import { SKIP_REASON } from "@/features/emails/campaigns";
import { Labelled, ProductSelect } from "@/features/emails/components/campaign-audience";
import { CouponOffers } from "@/features/emails/components/coupon-offers";
import { WhatsappLinkCard } from "@/features/whatsapp/components/link-editor";
import { CATEGORY_TONE, JOB_STATUS, RULE_STATUS, TEMPLATE_STATUS, isConflict, ruleErrors, studioError } from "@/features/emails/lib";

const NONE = "none";
/** Events that name an order, so a coupon can depend on what was ordered. */
const ORDER_EVENTS = new Set(["order.paid", "order.unpaid", "cart.abandoned", "wishlist.waiting"]);
const HOURS: [string, string][] = Array.from({ length: 24 }, (_, hour): [string, string] => [String(hour), `${String(hour).padStart(2, "0")}:00`]);
const NO_VALUE_OPS = new Set(["exists", "not_exists"]);
const LIST_OPS = new Set(["in", "not_in"]);
/** Fields whose values are picked from a list instead of typed. */
const PICKED = new Set(["product_ids", "product_types"]);
const PICKED_OPS = new Set(["in", "not_in", "exists", "not_exists"]);
const fieldName = (left: string) => left.split(".")[1] ?? "";
const startOp = (left: string) => (PICKED.has(fieldName(left)) ? "in" : "eq");

type Unit = "minutes" | "hours" | "days";
const UNIT_MINUTES: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440 };

type Row = { left: string; op: string; right: string };

type Form = {
  name: string;
  description: string;
  trigger_event: string;
  conditions: Row[];
  delay: string;
  unit: Unit;
  send_hour: string;
  quiet_start: string;
  quiet_end: string;
  cap_kind: EmailCapKind;
  cap_days: string;
  coupons: CouponOffer[];
  coupon_required: boolean;
};

function bestUnit(minutes: number): Unit {
  if (minutes && minutes % 1440 === 0) return "days";
  if (minutes && minutes % 60 === 0) return "hours";
  return "minutes";
}

function toForm(rule: EmailRuleDetail): Form {
  const unit = bestUnit(rule.delay_minutes);
  return {
    name: rule.name,
    description: rule.description ?? "",
    trigger_event: rule.trigger_event,
    conditions: rule.conditions.map((c) => ({
      left: c.left,
      op: c.op,
      right: c.right === null || c.right === undefined ? "" : Array.isArray(c.right) ? c.right.join(", ") : String(c.right),
    })),
    delay: String(rule.delay_minutes / UNIT_MINUTES[unit]),
    unit,
    send_hour: rule.send_hour === null ? NONE : String(rule.send_hour),
    quiet_start: rule.quiet_start === null ? NONE : String(rule.quiet_start),
    quiet_end: rule.quiet_end === null ? NONE : String(rule.quiet_end),
    cap_kind: rule.cap_kind,
    cap_days: rule.cap_days ? String(rule.cap_days) : "7",
    coupons: rule.coupons ?? [],
    coupon_required: rule.coupon_required ?? false,
  };
}

function fieldKind(catalogue: EmailEventsCatalogue | undefined, trigger: string, left: string) {
  const [scope, name] = left.split(".");
  const fields = scope === "customer" ? catalogue?.customer_fields : catalogue?.events.find((e) => e.name === trigger)?.fields;
  return fields?.find((f) => f.name === name)?.kind ?? "text";
}

function toFields(form: Form, catalogue: EmailEventsCatalogue | undefined): Partial<EmailRuleFields> {
  const hour = (value: string) => (value === NONE ? null : Number(value));
  const conditions: EmailRuleCondition[] = form.conditions
    .filter((row) => row.left && row.op)
    .map((row) => {
      if (NO_VALUE_OPS.has(row.op)) return { left: row.left, op: row.op };
      const kind = fieldKind(catalogue, form.trigger_event, row.left);
      if (LIST_OPS.has(row.op)) return { left: row.left, op: row.op, right: row.right.split(",").map((v) => v.trim()).filter(Boolean) };
      if (kind === "number" && row.right.trim() !== "" && !Number.isNaN(Number(row.right))) return { left: row.left, op: row.op, right: Number(row.right) };
      if (kind === "bool") return { left: row.left, op: row.op, right: row.right === "true" };
      return { left: row.left, op: row.op, right: row.right };
    });
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    trigger_event: form.trigger_event,
    conditions,
    delay_minutes: Math.round(Number(form.delay || 0) * UNIT_MINUTES[form.unit]),
    send_hour: hour(form.send_hour),
    quiet_start: hour(form.quiet_start),
    quiet_end: hour(form.quiet_end),
    cap_kind: form.cap_kind,
    cap_days: form.cap_kind === "days" ? Number(form.cap_days) : null,
    coupons: form.coupons,
    coupon_required: form.coupon_required,
  };
}

/** One rule: when it fires, for whom, when it sends, how often; its message versions and latest sends. */
export function EmailRulePage() {
  const id = useParams().ruleId ?? "";
  const rule = useQuery(emailQueries.rule(id));
  const t = useT();
  if (rule.isLoading) return <Loading />;
  if (rule.error || !rule.data) return <ErrorAlert error={rule.error ?? t("غير موجودة", "Not found")} />;
  // Remount the editor on each saved revision so the form starts from what is stored.
  return <RuleEditor key={`${rule.data.rule_id}:${rule.data.revision}`} rule={rule.data} />;
}

function RuleEditor({ rule }: { rule: EmailRuleDetail }) {
  const t = useT();
  const queryClient = useQueryClient();
  const canWrite = useCan("emails.write");
  const canPublish = useCan("emails.publish");
  const catalogue = useQuery(emailQueries.events());
  const options = useQuery(campaignQueries.options());
  const [form, setForm] = useState<Form>(() => toForm(rule));
  const [dry, setDry] = useState<EmailRuleDryRun | null>(null);
  const [confirm, setConfirm] = useState<EmailRuleStatus | null>(null);
  const editable = canWrite && rule.status !== "archived";
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));
  const fields = useMemo(() => toFields(form, catalogue.data), [form, catalogue.data]);
  const dirty = JSON.stringify(toForm(rule)) !== JSON.stringify(form);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: emailKeys.rules() });
    void queryClient.invalidateQueries({ queryKey: emailKeys.rule(rule.rule_id) });
  };
  const save = useMutation({
    mutationFn: () => saveEmailRule(rule.rule_id, { ...fields, revision: rule.revision }),
    onSuccess: () => {
      toast.success(t("حُفظت القاعدة", "Rule saved"));
      refresh();
    },
    onError: (error) => {
      if (isConflict(error)) toast.error(t("عدّلها شخص آخر", "Someone else changed it"), t("أعد تحميل الصفحة ثم احفظ.", "Reload the page, then save."));
    },
  });
  const status = useMutation({
    mutationFn: (next: EmailRuleStatus) => setEmailRuleStatus(rule.rule_id, next),
    onSuccess: () => {
      setConfirm(null);
      toast.success(t("تغيّرت حالة القاعدة", "Rule status changed"));
      refresh();
    },
    onError: (error) => {
      setConfirm(null);
      toast.error(t("تعذّر تغيير الحالة", "Couldn't change the status"), studioError(error)?.message);
    },
  });
  const dryRun = useMutation({
    mutationFn: () => dryRunEmailRule(fields),
    onSuccess: setDry,
  });

  const event = catalogue.data?.events.find((e) => e.name === form.trigger_event);
  const fieldOptions: [string, string][] = [
    ...(event?.fields ?? []).map((f): [string, string] => [`event.${f.name}`, `${t("الحدث", "Event")} · ${f.label}`]),
    ...(catalogue.data?.customer_fields ?? []).map((f): [string, string] => [`customer.${f.name}`, `${t("العميل", "Customer")} · ${f.label}`]),
  ];
  const opOptions: [string, string][] = (catalogue.data?.ops ?? []).map((op) => [op.name, op.label]);
  const hourOptions: [string, string][] = [[NONE, t("فورًا (بلا ساعة محددة)", "Right away (any hour)")], ...HOURS];
  const quietOptions: [string, string][] = [[NONE, t("بلا", "None")], ...HOURS];
  const published = rule.templates.filter((row) => row.status === "active" && row.published_version).length;
  const errors = ruleErrors(save.error);

  const templateColumns: Column<EmailTemplateRow>[] = [
    {
      key: "name",
      header: t("النسخة", "Version"),
      cell: (row) => (
        <div className="ma-em-type">
          <AppLink to={`/emails/templates/${row.template_id}/studio`}>{row.name}</AppLink>
          <small>{row.published_subject ?? row.draft_subject}</small>
        </div>
      ),
    },
    { key: "status", header: t("الحالة", "Status"), cell: (row) => <Badge def={TEMPLATE_STATUS[row.status]} /> },
    { key: "version", header: t("المنشور", "Published"), cell: (row) => <span className="ma-em-stat">{row.published_version ? `v${row.published_version}` : "—"}</span> },
  ];
  const jobColumns: Column<EmailRuleJob>[] = [
    { key: "who", header: t("العميل", "Customer"), cell: (row) => (row.customer_id ? <AppLink to={`/customers/${row.customer_id}`}>{row.full_name || row.email || row.customer_id}</AppLink> : "—") },
    { key: "status", header: t("الحالة", "Status"), cell: (row) => <Badge def={JOB_STATUS[row.status]} /> },
    { key: "when", header: t("الموعد", "When"), cell: (row) => <span className="ma-em-stat">{formatDateTime(row.status === "pending" ? row.due_at : row.updated_at)}</span> },
    { key: "reason", header: t("السبب", "Reason"), cell: (row) => {
      const known = row.reason ? SKIP_REASON[row.reason] : undefined;
      return known ? t(known.ar, known.en) : <span className="ma-em-stat" dir="ltr">{row.reason ?? ""}</span>;
    } },
    ...(rule.coupons?.length ? [{ key: "coupon", header: t("الكوبون", "Coupon"), cell: (row: EmailRuleJob) => <bdi>{row.coupon_code ?? "—"}</bdi> }] : []),
  ];

  const statusActions = (
    <>
      {rule.status !== "active" && rule.status !== "archived" ? (
        <Button kind="primary" icon="zap" label={t("تفعيل", "Activate")} disabled={!canPublish || dirty || status.isPending} onClick={() => setConfirm("active")} />
      ) : null}
      {rule.status === "active" ? <Button icon="clock" label={t("إيقاف مؤقت", "Pause")} disabled={!canPublish || status.isPending} onClick={() => setConfirm("paused")} /> : null}
      {rule.status === "archived" ? (
        <Button icon="refresh" label={t("إعادة كمسودة", "Back to draft")} disabled={!canPublish || status.isPending} onClick={() => status.mutate("draft")} />
      ) : (
        <Button kind="ghost" icon="trash" label={t("أرشفة", "Archive")} disabled={!canPublish || status.isPending} onClick={() => setConfirm("archived")} />
      )}
    </>
  );

  return (
    <>
      <PageHead
        back={{ href: "/emails/rules", label: t("قواعد الإرسال", "Sending rules") }}
        title={rule.name}
        status={
          <div className="ma-em-chips">
            <Badge def={RULE_STATUS[rule.status]} />
            <Badge def={{ label: { ar: rule.category === "marketing" ? "تسويق" : "تعلّم", en: rule.category }, tone: CATEGORY_TONE[rule.category] }} />
          </div>
        }
        sub={rule.description ?? undefined}
        actions={statusActions}
      />

      <div className="ma-studio" style={{ gridTemplateColumns: "minmax(0, 1fr) 380px" }}>
        <div className="ma-em-stack">
          {dirty && rule.status === "active" ? (
            <Alert kind="warning" title={t("تعديلات غير محفوظة", "Unsaved changes")}>
              {t("القاعدة تعمل بإعداداتها المحفوظة حتى تحفظ.", "The rule runs with its saved settings until you save.")}
            </Alert>
          ) : null}
          <Card title={t("متى تُرسل", "When it sends")}>
            <div className="ma-em-stack">
              <Field id="rule-name" label={t("الاسم", "Name")} value={form.name} onChange={(v) => set("name", v)} maxLength={120} disabled={!editable} />
              <Field id="rule-desc" type="textarea" rows={2} label={t("وصف (للفريق)", "Description (for the team)")} value={form.description} onChange={(v) => set("description", v)} maxLength={1000} disabled={!editable} />
              <Field
                id="rule-trigger"
                label={t("عند حدوث", "When")}
                value={form.trigger_event}
                onChange={(v) => setForm((current) => ({ ...current, trigger_event: v, conditions: current.conditions.filter((row) => row.left.startsWith("customer.")) }))}
                options={(catalogue.data?.events ?? []).map((e): [string, string] => [e.name, t(`${e.title} · ${formatNumber(e.count_30d)} خلال 30 يومًا`, `${e.title} · ${formatNumber(e.count_30d)} in 30 days`)])}
                hint={event?.description}
                disabled={!editable}
              />
            </div>
          </Card>

          <Card
            title={t("الشروط (كلها يجب أن تتحقق)", "Conditions (all must hold)")}
            actions={
              editable ? (
                <Button
                  sm
                  icon="plus"
                  label={t("شرط", "Condition")}
                  disabled={form.conditions.length >= 12 || !fieldOptions.length}
                  onClick={() => set("conditions", [...form.conditions, { left: fieldOptions[0][0], op: startOp(fieldOptions[0][0]), right: "" }])}
                />
              ) : null
            }
          >
            <div className="ma-em-stack">
              {form.conditions.length === 0 ? <p className="ma-em-stat">{t("بلا شروط: تُرسل لكل من يحدث له الحدث.", "No conditions: everyone the event happens to.")}</p> : null}
              {form.conditions.map((row, index) => {
                const kind = fieldKind(catalogue.data, form.trigger_event, row.left);
                const name = fieldName(row.left);
                // An older rule may hold another operator here (contains): it keeps the plain text box.
                const picked = PICKED.has(name) && PICKED_OPS.has(row.op);
                const values = row.right.split(",").map((v) => v.trim()).filter(Boolean);
                const update = (patch: Partial<Row>) => set("conditions", form.conditions.map((r, i) => (i === index ? { ...r, ...patch } : r)));
                return (
                  <div className="ma-em-cond" key={index}>
                    <Field id={`cond-left-${index}`} label={t("الحقل", "Field")} value={row.left} options={fieldOptions} onChange={(v) => update(fieldName(v) !== name && (PICKED.has(name) || PICKED.has(fieldName(v))) ? { left: v, op: startOp(v), right: "" } : { left: v })} disabled={!editable} />
                    <Field id={`cond-op-${index}`} label={t("العملية", "Operator")} value={row.op} options={picked ? opOptions.filter(([op]) => PICKED_OPS.has(op)) : opOptions} onChange={(v) => update({ op: v })} disabled={!editable} />
                    {NO_VALUE_OPS.has(row.op) ? (
                      <span />
                    ) : picked ? (
                      <Labelled label={t("القيم", "Values")}>
                        {name === "product_ids" ? (
                          <ProductSelect label={t("اختر المنتجات", "Choose products")} selected={values} onChange={(ids) => update({ right: ids.join(", ") })} />
                        ) : (
                          <MultiSelect
                            label={t("اختر الأنواع", "Choose kinds")}
                            options={Object.entries(options.data?.product_types ?? {}).map(([value, label]) => ({ value, label }))}
                            selected={values}
                            onChange={(types) => update({ right: types.join(", ") })}
                          />
                        )}
                      </Labelled>
                    ) : kind === "bool" && !LIST_OPS.has(row.op) ? (
                      <Field id={`cond-right-${index}`} label={t("القيمة", "Value")} value={row.right || "true"} options={[["true", t("نعم", "Yes")], ["false", t("لا", "No")]]} onChange={(v) => update({ right: v })} disabled={!editable} />
                    ) : (
                      <Field
                        id={`cond-right-${index}`}
                        label={LIST_OPS.has(row.op) ? t("القيم (بفواصل)", "Values (comma separated)") : t("القيمة", "Value")}
                        type={kind === "number" && !LIST_OPS.has(row.op) ? "number" : "text"}
                        value={row.right}
                        onChange={(v) => update({ right: v })}
                        maxLength={300}
                        disabled={!editable}
                      />
                    )}
                    {editable ? (
                      <Button sm kind="ghost" icon="x" aria-label={t("حذف الشرط", "Remove condition")} onClick={() => set("conditions", form.conditions.filter((_, i) => i !== index))} />
                    ) : null}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card title={t("التوقيت والتكرار", "Timing and frequency")}>
            <div className="ma-em-filters" style={{ padding: 0 }}>
              <Field id="rule-delay" type="number" min={0} label={t("بعد الحدث بـ", "After the event")} value={form.delay} onChange={(v) => set("delay", v)} disabled={!editable} />
              <Field
                id="rule-unit"
                label={t("الوحدة", "Unit")}
                value={form.unit}
                options={[["minutes", t("دقائق", "Minutes")], ["hours", t("ساعات", "Hours")], ["days", t("أيام", "Days")]]}
                onChange={(v) => set("unit", v as Unit)}
                disabled={!editable}
              />
              <Field id="rule-hour" label={t("ساعة الإرسال (بتوقيت العميل)", "Send hour (customer's time)")} value={form.send_hour} options={hourOptions} onChange={(v) => set("send_hour", v)} disabled={!editable} />
              <Field id="rule-quiet-start" label={t("لا ترسل من", "Quiet from")} value={form.quiet_start} options={quietOptions} onChange={(v) => set("quiet_start", v)} disabled={!editable} />
              <Field id="rule-quiet-end" label={t("حتى", "Until")} value={form.quiet_end} options={quietOptions} onChange={(v) => set("quiet_end", v)} disabled={!editable} />
              <Field
                id="rule-cap"
                label={t("كم مرة للعميل", "How often per customer")}
                value={form.cap_kind}
                options={(catalogue.data?.caps ?? []).map((c): [string, string] => [c.name, c.label])}
                onChange={(v) => set("cap_kind", v as EmailCapKind)}
                disabled={!editable}
              />
              {form.cap_kind === "days" ? (
                <Field id="rule-cap-days" type="number" min={1} max={365} label={t("مرة كل (أيام)", "Once every (days)")} value={form.cap_days} onChange={(v) => set("cap_days", v)} disabled={!editable} />
              ) : null}
            </div>
          </Card>

          <Card title={t("كوبون للعميل (اختياري)", "A coupon for the customer (optional)")}>
            <CouponOffers
              offers={form.coupons}
              onChange={(coupons) => set("coupons", coupons)}
              required={form.coupon_required}
              onRequired={(required) => set("coupon_required", required)}
              orders={ORDER_EVENTS.has(form.trigger_event)}
              disabled={!editable}
            />
            {form.coupons.length ? (
              <p className="ma-em-stat">
                {t("ضع في نص الرسالة {{ coupon.code }} و{{ coupon.discount }} و{{ coupon.expires }}، فتتغير لكل عميل. قاعدة «طلب لم يكتمل دفعه» تبدأ برسالة فيها الكوبون.", "Use {{ coupon.code }}, {{ coupon.discount }} and {{ coupon.expires }} in the message; they change per customer. A rule on “order not completed” starts with a message that has them.")}
              </p>
            ) : null}
          </Card>

          {errors?.length ? (
            <Alert kind="danger" title={t("راجع القاعدة", "Check the rule")}>
              <ul>
                {errors.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </Alert>
          ) : (
            <ErrorAlert error={save.error && !isConflict(save.error) ? studioError(save.error)?.message : null} />
          )}
          {editable ? (
            <div className="ma-em-row">
              <Button kind="primary" icon="check" label={t("حفظ", "Save")} disabled={!dirty || save.isPending} onClick={() => save.mutate()} />
              {dirty ? <Button kind="ghost" label={t("تراجع", "Discard")} onClick={() => setForm(toForm(rule))} /> : null}
            </div>
          ) : null}
        </div>

        <div className="ma-em-stack">
          <Card title={t("تجربة على آخر 30 يومًا", "Try it on the last 30 days")}>
            <div className="ma-em-stack">
              <p className="ma-em-stat">{t("كم عميلًا كانت ستصله الرسالة، بحسب الشروط الحالية (حتى غير المحفوظة).", "How many customers it would have reached, with the current conditions (saved or not).")}</p>
              <Button sm icon="search" label={t("احسب", "Count")} disabled={dryRun.isPending} onClick={() => dryRun.mutate()} />
              <ErrorAlert error={studioError(dryRun.error)?.message} />
              {dry ? (
                <div className="ma-em-stack">
                  <p>
                    <strong>{formatNumber(dry.would_send)}</strong> {t("رسالة لـ", "e-mails to")} <strong>{formatNumber(dry.customers)}</strong> {t("عميل", "customers")}
                    <span className="ma-em-stat">
                      {" "}
                      · {formatNumber(dry.matched_events)}/{formatNumber(dry.events)} {t("حدث طابق الشروط", "events matched")}
                    </span>
                  </p>
                  {dry.capped ? <p className="ma-em-stat">{t("حُسب على أحدث 2000 حدث فقط.", "Counted on the latest 2,000 events only.")}</p> : null}
                  {dry.sample.length ? (
                    <div className="ma-em-chips">
                      {dry.sample.map((s) => (
                        <AppLink key={s.customer_id} to={`/customers/${s.customer_id}`}>
                          {s.name || s.customer_id.slice(0, 8)}
                        </AppLink>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </Card>

          <Card title={t("الرسالة", "The message")} actions={<Button sm icon="edit" href={`/emails/types/${rule.type_key}`} label={t("النسخ", "Versions")} />} flush>
            {published === 0 ? (
              <div style={{ padding: "var(--space-3)" }}>
                <Alert kind="warning" title={t("لم تُنشر بعد", "Not published yet")}>
                  {t("افتح النسخة، اكتب الرسالة وانشرها، ثم فعّل القاعدة.", "Open the version, write the message and publish it, then activate the rule.")}
                  {rule.category === "marketing" ? t(" رسائل التسويق تحتاج رابط إيقاف الرسائل {{ unsubscribe_link }}.", " Marketing e-mails need the unsubscribe link {{ unsubscribe_link }}.") : null}
                </Alert>
              </div>
            ) : null}
            <DataTable columns={templateColumns} rows={rule.templates} exportConfig={false} showColumnToggle={false} empty={t("لا نسخ.", "No versions.")} />
          </Card>

          <WhatsappLinkCard typeKey={rule.type_key} />

          <Card title={t("آخر الإرسالات", "Latest sends")} flush>
            <DataTable columns={jobColumns} rows={rule.jobs} exportConfig={false} showColumnToggle={false} empty={t("لم تُرسل بعد.", "Nothing sent yet.")} />
          </Card>
        </div>
      </div>

      <ConfirmModal
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={
          confirm === "active"
            ? t("تفعيل القاعدة؟", "Activate the rule?")
            : confirm === "paused"
              ? t("إيقاف القاعدة مؤقتًا؟", "Pause the rule?")
              : t("أرشفة القاعدة؟", "Archive the rule?")
        }
        message={rule.name}
        description={
          confirm === "active"
            ? t("تبدأ بالإرسال للأحداث الجديدة من الآن. الأحداث القديمة لا تُرسل.", "It sends for new events from now on. Past events are not sent.")
            : t("الرسائل التي تنتظر موعدها تُلغى.", "Messages waiting for their time are cancelled.")
        }
        confirmLabel={confirm === "active" ? t("تفعيل", "Activate") : confirm === "paused" ? t("إيقاف", "Pause") : t("أرشفة", "Archive")}
        tone={confirm === "active" ? "primary" : "warning"}
        loading={status.isPending}
        onConfirm={() => confirm && status.mutate(confirm)}
      />
    </>
  );
}
