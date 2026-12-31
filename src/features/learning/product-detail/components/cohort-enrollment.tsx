import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { apiDate } from "@/lib/dates";
import { liveDiplomaKeys, liveSalesKeys, setCohortEnrollment, type Cohort, type CohortEnrollmentWrite } from "@/lib/api";
import { Alert, Badge, Button, ErrorAlert, Field, type BadgeDef } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { ToggleField } from "@/features/learning/product-form/fields";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";

import { deviceZone, toIso, toLocalInput } from "./cohort-dates";

const STATUS: Record<Cohort["status"], BadgeDef> = {
  draft: { label: { ar: "مسودة", en: "Draft" } },
  open: { label: { ar: "التسجيل مفتوح", en: "Open" }, tone: "success" },
  closed: { label: { ar: "التسجيل مغلق", en: "Closed" }, tone: "warning" },
  ended: { label: { ar: "انتهت", en: "Ended" } },
};
const SCHEDULED: BadgeDef = { label: { ar: "مجدولة", en: "Scheduled" }, tone: "info" };
const UNDATED: BadgeDef = { label: { ar: "المواعيد غير معتمدة", en: "Dates not approved" }, tone: "warning" };
const NO_COURSE: BadgeDef = { label: { ar: "بانتظار دورة LMS", en: "Waiting for LMS course" }, tone: "warning" };

/** The cohort's state in one word; a set opening date comes before it. */
export const cohortStatusBadge = (cohort: Pick<Cohort, "status" | "enrollment_opens_at">): BadgeDef => (cohort.enrollment_opens_at ? SCHEDULED : STATUS[cohort.status]);

type CohortState = Pick<Cohort, "status" | "lms_reference_id" | "enrollment_opens_at" | "seats_taken" | "dates_confirmed">;

export function CohortStatusBadge({ cohort }: { cohort: CohortState }) {
  // Selling, or about to: whoever pays waits until the LMS course id is added.
  const waits = !cohort.lms_reference_id && (cohort.status === "open" || Boolean(cohort.enrollment_opens_at) || cohort.seats_taken > 0);
  return (
    <>
      <Badge def={cohortStatusBadge(cohort)} /> {cohort.dates_confirmed ? null : <><Badge def={UNDATED} /> </>}{waits ? <Badge def={NO_COURSE} /> : null}
    </>
  );
}

/** "Opens … · Closes …" under a cohort; nothing when it has neither date. */
export function EnrollmentDates({ cohort }: { cohort: Pick<Cohort, "enrollment_opens_at" | "enrollment_closes_at"> }) {
  const t = useT();
  const { enrollment_opens_at: opens, enrollment_closes_at: closes } = cohort;
  if (!opens && !closes) return null;
  return (
    <span className="ma-cell-sub">
      {opens ? `${t("يفتح التسجيل", "Opens")} ${formatDateTime(opens)}` : null}
      {opens && closes ? " · " : null}
      {closes ? `${t("يغلق التسجيل", "Closes")} ${formatDateTime(closes)}` : null}
    </span>
  );
}

function useSetEnrollment(slug: string, onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: CohortEnrollmentWrite }) => setCohortEnrollment(slug, id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.cohorts(slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.detail(slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.waitlist(slug) });
      queryClient.invalidateQueries({ queryKey: [...liveDiplomaKeys.all, "version", slug] });
      queryClient.invalidateQueries({ queryKey: liveSalesKeys.all });
      onSuccess?.();
    },
  });
}

