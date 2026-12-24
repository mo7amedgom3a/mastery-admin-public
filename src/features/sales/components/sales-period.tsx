import { useSearchParams } from "react-router-dom";

import { DateRangePicker, type DateRangeValue } from "@/components/ui/date-range-picker";
import { Button } from "@/components/ui/kit";
import { riyadhToday } from "@/lib/dates";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The page's period, kept in the address: `?period=today` (still today when the link is opened tomorrow) or
 * `?from=…&to=…`. Riyadh days; send them to the API with `riyadhBounds`.
 */
export function useSalesPeriod(): [DateRangeValue, (period: DateRangeValue) => void] {
  const [params, setParams] = useSearchParams();
  const today = riyadhToday();
  const [from, to] = [params.get("from") ?? "", params.get("to") ?? ""];
  const period = params.get("period") === "today" ? { from: today, to: today } : DAY.test(from) && DAY.test(to) && from <= to ? { from, to } : null;
  const setPeriod = (next: DateRangeValue) =>
    setParams((current) => {
      const changed = new URLSearchParams(current);
      for (const key of ["period", "from", "to"]) changed.delete(key);
      if (next && isToday(next)) changed.set("period", "today");
      else if (next) {
        changed.set("from", next.from);
        changed.set("to", next.to);
      }
      return changed;
    }, { replace: true, preventScrollReset: true });
  return [period, setPeriod];
}

export const isToday = (period: DateRangeValue): boolean => period?.from === riyadhToday() && period.to === period.from;

/** One click for today (a second one goes back to every date), beside the full date picker. */
export function SalesPeriodFilter({
  label,
  value,
  onChange,
  shown = value,
  required,
}: {
  /** What the button shows, e.g. «مبيعات اليوم». */
  label: string;
  value: DateRangeValue;
  onChange: (period: DateRangeValue) => void;
  /** The period in use when none was chosen. */
  shown?: DateRangeValue;
  required?: boolean;
}) {
  const active = isToday(value);
  const today = riyadhToday();
  return (
    <>
      <Button kind={active ? "primary" : "secondary"} icon="calendar" label={label} aria-pressed={active} onClick={() => onChange(active ? null : { from: today, to: today })} />
      <DateRangePicker value={shown} onChange={onChange} required={required} />
    </>
  );
}
