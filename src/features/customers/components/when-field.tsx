import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Field } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { chosenDate, firstDate, isReady, lastDate, type When } from "../schedule-date";

/** Now, after a week, after a month, or on a picked date. */
export function WhenField({ label, value, onChange }: { label: string; value: When; onChange: (value: When) => void }) {
  const t = useT();
  const date = isReady(value) ? chosenDate(value) : "";
  return (
    <div className="grid gap-2">
      <SelectField<When["choice"]> showLabel fullWidth label={label} value={value.choice} onChange={(choice) => onChange({ ...value, choice })}
        options={[
          { value: "now", label: t("الآن", "Now") },
          { value: "week", label: t("بعد أسبوع", "After a week") },
          { value: "month", label: t("بعد شهر (30 يوماً)", "After a month (30 days)") },
          { value: "date", label: t("في تاريخ أختاره", "On a date I choose") },
        ]} />
      {value.choice === "date" ? (
        <Field id="schedule-date" type="date" required label={t("التاريخ", "Date")} value={value.date} min={firstDate()} max={lastDate()}
          onChange={(next) => onChange({ ...value, date: next })} />
      ) : null}
      {date ? <p className="ma-help" style={{ margin: 0 }}>{t("يُنفَّذ تلقائياً في بداية يوم", "Done automatically at the start of")} <bdi>{formatDate(`${date}T00:00:00`)}</bdi>{t("، ويمكن إلغاؤه قبل ذلك.", ", and can be cancelled before then.")}</p> : null}
    </div>
  );
}
