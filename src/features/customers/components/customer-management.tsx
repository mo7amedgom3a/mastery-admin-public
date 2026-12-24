import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  addCustomerNote,
  customerAdminKeys,
  customersKeys,
  deleteCustomerNote,
  getCustomerAvatar,
  grantCustomerAccessBatch,
  listCustomerGrantOptions,
  listCustomerGrants,
  listCustomerHistory,
  listCustomerNotes,
  revokeCustomerGrant,
  scheduledAccessKey,
  scheduleGrants,
  uploadCustomerAvatar,
  type CustomerGrant,
  type CustomerGrantCohort,
  type CustomerGrantOption,
} from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { productHref } from "@/lib/refs";
import { useCan } from "@/lib/permissions";
import { initialsOf } from "@/lib/status";
import { DEFAULT_LENGTH, NOW, accessUntil, chosenDate, isEndReady, isReady, runAt, type Until, type When } from "../schedule-date";
import { ScheduledAccessCard } from "./scheduled-access-card";
import { UntilField } from "./until-field";
import { WhenField } from "./when-field";
import { AppLink } from "@/components/ui/app-link";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable } from "@/components/ui/data-table";
import { Avatar, Badge, Button, Card, Empty, ErrorAlert, Field, FormActions } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { SearchBox } from "@/components/ui/paged-list";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";

/*
 * Customer management cards (B2C customers): profile photo, access given by admins, internal notes and the
 * history of admin actions. Every write is audited by the API and shows up in the history card.
 */

export function useKindLabel() {
  const t = useT();
  return (kind: string) =>
    ({ course: t("دورة", "Course"), diploma: t("دبلوم", "Diploma"), live_diploma: t("دبلوم مباشر", "Live diploma"), package: t("باقة", "Package"), bundle: t("حزمة", "Bundle"), subscription: t("اشتراك", "Subscription") })[kind] ?? kind;
}

function useRefreshCustomer(customerRef: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: customerAdminKeys.history(customerRef) });
    queryClient.invalidateQueries({ queryKey: customersKeys.customer360(customerRef) });
  };
}

export function CustomerAvatarCard({ customerRef, name }: { customerRef: string; name: string }) {
  const t = useT();
  const canWrite = useCan("customers.write");
  const queryClient = useQueryClient();
  const refresh = useRefreshCustomer(customerRef);
  const input = useRef<HTMLInputElement>(null);
  const avatar = useQuery({ queryKey: customerAdminKeys.avatar(customerRef), queryFn: () => getCustomerAvatar(customerRef) });
  const upload = useMutation({
    mutationFn: (file: File) => uploadCustomerAvatar(customerRef, file),
    onSuccess: (result) => {
      queryClient.setQueryData(customerAdminKeys.avatar(customerRef), result);
      refresh();
      toast.success(t("تم تحديث الصورة", "Photo updated"));
    },
  });
  return (
    <Card title={t("الصورة الشخصية", "Profile photo")}>
      <div className="ma-cell-flex" style={{ gap: "var(--space-4)" }}>
        <Avatar initials={initialsOf(name)} src={avatar.data?.avatar_url} color="var(--teal)" alt={name} lg />
        <div className="grid gap-2">
          <span className="ma-help">{t("JPEG أو PNG أو WebP، حتى 5 ميجابايت.", "JPEG, PNG or WebP, up to 5 MB.")}</span>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) upload.mutate(file);
            }}
          />
          {canWrite ? <Button sm icon="upload" disabled={upload.isPending} label={upload.isPending ? t("جارٍ الرفع…", "Uploading…") : t("رفع صورة", "Upload photo")} onClick={() => input.current?.click()} /> : null}
        </div>
      </div>
      <ErrorAlert error={avatar.error ?? upload.error} title={t("تعذّر تحميل الصورة أو رفعها", "Couldn't load or upload the photo")} />
    </Card>
  );
}

const grantStatus = (status: string) =>
  status === "active"
    ? ({ label: { ar: "نشط", en: "Active" }, tone: "success" } as const)
    : status === "expired"
      ? ({ label: { ar: "منتهٍ", en: "Expired" }, tone: "neutral" } as const)
      : ({ label: { ar: "مسحوب", en: "Revoked" }, tone: "warning" } as const);

