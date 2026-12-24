import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Field } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { firstEnd, isEndReady, lastEnd, type Until, type When } from "../schedule-date";

/** When the access given ends: after the product's own length, or on a picked date. */
export function UntilField({ start, value, onChange }: { start: When; value: Until; onChange: (value: Until) => void }) {
  const t = useT();
  const tooEarly = value.choice === "date" && value.date !== "" && value.date < firstEnd(start);
  return (
    <div className="grid gap-2">
      <SelectField<Until["choice"]> showLabel fullWidth label={t("انتهاء الوصول", "Access ends")} value={value.choice} onChange={(choice) => onChange({ ...value, choice })}
        options={[
          { value: "default", label: t("حسب مدة المنتج المعتادة", "After the product's usual length") },
          { value: "date", label: t("في تاريخ أختاره", "On a date I choose") },
        ]} />
      {value.choice === "date" ? (
        <Field id="access-end-date" type="date" required label={t("آخر يوم للوصول", "Last day of access")} value={value.date} min={firstEnd(start)} max={lastEnd(start)}
          error={tooEarly ? t("يجب ألا يسبق يوم الإضافة.", "It can't be before the day the product is added.") : undefined}
          onChange={(date) => onChange({ ...value, date })} />
      ) : null}
      {value.choice === "date" && isEndReady(value, start) ? (
        <p className="ma-help" style={{ margin: 0 }}>{t("ينتهي الوصول تلقائياً بنهاية يوم", "The access ends by itself at the end of")} <bdi>{formatDate(`${value.date}T00:00:00`)}</bdi>.</p>
      ) : null}
    </div>
  );
}
