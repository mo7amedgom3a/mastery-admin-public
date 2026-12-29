import * as Popover from "@radix-ui/react-popover";
import { useState, type ReactNode } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Icon } from "@/components/ui/icon";
import { Alert, Badge, Button, ErrorAlert, Field } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { useDebounced } from "@/features/emails/campaigns";
import { apiDate } from "@/lib/dates";
import { liveDiplomaKeys, liveDiplomaQueries, syncLmsCourses, type LmsCourse } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { isLmsId } from "./lms-id";

/** The LMS keeps its dates as Riyadh days. */
const riyadhDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(apiDate(iso));

function CourseDates({ course }: { course: LmsCourse }) {
  const t = useT();
  if (!course.starts_on) return <>{t("بلا تواريخ في LMS", "No dates in the LMS")}</>;
  return <bdi className="ma-num">{course.starts_on}{course.ends_on ? ` → ${course.ends_on}` : ""}</bdi>;
}

/** Copies the newest courses from the LMS into the list. */
function useLmsSync(slug: string) {
  const t = useT();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => syncLmsCourses(slug),
    onSuccess: (result) => {
      // "all": a closed list is read again too, so it opens with the new course in it.
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.lmsCourses(slug), refetchType: "all" });
      toast.success(
        result.changed
          ? t(`تم التحديث: ${result.changed} دورة جديدة أو محدثة`, `Reloaded: ${result.changed} new or updated courses`)
          : t("القائمة محدثة بالفعل", "The list was already up to date"),
      );
    },
  });
}

const ownerLabel = (t: ReturnType<typeof useT>, item: LmsCourse) =>
  t(`مرتبطة بالدفعة ${item.linked_cohort_number} من «${item.linked_title ?? item.linked_slug}»`, `Used by cohort ${item.linked_cohort_number} of “${item.linked_title ?? item.linked_slug}”`);

