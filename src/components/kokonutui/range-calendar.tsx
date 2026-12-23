"use client";

/**
 * @author: @dorianbaffier
 * @description: Stay Picker
 * @version: 1.0.0
 * @date: 2026-10-22
 * @license: MIT
 * @website: https://kokonutui.com
 * @github: https://github.com/kokonut-labs/kokonutui
 *
 * From https://kokonutui.com/r/stay-picker.json. The month, the drag selection and the pill that wraps
 * from row to row are kept; prices, sold-out nights, minimum nights and the booking step are gone, because
 * here it picks a report range. Other changes for the admin app: both ends are inclusive (one day is a
 * valid range, and picking backwards works), kit tokens instead of zinc + `dark:`, right-to-left weeks and
 * arrow keys, translated labels, weeks start on Sunday, and days after `max` can't be picked.
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { cn } from "@/lib/cn";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const DAY_MS = 86_400_000;
/** Height of one week row and of the pill inside it, in px. */
const ROW = 42;
const PILL = 36;

export type DayRange = { from: string; to: string };

export interface RangeCalendarProps {
  /** Selected range as YYYY-MM-DD, both ends included; null when nothing is selected. */
  value: DayRange | null;
  onChange: (range: DayRange) => void;
  /** Last day that can be picked (YYYY-MM-DD). */
  max: string;
  /** BCP 47 locale for month, weekday and day names. */
  locale: string;
  rtl?: boolean;
  labels: { previous: string; next: string; hint: string; pickEnd: string };
  className?: string;
}

/** Days since 1970, so ranges can cross months. */
const dayOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const isoOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const firstOf = (year: number, month: number) => Date.UTC(year, month, 1) / DAY_MS;

interface Segment {
  row: number;
  from: number;
  to: number;
  roundStart: boolean;
  roundEnd: boolean;
}

/** One row of the pill as a clip over a full-width bar, so it grows on the GPU. */
function clipFor(s: Segment, rtl: boolean) {
  const before = (s.from / 7) * 100;
  const after = 100 - ((s.to + 1) / 7) * 100;
  const start = s.roundStart ? "18px" : "0px";
  const end = s.roundEnd ? "18px" : "0px";
  const [left, right, l, r] = rtl ? [after, before, end, start] : [before, after, start, end];
  return `inset(0% ${right}% 0% ${left}% round ${l} ${r} ${r} ${l})`;
}

/** The range, cut into one segment per week row it crosses. */
function segmentsFor(range: readonly [number, number] | null, first: number, daysIn: number, lead: number) {
  const segments: Segment[] = [];
  if (!range) return segments;
  const a = Math.max(range[0], first);
  const b = Math.min(range[1], first + daysIn - 1);
  if (a > b) return segments;
  const ia = a - first + lead;
  const ib = b - first + lead;
  for (let row = Math.floor(ia / 7); row <= Math.floor(ib / 7); row++) {
    const from = Math.max(ia, row * 7);
    const to = Math.min(ib, row * 7 + 6);
    segments.push({
      row,
      from: from % 7,
      to: to % 7,
      roundStart: from === ia && a === range[0],
      roundEnd: to === ib && b === range[1],
    });
  }
  return segments;
}