/** Access given without payment (zero-total admin orders): grant a product, or revoke a grant. */
export function CustomerGrantsCard({ customerRef }: { customerRef: string }) {
  const t = useT();
  const canGive = useCan("customers.grant");
  const canRevoke = useCan("customers.revoke_grant");
  const kindLabel = useKindLabel();
  const queryClient = useQueryClient();
  const refresh = useRefreshCustomer(customerRef);
  const grants = useQuery({ queryKey: customerAdminKeys.grants(customerRef), queryFn: () => listCustomerGrants(customerRef) });
  const [granting, setGranting] = useState(false);
  const [revoking, setRevoking] = useState<CustomerGrant | null>(null);
  const settle = (rows: CustomerGrant[]) => {
    queryClient.setQueryData(customerAdminKeys.grants(customerRef), rows);
    refresh();
  };
  const revoke = useMutation({
    mutationFn: (grant: CustomerGrant) => revokeCustomerGrant(customerRef, grant.order_id),
    onSuccess: (rows) => {
      settle(rows);
      setRevoking(null);
      toast.success(t("تم سحب الوصول", "Access revoked"));
    },
  });

  return (
    <>
    <ScheduledAccessCard customerRef={customerRef} />
    <Card
      title={t("وصول ممنوح من الإدارة", "Access given by admins")}
      className="ma-section-gap"
      actions={canGive ? <Button kind="primary" icon="plus" label={t("منح وصول", "Grant access")} onClick={() => setGranting(true)} /> : undefined}
    >
      <ErrorAlert error={grants.error ?? revoke.error} />
      <DataTable
        rows={grants.data ?? []}
        loading={grants.isLoading}
        empty={t("لم يُمنح أي وصول يدوياً.", "No access given manually.")}
        columns={[
          {
            key: "product",
            header: t("المنتج", "Product"),
            cell: (row) => (
              <AppLink className="ma-link ma-link--plain" to={productHref(`b2c:${row.product_id}`)}>
                <span className="ma-cell-main">{row.title || row.slug}</span>
                <span className="ma-cell-sub">{kindLabel(row.product_type)}</span>
              </AppLink>
            ),
          },
          { key: "reason", header: t("السبب", "Reason"), cell: (row) => <span className="ma-cell-sub">{row.reason || "—"}</span> },
          { key: "by", header: t("بواسطة", "By"), cell: (row) => row.granted_by || "—" },
          { key: "at", header: t("التاريخ", "Date"), cell: (row) => formatDateTime(row.granted_at) },
          { key: "status", header: t("الحالة", "Status"), cell: (row) => <Badge def={grantStatus(row.status)} /> },
          {
            key: "actions",
            header: "",
            align: "end",
            cell: (row) =>
              canRevoke && row.status === "active" ? <Button sm kind="ghost" icon="trash" label={t("سحب", "Revoke")} onClick={() => setRevoking(row)} /> : null,
          },
        ]}
      />
      {granting ? <GrantModal customerRef={customerRef} onClose={() => setGranting(false)} onGranted={settle} /> : null}
      <ConfirmModal
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title={t("سحب الوصول؟", "Revoke this access?")}
        message={revoking?.title ?? revoking?.slug ?? ""}
        description={t("يفقد العميل الوصول فوراً (ومحتويات الحزمة إن وُجدت)، ويُلغى تسجيله في منصة التعلم.", "The customer loses access at once (bundle members included) and is unenrolled from the LMS.")}
        confirmLabel={t("سحب", "Revoke")}
        loading={revoke.isPending}
        onConfirm={() => revoking && revoke.mutate(revoking)}
      />
    </Card>
    </>
  );
}

const GRANT_PAGE = 50;
const GRANT_TYPES = ["course", "diploma", "live_diploma", "package", "bundle", "subscription"] as const;
// "plan" = one billing period of the plan; otherwise days. A given subscription never renews.
const SUBSCRIPTION_DURATIONS = ["plan", "30", "90", "180", "365"] as const;
type SubscriptionDuration = (typeof SUBSCRIPTION_DURATIONS)[number];
type GrantType = (typeof GRANT_TYPES)[number];

