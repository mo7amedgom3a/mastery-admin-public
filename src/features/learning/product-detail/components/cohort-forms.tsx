import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { createCohort, liveDiplomaKeys, liveSalesKeys, updateCohort, type Cohort, type CohortWrite } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Alert, Button, Card, ErrorAlert, Field } from "@/components/ui/kit";
import { ToggleField } from "@/features/learning/product-form/fields";
import { deviceZone, toIso, toLocalInput } from "./cohort-dates";
import { LmsCourseField } from "./lms-course-field";
import { isLmsId } from "./lms-id";

/** Seats field text → capacity; an empty field means no seat limit (null). */
const toCapacity = (text: string): number | null => (text.trim() === "" ? null : Number(text));

const NEW_COHORT = { number: "", starts: "", ends: "", weeks: "", seats: "", opens: "", closes: "", lms: "", undated: false };

/** Adds a cohort. It starts as a draft, with a copy of the page customers see now. */
export function NewCohortForm({ slug, nextNumber, onCreated }: { slug: string; nextNumber: number; onCreated?: (cohort: Cohort) => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(NEW_COHORT);

  const create = useMutation({
    mutationFn: () => {
      const body: CohortWrite = {
        cohort_number: Number(draft.number || nextNumber),
        // With an opening time the cohort is listed as closed, so the page can show when it opens.
        status: draft.opens ? "closed" : "draft",
        starts_at: toIso(draft.starts),
        ends_at: toIso(draft.ends),
        dates_confirmed: !draft.undated,
        enrollment_opens_at: draft.opens ? toIso(draft.opens) : null,
        enrollment_closes_at: draft.closes ? toIso(draft.closes) : null,
        timezone_name: "Asia/Riyadh",
        weeks_count: Number(draft.weeks || 1),
        seat_capacity: toCapacity(draft.seats),
        lms_reference_id: draft.lms.trim() || null,
      };
      return createCohort(slug, body);
    },
    onSuccess: (cohort) => {
      setDraft(NEW_COHORT);
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.lmsCourses(slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.cohorts(slug) });
      queryClient.invalidateQueries({ queryKey: liveSalesKeys.all });
      onCreated?.(cohort);
    },
  });

  return (
    <>
      <ErrorAlert error={create.error} title={t("تعذّرت إضافة الدفعة", "Couldn't add the cohort")} />
      <div className="ma-grid-2">
        <Field id="c-num" label={t("الرقم", "Number")} value={draft.number} onChange={(v) => setDraft((d) => ({ ...d, number: v }))} />
        <Field id="c-weeks" label={t("عدد الأسابيع", "Weeks")} value={draft.weeks} onChange={(v) => setDraft((d) => ({ ...d, weeks: v }))} />
        <Field id="c-seats" type="number" label={t("المقاعد", "Seats")} hint={t("اتركه فارغًا لعدم تحديد عدد المقاعد.", "Leave empty for no seat limit.")} value={draft.seats} onChange={(v) => setDraft((d) => ({ ...d, seats: v }))} />
        <Field id="c-starts" type="datetime-local" label={draft.undated ? t("يبدأ (متوقع)", "Starts (expected)") : t("يبدأ", "Starts")} value={draft.starts} onChange={(v) => setDraft((d) => ({ ...d, starts: v }))} />
        <Field id="c-ends" type="datetime-local" label={draft.undated ? t("ينتهي (متوقع)", "Ends (expected)") : t("ينتهي", "Ends")} value={draft.ends} onChange={(v) => setDraft((d) => ({ ...d, ends: v }))} />
        <Field id="c-opens" type="datetime-local" label={t("يفتح التسجيل", "Registration opens")} hint={t("اختياري: يفتح التسجيل تلقائيًا ويصل بريد لقائمة الانتظار.", "Optional: opens by itself and e-mails the waitlist.")} value={draft.opens} onChange={(v) => setDraft((d) => ({ ...d, opens: v }))} />
        <Field id="c-closes" type="datetime-local" label={t("يغلق التسجيل", "Registration closes")} hint={`${t("اختياري. الأوقات بتوقيت جهازك", "Optional. Times are in your device's time zone")} (${deviceZone()})`} value={draft.closes} onChange={(v) => setDraft((d) => ({ ...d, closes: v }))} />
        <div>
          <ToggleField id="c-undated" label={t("المواعيد لم تُعتمد بعد", "Dates not approved yet")} checked={draft.undated} onChange={(v) => setDraft((d) => ({ ...d, undated: v }))} />
          <p className="ma-cell-sub">{t("لا يرى العملاء أي موعد. تعرض الصفحة أن المقاعد محدودة، مع حجز المقعد الآن (برقم واتساب) أو طلب تذكير قبل الدورة. اكتب مواعيد تقريبية للفريق فقط، ثم أوقف هذا الخيار عند اعتمادها.", "Customers see no dates. The page says seats are limited and offers to book now (with a WhatsApp number) or ask for a reminder. Enter expected dates for the team only, and turn this off once they are approved.")}</p>
        </div>
        <LmsCourseField id="c-lms" slug={slug} startsAt={draft.starts ? toIso(draft.starts) : undefined} value={draft.lms} onChange={(v) => setDraft((d) => ({ ...d, lms: v }))} />
      </div>
      <Button
        kind="primary"
        label={t("إضافة دفعة", "Add cohort")}
        disabled={create.isPending || !draft.starts || !draft.ends || !isLmsId(draft.lms)}
        onClick={() => create.mutate()}
      />
    </>
  );
}

