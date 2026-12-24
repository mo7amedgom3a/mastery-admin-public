import * as Popover from "@radix-ui/react-popover";
import { useState } from "react";

import RangeCalendar, { type DayRange } from "@/components/kokonutui/range-calendar";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/kit";
import { riyadhRange, riyadhToday } from "@/lib/dates";
import { localeOf, useLang, useT } from "@/lib/i18n";

/** Days as `YYYY-MM-DD`, both included. `null` = no date filter. */
export type DateRangeValue = DayRange | null;

const MAX_DAYS = 3650;

/**
 * Date filter for list toolbars: a trigger that opens quick picks (today, last 3 days, last week…), a
 * "last N days" field and a month where a range is clicked or dragged. Every choice applies at once.
 */
export function DateRangePicker({
  value,
  onChange,
  required = false,
}: {
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  /** The page always needs a period: no "all dates". */
  required?: boolean;
}) {
  const t = useT();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState("");

  const today = riyadhToday();
  const presets = [
    ...(required ? [] : [{ label: t("كل الفترات", "All dates"), range: null }]),
    { label: t("اليوم", "Today"), range: riyadhRange(1) },
    { label: t("آخر 3 أيام", "Last 3 days"), range: riyadhRange(3) },
    { label: t("آخر أسبوع", "Last week"), range: riyadhRange(7) },
    { label: t("آخر 30 يومًا", "Last 30 days"), range: riyadhRange(30) },
    { label: t("هذا الشهر", "This month"), range: { from: `${today.slice(0, 8)}01`, to: today } },
  ];
  const active = presets.findIndex(({ range }) => range?.from === value?.from && range?.to === value?.to);
  const summary = presets[active]?.label ?? (value ? describeRange(value, localeOf(lang)) : "");

  const count = Number(days);
  const validCount = Number.isInteger(count) && count >= 1 && count <= MAX_DAYS;
  const pick = (next: DateRangeValue) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" className="ma-select-trigger ma-daterange__trigger" aria-label={`${t("الفترة", "Period")}: ${summary}`} data-placeholder={value ? undefined : ""}>
          <span className="ma-daterange__summary"><Icon name="calendar" />{summary}</span>
          <Icon name="chevron" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="ma-daterange" sideOffset={8} align="start" collisionPadding={8} aria-label={t("اختر الفترة", "Choose a period")}>
          <div className="ma-daterange__quick">
            {presets.map(({ label, range }, index) => (
              <button key={label} type="button" className="ma-daterange__preset" aria-pressed={index === active} onClick={() => pick(range)}>
                {label}
              </button>
            ))}
            <form
              className="ma-daterange__days"
              onSubmit={(event) => {
                event.preventDefault();
                if (validCount) pick(riyadhRange(count));
              }}
            >
              <label>
                {t("آخر", "Last")}
                <input
                  className="ma-input" type="number" inputMode="numeric" min={1} max={MAX_DAYS} step={1} value={days}
                  aria-label={t("عدد الأيام", "Number of days")} onChange={(event) => setDays(event.target.value)}
                />
                {t("يوم", "days")}
              </label>
              <Button type="submit" sm label={t("تطبيق", "Apply")} disabled={!validCount} />
            </form>
          </div>
          <RangeCalendar
            className="ma-daterange__calendar"
            value={value}
            onChange={pick}
            max={today}
            locale={localeOf(lang)}
            rtl={lang === "ar"}
            labels={{
              previous: t("الشهر السابق", "Previous month"),
              next: t("الشهر التالي", "Next month"),
              hint: t("انقر على يومين أو اسحب لتحديد فترة.", "Click two days, or drag, to select a range."),
              pickEnd: t("اختر اليوم الآخر، أو اليوم نفسه ليوم واحد.", "Pick the other day, or the same one for a single day."),
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function describeRange({ from, to }: DayRange, locale: string): string {
  const format = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return from === to ? format.format(new Date(from)) : format.formatRange(new Date(from), new Date(to));
}