/** The searchable list. Mounted only while open, so a sync also refreshes the lists already read. */
function CourseList({
  slug,
  cohortId,
  value,
  onPick,
  sync,
  syncButton,
}: {
  slug: string;
  cohortId?: string;
  value: string;
  onPick: (id: string) => void;
  sync: ReturnType<typeof useLmsSync>;
  syncButton: ReactNode;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const search = useDebounced(query.trim(), 250);
  const list = useQuery({
    ...liveDiplomaQueries.lmsCourses(slug, { q: search || undefined, cohort_id: cohortId }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <input
        className="ma-input ma-picker__search"
        type="search"
        aria-label={t("ابحث في دورات LMS", "Search LMS courses")}
        placeholder={t("ابحث باسم الدورة أو رقمها…", "Search by course name or number…")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        autoFocus
      />
      <div className="ma-picker__list" style={{ maxHeight: 320 }} role="listbox" aria-label={t("دورات LMS", "LMS courses")} aria-busy={list.isFetching}>
        {(list.data ?? []).map((item) => {
          const taken = Boolean(item.linked_cohort_id && item.linked_cohort_id !== cohortId);
          return (
            <button
              key={item.lms_course_id}
              type="button"
              role="option"
              aria-selected={item.lms_course_id === value}
              className="ma-picker__option"
              disabled={taken}
              style={taken ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
              onClick={() => onPick(item.lms_course_id)}
            >
              <span>
                <span className="ma-cell-main">{item.title || "—"}</span>
                <span className="ma-cell-sub">
                  <bdi className="ma-num">{item.lms_course_id}</bdi> · <CourseDates course={item} />
                  {taken ? <> · {ownerLabel(t, item)}</> : null}
                </span>
              </span>
              {item.lms_course_id === value ? <Icon name="check" /> : item.suggested ? <Badge def={{ label: { ar: "مقترحة", en: "Suggested" }, tone: "success" }} /> : null}
            </button>
          );
        })}
        {list.isLoading ? <span className="ma-picker__empty">{t("جارٍ التحميل…", "Loading…")}</span> : null}
        {list.isSuccess && list.data.length === 0 ? (
          <span className="ma-picker__empty">{t("لا نتائج. إن أُنشئت الدورة في LMS للتو فحدّث القائمة.", "No matches. If the course was just created in the LMS, reload the list.")}</span>
        ) : null}
      </div>
      <ErrorAlert error={list.error || sync.error} title={list.error ? t("تعذّر تحميل الدورات", "Couldn't load the courses") : t("تعذّر التحديث من LMS", "Couldn't reload from the LMS")} />
      <div className="ma-picker__foot">
        <span>{t("الدورات المقترحة ثم الأحدث", "Suggested first, then newest")}</span>
        {syncButton}
      </div>
    </>
  );
}

/**
 * A cohort's course in the LMS: choose it from the LMS list (search, suggested first, sync for a course that was just
 * created) or type its number, and see which course that number is.
 */
export function LmsCourseField({
  id,
  slug,
  cohortId,
  startsAt,
  value,
  onChange,
}: {
  id: string;
  slug: string;
  /** The saved cohort, to suggest its course. Omitted while adding one. */
  cohortId?: string;
  /** The cohort's start (ISO), to notice an LMS course on other dates. */
  startsAt?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const number = useDebounced(value.trim(), 250);
  const canSync = can("liveDiplomas.update") || can("catalog.update");
  const sync = useLmsSync(slug);

  const chosen = useQuery({
    ...liveDiplomaQueries.lmsCourses(slug, { course_id: number, cohort_id: cohortId }),
    enabled: number !== "" && isLmsId(number),
  });
  // Only an answer about the number now in the field.
  const course = number === value.trim() ? chosen.data?.[0] : undefined;
  const missing = number !== "" && number === value.trim() && chosen.isSuccess && !course;
  const usedElsewhere = Boolean(course?.linked_cohort_id && course.linked_cohort_id !== cohortId);
  const otherDates = Boolean(course?.starts_on && startsAt && riyadhDay(startsAt) !== course.starts_on);
  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };
  const syncButton = canSync ? (
    <Button sm icon="refresh" label={sync.isPending ? t("جارٍ المزامنة…", "Syncing…") : t("تحديث القائمة من LMS", "Reload from LMS")} disabled={sync.isPending} onClick={() => sync.mutate()} />
  ) : null;

  return (
    <div className="ma-field--full" style={{ display: "grid", gap: 8, gridColumn: "1 / -1", marginBlockEnd: 16 }} data-testid={`${id}-block`}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 12 }}>
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <Field
            id={id}
            dir="ltr"
            inputMode="numeric"
            label={t("رقم دورة LMS", "LMS course id")}
            value={value}
            onChange={onChange}
            error={isLmsId(value) ? undefined : t("أرقام فقط.", "Digits only.")}
          />
        </div>
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger asChild>
            <button type="button" className="ma-select-trigger" style={{ width: "auto" }}>
              <span>{t("اختر من دورات LMS", "Choose from the LMS")}</span>
              <Icon name="chevron" />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="ma-multiselect" style={{ width: "min(480px, 92vw)" }} sideOffset={8} align="start" collisionPadding={8}>
              <CourseList slug={slug} cohortId={cohortId} value={value.trim()} onPick={pick} sync={sync} syncButton={syncButton} />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        {syncButton}
        {value ? <Button sm kind="ghost" label={t("إزالة", "Clear")} onClick={() => onChange("")} /> : null}
      </div>

      {/* The open list shows its own copy. */}
      {open ? null : <ErrorAlert error={sync.error} title={t("تعذّر التحديث من LMS", "Couldn't reload from the LMS")} />}
      {course ? (
        <div data-testid={`${id}-course`}>
          <span className="ma-cell-main">{course.title}</span>
          <span className="ma-cell-sub">
            <CourseDates course={course} />
            {course.active ? null : <> · {t("مخفية في LMS", "Hidden in the LMS")}</>}
          </span>
        </div>
      ) : null}
      {course && usedElsewhere ? <Alert kind="danger" title={ownerLabel(t, course)}>{t("اختر دورة أخرى: لكل دفعة دورة واحدة.", "Choose another course: each cohort has its own.")}</Alert> : null}
      {course && !usedElsewhere && otherDates ? <Alert kind="warning" title={t("تاريخ بداية الدورة في LMS يختلف عن بداية الدفعة.", "The LMS course starts on a different day than this cohort.")} /> : null}
      {missing ? (
        <Alert kind="warning" title={t("هذا الرقم غير موجود في قائمة دورات LMS.", "This number isn't in the LMS course list.")}>
          <p>{t("راجع الرقم، أو حدّث القائمة من LMS إن أُنشئت الدورة للتو.", "Check the number, or reload the list if the course was just created.")}</p>
        </Alert>
      ) : null}
      {value.trim() ? null : (
        <span className="ma-cell-sub">
          {t("يمكن فتح التسجيل قبل ربط الدورة: ينتظر من دفع، ثم يُسجَّل تلقائيًا بعد اختيار الدورة وحفظ الدفعة.", "Registration can open before a course is linked: paid seats wait, and are enrolled by themselves once you choose the course and save.")}
        </span>
      )}
    </div>
  );
}