/** A cohort's registration buttons: open it, close it, or put either on a date. */
export function EnrollmentActions({
  slug,
  cohort,
  published,
  waiting,
  onEdit,
}: {
  slug: string;
  cohort: Cohort;
  /** The diploma itself is on the site; a cohort can't open before that. */
  published: boolean;
  /** People on the waitlist, who are e-mailed when registration opens. */
  waiting: number;
  /** Shows the cohort's own form (dates and seats). */
  onEdit?: () => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<"now" | "date" | null>(null);
  const close = useSetEnrollment(slug);
  const open = cohort.status === "open";

  return (
    <>
      {open ? (
        <>
          <Button sm label={t("إغلاق التسجيل", "Close")} disabled={close.isPending} onClick={() => close.mutate({ id: cohort.cohort_id, body: { action: "close", notify_waitlist: true } })} />
          <Button sm label={t("جدولة", "Schedule")} onClick={() => setMode("date")} />
        </>
      ) : (
        <>
          {cohort.status === "draft" ? (
            <Button sm label={t("نشر", "Publish")} title={t("تظهر الدفعة للزوار والتسجيل فيها مغلق.", "Visitors see the cohort, with registration closed.")} disabled={close.isPending || !published} onClick={() => close.mutate({ id: cohort.cohort_id, body: { action: "publish", notify_waitlist: true } })} />
          ) : cohort.status === "closed" && cohort.seats_taken === 0 ? (
            <Button sm label={t("إعادة لمسودة", "Back to draft")} title={t("تختفي الدفعة عن الزوار.", "Hides the cohort from visitors.")} disabled={close.isPending} onClick={() => close.mutate({ id: cohort.cohort_id, body: { action: "draft", notify_waitlist: true } })} />
          ) : null}
          <Button sm kind="primary" label={t("فتح التسجيل", "Open")} onClick={() => setMode("now")} />
          <Button sm label={cohort.enrollment_opens_at ? t("تعديل الجدولة", "Edit schedule") : t("جدولة", "Schedule")} onClick={() => setMode("date")} />
        </>
      )}
      {close.error ? <ErrorAlert error={close.error} title={t("تعذّر تغيير حالة الدفعة", "Couldn't change the cohort")} /> : null}
      {mode ? (
        <EnrollmentModal
          slug={slug}
          cohort={cohort}
          initialMode={mode}
          published={published}
          waiting={waiting}
          onClose={() => setMode(null)}
          onEdit={() => {
            setMode(null);
            onEdit?.();
          }}
        />
      ) : null}
    </>
  );
}

function EnrollmentModal({
  slug,
  cohort,
  initialMode,
  published,
  waiting,
  onClose,
  onEdit,
}: {
  slug: string;
  cohort: Cohort;
  initialMode: "now" | "date";
  published: boolean;
  waiting: number;
  onClose: () => void;
  onEdit: () => void;
}) {
  const t = useT();
  const isOpen = cohort.status === "open";
  const [openedAt] = useState(() => new Date());
  const [mode, setMode] = useState(initialMode);
  const [opens, setOpens] = useState(toLocalInput(cohort.enrollment_opens_at));
  const [closes, setCloses] = useState(() => {
    // A deadline that has passed would be refused: start empty.
    const saved = cohort.enrollment_closes_at;
    return saved && apiDate(saved) > openedAt ? toLocalInput(saved) : "";
  });
  const [notify, setNotify] = useState(cohort.notify_waitlist_on_open);
  const save = useSetEnrollment(slug, onClose);

  const scheduling = !isOpen && mode === "date";
  const ended = cohort.dates_confirmed && apiDate(cohort.ends_at) <= openedAt;
  const problem =
    cohort.seat_capacity === 0
      ? t("عدد المقاعد صفر. حدّد عدد المقاعد، أو اتركه فارغًا بلا حد.", "The cohort has 0 seats. Set a number, or leave it empty for no limit.")
      : null;
  const unpublished = !published ? t("انشر الدبلوم أولًا حتى يمكن فتح التسجيل.", "Publish the diploma first; registration can't open before that.") : null;

  const now = toLocalInput(openedAt.toISOString());
  const opensError =
    scheduling && opens && opens <= now
      ? t("اختر وقتًا في المستقبل.", "Choose a time in the future.")
      : undefined;
  const closesError =
    closes && closes <= now
      ? t("اختر وقتًا في المستقبل.", "Choose a time in the future.")
      : scheduling && opens && closes && closes <= opens
        ? t("يجب أن يغلق التسجيل بعد فتحه.", "Registration must close after it opens.")
        : undefined;

  const submit = () =>
    save.mutate({
      id: cohort.cohort_id,
      body: {
        action: isOpen || scheduling ? "schedule" : "open",
        opens_at: scheduling ? toIso(opens) : null,
        closes_at: closes ? toIso(closes) : null,
        notify_waitlist: notify,
      },
    });

  const label = isOpen
    ? t("حفظ موعد الإغلاق", "Save closing time")
    : scheduling
      ? t("حفظ الجدولة", "Save schedule")
      : t("فتح التسجيل الآن", "Open now");

  return (
    <Modal
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={t(`تسجيل الدفعة #${cohort.cohort_number}`, `Registration for cohort #${cohort.cohort_number}`)}
      footer={
        <>
          <Button label={t("رجوع", "Back")} onClick={onClose} />
          {cohort.enrollment_opens_at ? (
            <Button
              label={t("إلغاء الجدولة", "Cancel schedule")}
              disabled={save.isPending}
              onClick={() => save.mutate({ id: cohort.cohort_id, body: { action: "schedule", notify_waitlist: notify } })}
            />
          ) : null}
          {problem ? (
            <Button kind="primary" label={t("تعديل بيانات الدفعة", "Edit the cohort")} onClick={onEdit} />
          ) : (
            <Button
              kind="primary"
              label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : label}
              disabled={save.isPending || Boolean(unpublished) || (scheduling && !opens) || Boolean(opensError || closesError)}
              onClick={submit}
            />
          )}
        </>
      }
    >
      <div className="ma-stack">
        <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
        {problem || unpublished ? <Alert kind="warning" title={problem ?? unpublished} /> : null}
        {problem ? null : (
          <>
            {ended ? (
              <Alert
                kind="info"
                title={t(
                  "انتهت الجلسات المباشرة لهذه الدفعة. يمكنك فتح التسجيل فيها دون تغيير مواعيدها، وستوضح الصفحة للزائر أن الجلسات انتهت.",
                  "This cohort's live sessions are over. You can still open its registration without changing its dates; the page tells visitors the sessions have ended.",
                )}
              />
            ) : null}
            {cohort.dates_confirmed ? null : (
              <Alert
                kind="info"
                title={t(
                  "مواعيد هذه الدفعة غير معتمدة، فلا تظهر للعملاء. يحجزون مقعدهم برقم واتساب أو يطلبون تذكيرًا، ولا يصل بريد لقائمة الانتظار إلا عند اعتماد المواعيد.",
                  "This cohort's dates are not approved, so customers don't see them. They book with a WhatsApp number or ask for a reminder, and the waitlist is e-mailed only once the dates are approved.",
                )}
              />
            )}
            {cohort.lms_reference_id ? null : (
              <Alert
                kind="info"
                title={t(
                  "لم تُضف دورة هذه الدفعة في LMS بعد. يدفع العملاء كالمعتاد، ويظهر مقعدهم في لوحتهم مع طلب رقم واتساب، ثم يُسجَّلون تلقائيًا عند إضافة رقم الدورة.",
                  "This cohort has no LMS course yet. Customers pay as usual, see their seat on the dashboard and leave a WhatsApp number, and are enrolled by themselves once you add the course id.",
                )}
              />
            )}
            {isOpen ? null : (
              <Field
                id="en-mode"
                label={t("متى يفتح التسجيل؟", "When does registration open?")}
                value={mode}
                onChange={(value) => setMode(value as "now" | "date")}
                options={[
                  ["now", t("الآن", "Now")],
                  ["date", t("في موعد محدد", "On a date")],
                ]}
              />
            )}
            {scheduling ? (
              <Field
                id="en-opens"
                type="datetime-local"
                label={t("يفتح التسجيل", "Registration opens")}
                value={opens}
                onChange={setOpens}
                min={now}
                error={opensError}
                hint={t("حتى ذلك الوقت يظهر موعد الفتح للزوار في صفحة الدبلوم.", "Until then the diploma page shows visitors when it opens.")}
              />
            ) : null}
            <Field
              id="en-closes"
              type="datetime-local"
              label={t("يغلق التسجيل", "Registration closes")}
              value={closes}
              onChange={setCloses}
              min={now}
              error={closesError}
              hint={t("اختياري. اتركه فارغًا ليبقى مفتوحًا حتى تغلقه بنفسك.", "Optional. Leave empty to keep it open until you close it.")}
            />
            <p className="ma-cell-sub">
              {t("الأوقات بتوقيت جهازك", "Times are in your device's time zone")} (<bdi>{deviceZone()}</bdi>).
            </p>
            {isOpen || !cohort.dates_confirmed ? null : (
              <ToggleField
                id="en-notify"
                label={t(`إرسال بريد لقائمة الانتظار عند الفتح (${waiting})`, `E-mail the waitlist when it opens (${waiting})`)}
                checked={notify}
                onChange={setNotify}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
