import { useCallback, useEffect, useRef, useState } from "react";

import { Icon } from "@/components/ui/icon";
import type { AgentFormOption } from "@/lib/api/agents/agents";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";

import { hasPreview, OptionPreview } from "./option-previews";

const SKETCH_WIDTH = 320;
const SKETCH_HEIGHT = 200;

/**
 * A screen the agent drew. Model output, so it is only ever a picture: no scripts (`sandbox=""`), no
 * network (the page's own policy), no clicks or focus.
 */
function Sketch({ html }: { html: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(0.7);
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / SKETCH_WIDTH));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const page = `<!doctype html><html dir="rtl"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:#fff;color:#1a1a1a;font:13px/1.5 system-ui,sans-serif}</style></head><body>${html}</body></html>`;
  return (
    <span ref={box} dir="ltr" className="block h-full overflow-hidden">
      <iframe
        title=""
        aria-hidden
        tabIndex={-1}
        sandbox=""
        loading="lazy"
        srcDoc={page}
        className="pointer-events-none block origin-top-left border-0"
        style={{ width: SKETCH_WIDTH, height: SKETCH_HEIGHT, transform: `scale(${scale})` }}
      />
    </span>
  );
}

/**
 * The answers of one question as cards with a picture, in a row that scrolls sideways. Each card is a
 * toggle button, so the keyboard and screen readers use it like the plain options; the arrows only scroll.
 */
export function OptionCarousel({ cards, picked, suggested, onPick, busy = false, labelledBy }: {
  cards: AgentFormOption[];
  picked: string[];
  suggested: string[];
  onPick: (label: string) => void;
  busy?: boolean;
  labelledBy: string;
}) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const node = row.current;
    if (!node) return;
    // In a right-to-left row `scrollLeft` runs from 0 down to a negative number.
    const moved = Math.abs(node.scrollLeft);
    setEdge({ start: moved < 2, end: moved + node.clientWidth >= node.scrollWidth - 2 });
  }, []);

  useEffect(() => {
    const node = row.current;
    if (!node) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [measure, cards.length]);

  const move = (step: 1 | -1) => {
    const node = row.current;
    if (!node) return;
    const rtl = getComputedStyle(node).direction === "rtl";
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollBy({ left: step * (rtl ? -1 : 1) * Math.max(200, node.clientWidth * 0.8), behavior: calm ? "auto" : "smooth" });
  };

  const arrow = (step: 1 | -1, off: boolean) => (
    <button
      type="button"
      disabled={off}
      onClick={() => move(step)}
      aria-label={step === 1 ? t("الخيارات التالية", "Next options") : t("الخيارات السابقة", "Previous options")}
      className="inline-grid size-8 cursor-pointer place-items-center rounded-full border border-line bg-surface text-fg transition-colors hover:bg-[color-mix(in_oklab,var(--agent)_12%,var(--surface))] focus-visible:outline-2 focus-visible:outline-[var(--focus)] disabled:cursor-default disabled:opacity-35"
    >
      <Icon name={step === 1 ? "chevronEnd" : "chevronStart"} className="size-4 rtl:-scale-x-100" />
    </button>
  );

  return (
    <div className="grid min-w-0 gap-2">
      <div
        ref={row}
        role="group"
        aria-labelledby={labelledBy}
        onScroll={measure}
        className="-mx-1 flex snap-x snap-proximity scroll-px-1 gap-3 overflow-x-auto px-1 pt-1 pb-2 [scrollbar-width:thin]"
      >
        {cards.map((card) => {
          const on = picked.includes(card.label);
          const drawn = card.sketch || hasPreview(card.preview);
          return (
            <button
              key={card.label}
              type="button"
              aria-pressed={on}
              disabled={busy}
              onClick={() => onPick(card.label)}
              className={cn(
                "relative flex w-[min(224px,72vw)] shrink-0 cursor-pointer snap-start flex-col overflow-hidden rounded-2xl border-2 bg-surface text-start text-fg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:cursor-default disabled:opacity-60",
                on ? "border-[var(--agent)]" : "border-line hover:border-[color-mix(in_oklab,var(--agent)_55%,var(--line))]",
              )}
            >
              {drawn ? (
                <span aria-hidden className="block aspect-[8/5] w-full overflow-hidden border-b border-line bg-[color-mix(in_oklab,var(--agent)_6%,var(--surface))]">
                  {card.sketch ? <Sketch html={card.sketch} /> : <OptionPreview name={card.preview ?? ""} />}
                </span>
              ) : null}
              <span
                aria-hidden
                className={cn(
                  "absolute end-2 top-2 inline-grid size-6 place-items-center rounded-full border",
                  on ? "border-transparent bg-[var(--agent)] text-white" : "border-line bg-surface text-transparent",
                )}
              >
                <Icon name="check" className="size-3.5" />
              </span>
              <span dir="auto" className={cn("grid gap-1 p-3", drawn ? null : "pe-10")}>
                <span className="text-[13.5px] leading-5 font-bold">{card.label}</span>
                {card.description ? <span className="text-[12.5px] leading-5 text-fg-muted">{card.description}</span> : null}
                {suggested.includes(card.label) ? <span className="text-[11.5px] text-fg-muted">{t("مقترح", "suggested")}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
      {edge.start && edge.end ? null : (
        <div className="flex items-center gap-2">
          {arrow(-1, edge.start)}
          {arrow(1, edge.end)}
        </div>
      )}
    </div>
  );
}