/** Edit a cohort's number, title, dates, enrollment deadline, seats and status. */
export function CohortEditor({ slug, cohort }: { slug: string; cohort: Cohort }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    number: String(cohort.cohort_number),
    title: cohort.title ?? "",
    starts: toLocalInput(cohort.starts_at),
    ends: toLocalInput(cohort.ends_at),
    closes: toLocalInput(cohort.enrollment_closes_at),
    weeks: String(cohort.weeks_count),
    seats: cohort.seat_capacity == null ? "" : String(cohort.seat_capacity),
    lms: cohort.lms_reference_id ?? "",
    undated: !cohort.dates_confirmed,
    status: cohort.status as CohortWrite["status"],
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const save = useMutation({
    mutationFn: () =>
      updateCohort(slug, cohort.cohort_id, {
        cohort_number: Number(form.number),
        title: form.title.trim() || null,
        status: form.status,
        starts_at: toIso(form.starts),
        ends_at: toIso(form.ends),
        dates_confirmed: !form.undated,
        enrollment_closes_at: form.closes ? toIso(form.closes) : null,
        timezone_name: cohort.timezone_name,
        weeks_count: Number(form.weeks || 1),
        seat_capacity: toCapacity(form.seats),
        lms_reference_id: form.lms.trim() || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.lmsCourses(slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.cohorts(slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.detail(slug) });
      queryClient.invalidateQueries({ queryKey: liveSalesKeys.all });
    },
  });

  return (
    <Card title={t("بيانات الدفعة", "Cohort details")}>
      <ErrorAlert error={save.error} title={t("تعذّر حفظ الدفعة", "Couldn't save the cohort")} />
      <div className="ma-grid-2">
        <Field id="e-num" type="number" label={t("رقم الدفعة", "Cohort number")} value={form.number} onChange={(v) => set({ number: v })} />
        <Field id="e-title" label={t("العنوان", "Title")} value={form.title} onChange={(v) => set({ title: v })} />
        <Field id="e-starts" type="datetime-local" label={form.undated ? t("يبدأ (متوقع)", "Starts (expected)") : t("يبدأ", "Starts")} value={form.starts} onChange={(v) => set({ starts: v })} />
        <Field id="e-ends" type="datetime-local" label={form.undated ? t("ينتهي (متوقع)", "Ends (expected)") : t("ينتهي", "Ends")} value={form.ends} onChange={(v) => set({ ends: v })} />
        <Field id="e-closes" type="datetime-local" label={t("يغلق التسجيل", "Enrollment closes")} hint={t("اختياري", "Optional")} value={form.closes} onChange={(v) => set({ closes: v })} />
        <Field id="e-weeks" type="number" label={t("عدد الأسابيع", "Weeks")} value={form.weeks} onChange={(v) => set({ weeks: v })} />
        <Field id="e-seats" type="number" label={t("المقاعد", "Seats")} hint={t("اتركه فارغًا لعدم تحديد عدد المقاعد.", "Leave empty for no seat limit.")} value={form.seats} onChange={(v) => set({ seats: v })} />
        <Field
          id="e-status"
          label={t("الحالة", "Status")}
          value={form.status}
          onChange={(v) => set({ status: v as CohortWrite["status"] })}
          options={[
            ["draft", t("مسودة", "Draft")],
            ["open", t("مفتوحة", "Open")],
            ["closed", t("مغلقة", "Closed")],
            ["ended", t("انتهت", "Ended")],
          ]}
        />
        <div>
          <ToggleField id="e-undated" label={t("المواعيد لم تُعتمد بعد", "Dates not approved yet")} checked={form.undated} onChange={(v) => set({ undated: v })} />
          <p className="ma-cell-sub">{t("لا يرى العملاء أي موعد. تعرض الصفحة أن المقاعد محدودة، مع حجز المقعد الآن (برقم واتساب) أو طلب تذكير قبل الدورة. اكتب مواعيد تقريبية للفريق فقط، ثم أوقف هذا الخيار عند اعتمادها.", "Customers see no dates. The page says seats are limited and offers to book now (with a WhatsApp number) or ask for a reminder. Enter expected dates for the team only, and turn this off once they are approved.")}</p>
        </div>
        <LmsCourseField id="e-lms" slug={slug} cohortId={cohort.cohort_id} startsAt={form.starts ? toIso(form.starts) : undefined} value={form.lms} onChange={(v) => set({ lms: v })} />
      </div>
      <Button kind="primary" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ الدفعة", "Save cohort")} disabled={save.isPending || !form.starts || !form.ends || !form.number || !isLmsId(form.lms)} onClick={() => save.mutate()} />
      {save.isSuccess ? <Alert kind="success" title={t("تم حفظ الدفعة.", "Cohort saved.")} /> : null}
    </Card>
  );
}