function cohortLabel(cohort: CustomerGrantCohort, t: ReturnType<typeof useT>) {
  const name = cohort.title || t(`الدفعة ${cohort.cohort_number}`, `Cohort ${cohort.cohort_number}`);
  const when = cohort.starts_at ? ` · ${formatDateTime(cohort.starts_at)}` : "";
  const seats = cohort.seat_capacity != null ? ` · ${cohort.seats_taken}/${cohort.seat_capacity}` : "";
  const state = cohort.status === "open" ? "" : ` · ${({ closed: t("مغلقة", "closed"), ended: t("انتهت", "ended") } as Record<string, string>)[cohort.status] ?? cohort.status}`;
  return `${name}${when}${seats}${state}`;
}

/** Gives products to a customer without payment: search, pick, say why. */
export function GrantModal({ customerRef, onClose, onGranted }: { customerRef: string; onClose: () => void; onGranted: (rows: CustomerGrant[]) => void }) {
  const t = useT();
  const kindLabel = useKindLabel();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState<GrantType | "all">("all");
  const [picked, setPicked] = useState<Map<string, CustomerGrantOption>>(() => new Map());
  // Live diploma product id → the cohort picked for it (default: the one the backend marks current).
  const [cohorts, setCohorts] = useState<Record<string, string>>({});
  const [duration, setDuration] = useState<SubscriptionDuration>("plan");
  const [when, setWhen] = useState<When>(NOW);
  const [until, setUntil] = useState<Until>(DEFAULT_LENGTH);
  const [reason, setReason] = useState("");
  const [skipped, setSkipped] = useState<{ title: string; reason: string }[]>([]);
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  const params = { query: search || undefined, product_type: type === "all" ? undefined : type, limit: GRANT_PAGE };
  const options = useInfiniteQuery({
    queryKey: customerAdminKeys.grantOptions(customerRef, params),
    queryFn: ({ pageParam }) => listCustomerGrantOptions(customerRef, { ...params, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length < GRANT_PAGE ? undefined : pages.length * GRANT_PAGE),
  });
  const rows = options.data?.pages.flat() ?? [];
  const toggle = (option: CustomerGrantOption) => {
    const adding = !picked.has(option.product_id);
    const preset = option.cohorts?.find((cohort) => cohort.current) ?? option.cohorts?.[0];
    if (adding && preset && !cohorts[option.product_id]) setCohorts((map) => ({ ...map, [option.product_id]: preset.cohort_id }));
    setPicked((current) => {
      const next = new Map(current);
      if (next.has(option.product_id)) next.delete(option.product_id);
      else next.set(option.product_id, option);
      return next;
    });
  };
  const pickedCohorts = Object.fromEntries(Object.entries(cohorts).filter(([productId]) => picked.has(productId)));
  const later = when.choice !== "now";
  const grant = useMutation({
    mutationFn: async () => {
      const product_ids = [...picked.keys()];
      const access_until = accessUntil(until);
      const subscription_days = access_until || duration === "plan" ? undefined : Number(duration);
      const run_at = runAt(when);
      if (run_at) {
        const { changes, scheduled, skipped } = await scheduleGrants(customerRef, { product_ids, run_at, reason: reason.trim(), cohorts: pickedCohorts, subscription_days, access_until });
        queryClient.setQueryData(scheduledAccessKey(customerRef), changes);
        return { given: scheduled.length, skipped, date: `${chosenDate(when)}T00:00:00` };
      }
      const { grants, granted, skipped } = await grantCustomerAccessBatch(customerRef, product_ids, reason.trim(), pickedCohorts, subscription_days, access_until);
      onGranted(grants);
      return { given: granted.length, skipped, date: null };
    },
    onSuccess: (result) => {
      // "لديه وصول" flags changed for what was just granted.
      void queryClient.invalidateQueries({ queryKey: [...customerAdminKeys.all, "grant-options", customerRef] });
      if (result.given) {
        toast.success(result.date
          ? t(`سيُضاف ${result.given} منتج في ${formatDate(result.date)}`, `${result.given} product(s) will be added on ${formatDate(result.date)}`)
          : t(`تم منح الوصول لـ ${result.given} منتج`, `Access granted to ${result.given} product(s)`));
      }
      const missed = result.skipped.map((item) => ({ title: picked.get(item.product_id)?.title || picked.get(item.product_id)?.slug || item.product_id, reason: item.reason }));
      if (missed.length) {
        // Keep the dialog open on what was not given, so the admin sees why.
        setSkipped(missed);
        setPicked(new Map(result.skipped.flatMap((item) => (picked.has(item.product_id) ? [[item.product_id, picked.get(item.product_id)!] as const] : []))));
        return;
      }
      onClose();
    },
  });
  const count = picked.size;

  return (
    <Modal open onOpenChange={(open) => !open && onClose()} size="lg" title={t("منح وصول بدون دفع", "Grant access without payment")}
      footer={
        <FormActions>
          <Button kind="primary" icon="check" disabled={count === 0 || reason.trim().length < 3 || !isReady(when) || !isEndReady(until, when) || grant.isPending}
            label={grant.isPending ? t("جارٍ الحفظ…", "Saving…") : later ? (count > 1 ? t(`جدولة الإضافة (${count})`, `Schedule (${count})`) : t("جدولة الإضافة", "Schedule")) : count > 1 ? t(`منح الوصول (${count})`, `Grant access (${count})`) : t("منح الوصول", "Grant access")}
            onClick={() => { setSkipped([]); grant.mutate(); }} />
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
        </FormActions>
      }>
      <div className="grid gap-3">
        <div className="ma-cell-flex" style={{ gap: "var(--space-3)", flexWrap: "wrap" }}>
          <SearchBox placeholder={t("ابحث بالعنوان أو الرابط…", "Search title or slug…")} value={query} onChange={setQuery} onSubmit={(value) => setSearch(value.trim())} />
          <SelectField<GrantType | "all"> label={t("النوع", "Type")} value={type} onChange={setType}
            options={[{ value: "all", label: t("كل الأنواع", "All types") }, ...GRANT_TYPES.map((kind) => ({ value: kind, label: kindLabel(kind) }))]} />
        </div>
        <ErrorAlert error={options.error ?? grant.error} />
        {skipped.length ? (
          <div className="ma-alert" role="status">
            <strong>{t("لم يُمنح الوصول لهذه المنتجات:", "These products were not granted:")}</strong>
            <ul style={{ margin: "4px 0 0", paddingInlineStart: 18 }}>
              {skipped.map((item) => <li key={item.title}>{item.title} — {item.reason}</li>)}
            </ul>
          </div>
        ) : null}
        {count ? (
          <div className="ma-taginput" aria-label={t("المنتجات المختارة", "Selected products")}>
            <span className="ma-cell-sub" style={{ alignSelf: "center" }}>{t(`المختار: ${count}`, `Selected: ${count}`)}</span>
            {[...picked.values()].map((option) => (
              <span key={option.product_id} className="ma-tag">
                {option.title || option.slug}
                <button type="button" aria-label={t("إزالة", "Remove")} onClick={() => toggle(option)}>×</button>
              </span>
            ))}
          </div>
        ) : null}
        {[...picked.values()].filter((option) => option.cohorts?.length).map((option) => (
          <SelectField key={option.product_id} showLabel fullWidth
            label={t(`دفعة «${option.title || option.slug}»`, `Cohort for “${option.title || option.slug}”`)}
            value={cohorts[option.product_id] ?? option.cohorts![0].cohort_id}
            onChange={(cohortId) => setCohorts((map) => ({ ...map, [option.product_id]: cohortId }))}
            options={option.cohorts!.map((cohort) => ({ value: cohort.cohort_id, label: cohortLabel(cohort, t) }))} />
        ))}
        {until.choice === "default" && [...picked.values()].some((option) => option.product_type === "subscription") ? (
          <div className="grid gap-1">
            <SelectField<SubscriptionDuration> showLabel fullWidth label={t("مدة الاشتراك", "Subscription length")} value={duration} onChange={setDuration}
              options={SUBSCRIPTION_DURATIONS.map((value) => ({
                value,
                label: value === "plan"
                  ? t("مدة دورة الباقة", "One billing period of the plan")
                  : ({ "30": t("30 يوماً", "30 days"), "90": t("3 أشهر (90 يوماً)", "3 months (90 days)"), "180": t("6 أشهر (180 يوماً)", "6 months (180 days)"), "365": t("سنة (365 يوماً)", "1 year (365 days)") } as Record<string, string>)[value],
              }))} />
            <p className="ma-cell-sub">{t("اشتراك مجاني لا يتجدد ولا يُحصَّل: ينتهي تلقائياً في تاريخه. لا يُمنح إن كان لدى العميل اشتراك ساري؛ مدِّد اشتراكه بدلاً من ذلك.", "Free, never renews and is never charged: it ends on its date. Refused if the customer already has a live subscription; extend that one instead.")}</p>
          </div>
        ) : null}
        {[...picked.values()].some((option) => option.product_type === "live_diploma" && !option.cohorts?.length) ? (
          <p className="ma-cell-sub">{t("دبلوم مباشر بلا دفعات: أضف دفعة له أولاً وإلا لن يُمنح.", "A live diploma with no cohorts: add one first or it will not be granted.")}</p>
        ) : null}
        {options.isSuccess && rows.length === 0 ? <Empty text={t("لا منتجات مطابقة.", "No matching products.")} /> : null}
        <ul className="grid gap-1" style={{ margin: 0, padding: 0, listStyle: "none", maxHeight: 320, overflowY: "auto" }}>
          {rows.map((option) => {
            const checked = picked.has(option.product_id);
            return (
              <li key={option.product_id}>
                <label className="ma-cell-flex" style={{ gap: "8px", padding: "6px 8px", borderRadius: "var(--radius-soft)", background: checked ? "var(--surface-alt)" : undefined, opacity: option.owned ? 0.55 : 1, cursor: option.owned ? "default" : "pointer" }}>
                  <input type="checkbox" disabled={option.owned} checked={checked} onChange={() => toggle(option)} />
                  <span className="ma-cell-main">{option.title || option.slug}</span>
                  <span className="ma-cell-sub">
                    {kindLabel(option.product_type)}
                    {option.status !== "published" ? ` · ${({ unpublished: t("غير منشور", "unpublished"), archived: t("مؤرشف", "archived") } as Record<string, string>)[option.status] ?? option.status}` : ""}
                    {option.owned ? t(" · لديه وصول", " · already has access") : ""}
                  </span>
                </label>
              </li>
            );
          })}
          {options.hasNextPage ? (
            <li style={{ padding: "6px 8px" }}>
              <Button kind="ghost" label={options.isFetchingNextPage ? t("جارٍ التحميل…", "Loading…") : t("عرض المزيد", "Show more")}
                disabled={options.isFetchingNextPage} onClick={() => void options.fetchNextPage()} />
            </li>
          ) : null}
        </ul>
        <WhenField label={t("موعد الإضافة", "When to add")} value={when} onChange={setWhen} />
        <UntilField start={when} value={until} onChange={setUntil} />
        <Field id="grant-reason" type="textarea" rows={2} required label={t("السبب", "Reason")} value={reason} onChange={setReason}
          hint={t("يُحفظ مع كل طلب ويظهر في السجل، مثل «تعويض عن مشكلة تقنية».", "Kept on each order and in the history, e.g. “compensation for a technical issue”.")} />
      </div>
    </Modal>
  );
}

export function CustomerNotesCard({ customerRef }: { customerRef: string }) {
  const t = useT();
  const canWrite = useCan("customers.write");
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const notes = useQuery({ queryKey: customerAdminKeys.notes(customerRef), queryFn: () => listCustomerNotes(customerRef) });
  const settle = (rows: Awaited<ReturnType<typeof listCustomerNotes>>) => queryClient.setQueryData(customerAdminKeys.notes(customerRef), rows);
  const add = useMutation({ mutationFn: () => addCustomerNote(customerRef, note.trim()), onSuccess: (rows) => { settle(rows); setNote(""); } });
  const remove = useMutation({ mutationFn: (noteId: string) => deleteCustomerNote(customerRef, noteId), onSuccess: settle });
  return (
    <Card title={t("ملاحظات داخلية", "Internal notes")}>
      <div className="ma-stack">
        {notes.data?.length ? (
          notes.data.map((item) => (
            <div key={item.note_id} className="border-b border-line py-3">
              <div className="ma-cell-flex" style={{ justifyContent: "space-between" }}>
                <span><strong>{item.author || "—"}</strong> <span className="ma-cell-sub">{formatDateTime(item.created_at)}</span></span>
                {canWrite ? <Button sm kind="ghost" icon="trash" label={t("حذف", "Delete")} disabled={remove.isPending} onClick={() => remove.mutate(item.note_id)} /> : null}
              </div>
              <p className="whitespace-pre-wrap" style={{ margin: "4px 0 0" }}>{item.body}</p>
            </div>
          ))
        ) : (
          <Empty text={t("لا توجد ملاحظات.", "No notes yet.")} />
        )}
      </div>
      {canWrite ? <form className="mt-4 grid gap-3" onSubmit={(event) => { event.preventDefault(); if (note.trim()) add.mutate(); }}>
        <label className="ma-field">
          <span className="ma-label">{t("ملاحظة جديدة", "New note")}</span>
          <textarea className="ma-input" rows={3} value={note} maxLength={3000} onChange={(event) => setNote(event.target.value)} />
        </label>
        <Button type="submit" kind="primary" label={t("إضافة ملاحظة", "Add note")} disabled={add.isPending || !note.trim()} />
      </form> : null}
      <ErrorAlert error={notes.error ?? add.error ?? remove.error} />
    </Card>
  );
}

const ACTIONS: Record<string, [string, string]> = {
  "customer.updated": ["تعديل البيانات", "Profile edited"],
  "customer.status_changed": ["تغيير الحالة", "Status changed"],
  "customer.access_granted": ["منح وصول", "Access granted"],
  "customer.access_revoked": ["سحب وصول", "Access revoked"],
  "customer.access_grant_scheduled": ["جدولة إضافة منتج", "Product addition scheduled"],
  "customer.access_removal_scheduled": ["جدولة حذف منتج", "Product removal scheduled"],
  "customer.access_schedule_cancelled": ["إلغاء جدولة", "Schedule cancelled"],
  "customer.avatar_updated": ["تحديث الصورة", "Photo updated"],
};

export function CustomerHistoryCard({ customerRef }: { customerRef: string }) {
  const t = useT();
  const history = useQuery({ queryKey: customerAdminKeys.history(customerRef), queryFn: () => listCustomerHistory(customerRef) });
  const summary = (value: Record<string, unknown> | null | undefined) =>
    value ? Object.entries(value).filter(([, v]) => v !== null && typeof v !== "object").map(([k, v]) => `${k}: ${String(v)}`).join(" · ") : "";
  return (
    <Card title={t("سجل الإجراءات", "Admin history")}>
      <ErrorAlert error={history.error} />
      {history.data?.length ? (
        <ul className="grid gap-2" style={{ margin: 0, padding: 0, listStyle: "none" }}>
          {history.data.map((entry, index) => (
            <li key={`${entry.created_at}-${index}`} className="border-b border-line py-2">
              <strong>{ACTIONS[entry.action] ? t(...ACTIONS[entry.action]) : entry.action}</strong>{" "}
              <span className="ma-cell-sub">{entry.actor || "—"} · {formatDateTime(entry.created_at)}</span>
              {summary(entry.after) ? <p className="ma-cell-sub" style={{ margin: "2px 0 0" }}>{summary(entry.after)}</p> : null}
            </li>
          ))}
        </ul>
      ) : (
        <Empty text={t("لا توجد إجراءات بعد.", "No admin actions yet.")} />
      )}
    </Card>
  );
}