export default function RangeCalendar({ value, onChange, max, locale, rtl = false, labels, className }: RangeCalendarProps) {
  const [view, setView] = useState(() => {
    const date = new Date(`${value?.to ?? max}T00:00:00Z`);
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
  });
  const [direction, setDirection] = useState(1);
  // The first day picked, until the second one completes the range.
  const [anchor, setAnchor] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const reduceMotion = Boolean(useReducedMotion());
  const rootRef = useRef<HTMLDivElement>(null);
  // Set while the pointer is down; `fresh` when that press started the range.
  const press = useRef<{ fresh: boolean } | null>(null);

  const last = dayOf(max);
  const first = firstOf(view.year, view.month);
  const daysIn = firstOf(view.year, view.month + 1) - first;
  const lead = new Date(first * DAY_MS).getUTCDay();
  const rows = Math.ceil((lead + daysIn) / 7);
  const days = Array.from({ length: daysIn }, (_, index) => first + index);

  const picking = anchor !== null;
  let range: readonly [number, number] | null = value ? [dayOf(value.from), dayOf(value.to)] : null;
  if (anchor !== null) range = [Math.min(anchor, hover ?? anchor), Math.max(anchor, hover ?? anchor)];
  const segments = segmentsFor(range, first, daysIn, lead);

  const format = (options: Intl.DateTimeFormatOptions) => {
    const formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
    return (day: number) => formatter.format(new Date(day * DAY_MS));
  };
  const monthName = format({ month: "long", year: "numeric" });
  const longDay = format({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const weekday = format({ weekday: rtl ? "long" : "short" });
  // 1970-01-04 was a Sunday.
  const weekdays = Array.from({ length: 7 }, (_, index) => weekday(3 + index).replace(/^ال/, ""));

  const complete = (from: number, to: number) => {
    setAnchor(null);
    setHover(null);
    onChange({ from: isoOf(Math.min(from, to)), to: isoOf(Math.max(from, to)) });
  };
  const choose = (day: number) => {
    if (day > last) return;
    if (anchor === null) setAnchor(day);
    else complete(anchor, day);
  };

  const dayAt = (event: PointerEvent) => {
    const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-day]");
    const day = cell ? Number(cell.dataset.day) : null;
    return day !== null && day <= last ? day : null;
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const day = dayAt(event);
    if (day === null) return;
    press.current = { fresh: anchor === null };
    if (anchor === null) setAnchor(day);
    else setHover(day);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (anchor === null) return;
    const day = dayAt(event);
    if (day !== null) setHover(day);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const pressed = press.current;
    press.current = null;
    if (!pressed || anchor === null) return;
    const day = dayAt(event);
    // Releasing where the range began leaves it open for a second click.
    if (day === null || (pressed.fresh && day === anchor)) return;
    complete(anchor, day);
  };

  const go = (delta: number) => {
    setDirection(delta);
    setView(({ year, month }) => {
      const next = new Date(Date.UTC(year, month + delta, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, day: number) => {
    const forward = rtl ? -1 : 1;
    const step = ({ ArrowLeft: -forward, ArrowRight: forward, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[event.key];
    if (step) {
      event.preventDefault();
      const next = day + step;
      if (next > last) return;
      const focusDay = () => rootRef.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
      if (next < first || next >= first + daysIn) {
        go(next < first ? -1 : 1);
        requestAnimationFrame(focusDay);
      } else {
        focusDay();
      }
      if (picking) setHover(next);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(day);
    }
  };

  const spring = reduceMotion ? { duration: 0 } : { type: "spring" as const, duration: 0.35, bounce: 0 };
  const fade = { duration: reduceMotion ? 0 : 0.18, ease: EASE_OUT };
  // Later months come in from the end side, whichever side that is.
  const shift = reduceMotion ? 0 : 14 * direction * (rtl ? -1 : 1);
  const inMonth = (day: number) => day >= first && day < first + daysIn;
  // The one day Tab lands on.
  const tabDay = [anchor, range?.[1], last].find((day): day is number => day != null && inMonth(day)) ?? first;
  const viewKey = `${view.year}-${view.month}`;
  const [Previous, Next] = rtl ? [ChevronRight, ChevronLeft] : [ChevronLeft, ChevronRight];

  return (
    <div ref={rootRef} className={cn("w-full select-none", className)}>
      <div className="flex items-center justify-between gap-2 ps-2">
        <div className="relative h-6 flex-1 overflow-hidden">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.p
              key={viewKey}
              aria-live="polite"
              className="m-0 text-[14px] leading-6 font-medium text-[var(--text)]"
              initial={{ opacity: 0, x: shift }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -shift }}
              transition={fade}
            >
              {monthName(first)}
            </motion.p>
          </AnimatePresence>
        </div>
        {([[-1, labels.previous, Previous], [1, labels.next, Next]] as const).map(([delta, label, Glyph]) => (
          <button
            key={delta}
            type="button"
            aria-label={label}
            disabled={delta > 0 && first + daysIn > last}
            onClick={() => go(delta)}
            className="flex size-8 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--fill-soft)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--focus)] disabled:pointer-events-none disabled:opacity-35"
          >
            <Glyph aria-hidden className="size-4" />
          </button>
        ))}
      </div>

      <div aria-hidden="true" className="mt-2 grid grid-cols-7 text-center text-[11px] leading-5 text-[var(--text-muted)]">
        {weekdays.map((name) => <span key={name}>{name}</span>)}
      </div>

      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={viewKey}
          initial={{ opacity: 0, x: shift }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -shift }}
          transition={fade}
        >
          <div
            role="group"
            aria-label={monthName(first)}
            className="relative touch-none"
            style={{ height: rows * ROW }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => { press.current = null; }}
          >
            {segments.map((s) => (
              <motion.div
                key={s.row}
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bg-[var(--fill-soft-hover)]"
                style={{ top: s.row * ROW + (ROW - PILL) / 2, height: PILL }}
                initial={{ clipPath: clipFor({ ...s, to: s.from, roundStart: true, roundEnd: true }, rtl), opacity: 0 }}
                animate={{ clipPath: clipFor(s, rtl), opacity: 1 }}
                transition={{ ...spring, opacity: fade }}
              />
            ))}

            {days.map((day, index) => {
              const cell = index + lead;
              const edge = range !== null && (day === range[0] || day === range[1]);
              const inside = range !== null && day > range[0] && day < range[1];
              const off = day > last;
              return (
                <button
                  key={day}
                  type="button"
                  data-day={day}
                  aria-label={longDay(day)}
                  aria-pressed={edge || inside}
                  aria-current={day === last ? "date" : undefined}
                  disabled={off}
                  tabIndex={day === tabDay ? 0 : -1}
                  onKeyDown={(event) => onKeyDown(event, day)}
                  // Pointers are handled on the grid; this is for assistive tech, whose clicks have no detail.
                  onClick={(event) => { if (event.detail === 0) choose(day); }}
                  className="group absolute flex cursor-pointer items-center justify-center border-0 bg-transparent p-0 outline-none disabled:cursor-default"
                  style={{ insetInlineStart: `${((cell % 7) / 7) * 100}%`, top: Math.floor(cell / 7) * ROW, width: `${100 / 7}%`, height: ROW }}
                >
                  <span
                    className={cn(
                      "relative flex size-9 items-center justify-center rounded-full text-[13px] font-medium tabular-nums transition-colors duration-150",
                      "group-focus-visible:outline-2 group-focus-visible:outline-offset-1 group-focus-visible:outline-[var(--focus)]",
                      edge ? "bg-[var(--text)] text-[var(--surface)]" : off ? "text-[var(--text-muted)] opacity-45" : "text-[var(--text)]",
                      !(edge || inside || off) && "group-hover:bg-[var(--fill-soft)]",
                    )}
                  >
                    {index + 1}
                    {day === last && !edge ? <span aria-hidden="true" className="absolute bottom-1 size-1 rounded-full bg-[var(--accent)]" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>

      <p aria-live="polite" className="m-0 mt-1 ps-2 text-[12px] leading-5 text-[var(--text-muted)]">
        {picking ? labels.pickEnd : labels.hint}
      </p>
    </div>
  );
}
