import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { liveDiplomaKeys, saveCohortRecording, unpublishCohortRecording, type Cohort, type RecordingWrite } from "@/lib/api";
import { Alert, Badge, Button, Card, ErrorAlert, Field, type BadgeDef } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { productHref } from "@/lib/refs";

const ON_SALE: BadgeDef = { label: { ar: "معروضة للبيع", en: "On sale" }, tone: "success" };
const PREPARED: BadgeDef = { label: { ar: "مسودة", en: "Draft" } };
const OFF_SALE: BadgeDef = { label: { ar: "غير معروضة", en: "Off sale" }, tone: "warning" };

/** Why a cohort's recording can't be sold yet, and what to do about it. */
const BLOCKERS: Record<NonNullable<Cohort["recording_blocker"]>, [string, string]> = {
  draft: ["هذه الدفعة مسودة. انشرها أولاً.", "This cohort is a draft. Publish it first."],
  registration_open: ["التسجيل في هذه الدفعة مفتوح. أغلقه قبل بيع تسجيلها.", "Registration is open. Close it before selling the recording."],
  not_ended: ["لم تنتهِ جلسات هذه الدفعة بعد. يمكن بيع التسجيل بعد آخر جلسة.", "The sessions aren't over yet. The recording can be sold after the last one."],
  no_lms_course: ["هذه الدفعة غير مربوطة بدورة LMS، وهي مصدر فيديوهات التسجيل. اربطها أولاً.", "This cohort has no LMS course, where the recording's videos are. Link it first."],
};

export type RecordingEdits = { price?: string; title?: string; days?: string };

/** «تسجيل الدفعة»: on sale or not, in the list of cohorts. Nothing when the cohort has no recording. */
export function RecordingBadge({ cohort }: { cohort: Pick<Cohort, "recording"> }) {
  if (cohort.recording?.status !== "published") return null;
  return <Badge def={{ label: { ar: "التسجيل معروض للبيع", en: "Recording on sale" }, tone: "success" }} />;
}

/**
 * A finished cohort's recording as a program of its own: price, title, access, and putting it on or off sale.
 * It is never part of a subscription, and only a coupon that names it applies to it.
 */
export function CohortRecordingCard({ slug, cohort, onEdit }: {
  slug: string;
  cohort: Cohort;
  /** What is typed and not saved yet, for the preview beside the card. */
  onEdit?: (edits: RecordingEdits) => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const recording = cohort.recording ?? null;
  const onSale = recording?.status === "published";
  const blocker = onSale ? null : cohort.recording_blocker;
  const [edits, setEdits] = useState<RecordingEdits>({});
  const edit = (next: RecordingEdits) => {
    setEdits(next);
    onEdit?.(next);
  };
  const [confirmOff, setConfirmOff] = useState(false);

  const price = edits.price ?? (recording?.price_usd != null ? String(Number(recording.price_usd)) : "");
  const title = edits.title ?? recording?.title ?? "";
  const days = edits.days ?? String(recording?.access_duration_days ?? 365);
  const priceInvalid = !(Number(price) > 0);
  const daysInvalid = !/^[1-9]\d{0,3}$/.test(days.trim());
  const editable = can("liveDiplomas.update") && !blocker;

  const done = () => {
    edit({});
    void queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.all });
  };
  const save = useMutation({
    mutationFn: (status: RecordingWrite["status"]) =>
      saveCohortRecording(slug, cohort.cohort_id, { price_usd: price.trim(), title: title.trim() || null, access_duration_days: Number(days), status }),
    onSuccess: (result) => {
      done();
      toast.success(result.status === "published" ? t("التسجيل معروض للبيع", "The recording is on sale") : t("حُفظت المسودة", "Draft saved"));
    },
  });
  const unpublish = useMutation({
    mutationFn: () => unpublishCohortRecording(slug, cohort.cohort_id),
    onSuccess: () => {
      done();
      toast.success(t("أُوقف بيع التسجيل", "The recording is off sale"));
    },
    onSettled: () => setConfirmOff(false),
  });
  const busy = save.isPending || unpublish.isPending;

  return (
    <Card
      title={t("نسخة مسجلة للبيع", "Recording for sale")}
      actions={recording ? <Badge def={onSale ? ON_SALE : recording.status === "draft" ? PREPARED : OFF_SALE} /> : null}
    >
      <p className="ma-cell-sub">
        {t(
          "بِع تسجيل هذه الدفعة بعد انتهائها كبرنامج مستقل له صفحته وسعره. لا يدخل في أي اشتراك، ولا يسري عليه إلا كوبون اخترت له هذا التسجيل بالاسم.",
          "Sell this finished cohort's recording as a program with its own page and price. No subscription includes it, and only a coupon that names it applies.",
        )}
      </p>
      {blocker ? <Alert kind="info" title={t(...BLOCKERS[blocker])} /> : null}
      <ErrorAlert error={save.error ?? unpublish.error} title={t("تعذّر حفظ التسجيل", "Couldn't save the recording")} />
      {editable ? (
        <>
          <div className="ma-grid-2">
            <Field id={`rec-price-${cohort.cohort_id}`} type="number" min={0} step="0.01" dir="ltr" required label={t("السعر (USD)", "Price (USD)")} value={price} error={price !== "" && priceInvalid ? t("أدخل سعرًا أكبر من صفر.", "Enter a price greater than zero.") : undefined} onChange={(value) => edit({ ...edits, price: value })} />
            <Field id={`rec-days-${cohort.cohort_id}`} type="number" min={1} dir="ltr" label={t("مدة الوصول (أيام)", "Access (days)")} value={days} error={daysInvalid ? t("أدخل عدد أيام صحيحًا.", "Enter a whole number of days.") : undefined} onChange={(value) => edit({ ...edits, days: value })} />
            <Field id={`rec-title-${cohort.cohort_id}`} label={t("العنوان", "Title")} hint={t("فارغ = عنوان الدبلوم مع رقم الدفعة.", "Empty = the diploma's title with the cohort number.")} value={title} onChange={(value) => edit({ ...edits, title: value })} />
          </div>
          <div className="ma-cell-flex" style={{ gap: 8, flexWrap: "wrap", marginTop: 12 }}>
            <Button kind="primary" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : onSale ? t("حفظ التغييرات", "Save changes") : t("عرض للبيع", "Put on sale")} disabled={busy || priceInvalid || daysInvalid} onClick={() => save.mutate("published")} />
            {onSale ? (
              <Button kind="danger" label={t("إيقاف البيع", "Take off sale")} disabled={busy} onClick={() => setConfirmOff(true)} />
            ) : (
              <Button kind="ghost" label={t("حفظ كمسودة", "Save as draft")} disabled={busy || priceInvalid || daysInvalid} onClick={() => save.mutate("draft")} />
            )}
            {recording ? <Button kind="ghost" label={t("فتح صفحة التسجيل", "Open the recording's product")} href={productHref(recording.ref)} /> : null}
          </div>
        </>
      ) : recording ? (
        <Button kind="ghost" label={t("فتح صفحة التسجيل", "Open the recording's product")} href={productHref(recording.ref)} />
      ) : null}
      <ConfirmModal
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title={t("إيقاف بيع التسجيل؟", "Take the recording off sale?")}
        message={recording?.title ?? ""}
        description={t("تختفي صفحته من المتجر. من اشتراه يحتفظ بالوصول إليه.", "Its page leaves the store. Whoever bought it keeps access.")}
        confirmLabel={t("إيقاف البيع", "Take off sale")}
        loading={unpublish.isPending}
        onConfirm={() => unpublish.mutate()}
      />
    </Card>
  );
}
