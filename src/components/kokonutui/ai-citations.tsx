"use client";

/**
 * @author: @kokonutui
 * @description: AI Inline Citations
 * @version: 1.0.0
 * @date: 2026-10-15
 * @license: MIT
 * @website: https://kokonutui.com
 * @github: https://github.com/kokonut-labs/kokonutui
 *
 * Added with `npx shadcn@latest add https://kokonutui.com/r/ai-citations.json` (rtl on: logical
 * paddings/margins). Changes for the admin app: kit tokens instead of zinc/sky + `dark:` (the theme
 * is `<html data-theme>`, not the OS), kit palette monograms, the preview stays `left-0` (its x is
 * measured physically), and three props — `labels` (translated text), `onOpen` (open in-app links
 * in place, e.g. through the router) and `defaultListOpen` (show the list without a click).
 */

import { ArrowUpRight, ChevronDown } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/cn";

export interface CitationSource {
  id: string;
  title: string;
  url: string;
  /** Short site name for the chip, such as `MDN`. Defaults to the host. */
  site?: string;
  /** The passage that backs the claim, shown in the preview. */
  snippet?: string;
}

export interface AnswerPart {
  text: string;
  /** Ids of the sources that back this text. A chip follows it. */
  cite?: string[];
}

interface AICitationsProps {
  /** The answer, split where citations go. Demo content when omitted. */
  parts?: AnswerPart[];
  sources?: CitationSource[];
  className?: string;
  /** Text shown to people (defaults are English). */
  labels?: {
    /** The list toggle, e.g. "3 sources". */
    sources?: (count: number) => string;
    /** A chip's accessible name prefix, e.g. "Sources". */
    chip?: string;
  };
  /**
   * Called instead of following a list link (plain left click). Use it for in-app paths
   * (`/marketing/blog/…`), which then open in place rather than in a new tab.
   */
  onOpen?: (source: CitationSource) => void;
  /** Show the source list open from the start. */
  defaultListOpen?: boolean;
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const CARD_WIDTH = 288;
const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 90;
/** After a preview closes, the next one within this window opens at once. */
const WARM_MS = 400;
/** Height to assume for a preview that hasn't been measured yet. */
const CARD_GUESS = 200;
const WWW = /^www\./;
const LAST_WORD = /\S+\s*$/;

const DEMO_SOURCES: CitationSource[] = [
  {
    id: "emil",
    title: "Great animations",
    url: "https://emilkowal.ski/ui/great-animations",
    site: "emilkowal.ski",
    snippet:
      "UI motion should be fast, mostly under 300ms, with an ease-out curve so movement starts right away. Popovers scale from their trigger.",
  },
  {
    id: "webdev",
    title: "Animations and performance",
    url: "https://web.dev/articles/animations-and-performance",
    site: "web.dev",
    snippet:
      "Stick to transform and opacity where you can. Changing them skips layout and paint, so the compositor can run the animation.",
  },
  {
    id: "mdn-perf",
    title: "CSS and JavaScript animation performance",
    url: "https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/CSS_JavaScript_animation_performance",
    site: "MDN",
    snippet:
      "Properties that trigger layout are expensive to animate. Transforms and opacity can be handed to the GPU.",
  },
  {
    id: "mdn-reduce",
    title: "prefers-reduced-motion",
    url: "https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion",
    site: "MDN",
    snippet:
      "Detects whether the user asked the system to minimize non-essential motion.",
  },
];

const DEMO_PARTS: AnswerPart[] = [
  { text: "Keep the dropdown quick. " },
  {
    text: "Most UI motion should finish in under 300ms, and an ease-out curve feels faster than ease-in at the same duration.",
    cite: ["emil"],
  },
  { text: " " },
  {
    text: "Animate only transform and opacity, which the browser can run without layout or paint.",
    cite: ["webdev", "mdn-perf"],
  },
  { text: " " },
  {
    text: "When someone asks for reduced motion, swap the movement for a plain fade.",
    cite: ["mdn-reduce"],
  },
  { text: " Finally, " },
  {
    text: "scale the menu from its trigger rather than its center",
    cite: ["emil"],
  },
  { text: ", so it feels attached to the button that opened it." },
];

const hostOf = (url: string) => {
  // An in-app path has no host: show the path.
  if (url.startsWith("/")) {
    return url;
  }
  try {
    return new URL(url).hostname.replace(WWW, "");
  } catch {
    return url;
  }
};
const siteOf = (source: CitationSource) => source.site ?? hostOf(source.url);

/** Kit palette tints for the monograms. A site keeps its tint everywhere it shows. */
const MONOGRAM_TINTS = [
  "bg-[var(--sky)] text-[var(--ink)]",
  "bg-[var(--purple)] text-white",
  "bg-[var(--teal)] text-[var(--ink)]",
  "bg-[var(--yellow)] text-[var(--ink)]",
  "bg-[var(--pink)] text-white",
];
/** One tint per site, in the order the sites are listed. */
function siteTints(sources: CitationSource[]) {
  const tints = new Map<string, string>();
  for (const source of sources) {
    const site = siteOf(source);
    if (!tints.has(site)) {
      tints.set(site, MONOGRAM_TINTS[tints.size % MONOGRAM_TINTS.length]);
    }
  }
  return tints;
}

function Monogram({
  source,
  tint,
  className,
}: {
  source: CitationSource;
  tint?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-[4px] font-semibold text-[9px] uppercase",
        tint ?? MONOGRAM_TINTS[0],
        className
      )}
    >
      {siteOf(source).charAt(0)}
    </span>
  );
}

interface Preview {
  /** Index of the cited part the chip belongs to. */
  part: number;
  x: number;
  y: number;
  /** Opens under the chip when there is no room above it on screen. */
  below: boolean;
  /** Card width, measured when it opens (never read from a ref during render). */
  width: number;
}

/**
 * Opens a preview after a short hover, and lets it glide from chip to chip
 * without re-entering while the user moves along a sentence.
 */
function usePreview() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [warm, setWarm] = useState(false);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastClosed = useRef(0);

  const clear = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
    }
  }, []);

  const show = useCallback(
    (next: Preview, immediate = false) => {
      clear();
      const isWarm =
        preview !== null || Date.now() - lastClosed.current < WARM_MS;
      if (immediate || isWarm) {
        setWarm(preview !== null);
        setPreview(next);
        return;
      }
      openTimer.current = setTimeout(() => {
        setWarm(false);
        setPreview(next);
      }, OPEN_DELAY_MS);
    },
    [preview, clear]
  );

  const hide = useCallback(
    (immediate = false) => {
      clear();
      const close = () => {
        lastClosed.current = Date.now();
        setPreview(null);
      };
      if (immediate) {
        close();
        return;
      }
      closeTimer.current = setTimeout(close, CLOSE_DELAY_MS);
    },
    [clear]
  );

  useEffect(() => clear, [clear]);

  return { preview, warm, show, hide };
}

export default function AICitations({
  parts = DEMO_PARTS,
  sources = DEMO_SOURCES,
  className,
  labels,
  onOpen,
  defaultListOpen = false,
}: AICitationsProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { preview, warm, show, hide } = usePreview();
  const [hoveredSource, setHoveredSource] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(defaultListOpen);
  const previewId = useId();
  const listId = useId();

  const byId = new Map(sources.map((source) => [source.id, source]));
  const tints = siteTints(sources);
  // Sources numbered in the order the answer first cites them.
  const order: string[] = [];
  for (const part of parts) {
    for (const id of part.cite ?? []) {
      if (!order.includes(id) && byId.has(id)) {
        order.push(id);
      }
    }
  }
  const cited = order
    .map((id) => byId.get(id))
    .filter((source): source is CitationSource => Boolean(source));

  const cardRef = useRef<HTMLDivElement>(null);
  const cardHeight = useRef(CARD_GUESS);
  const place = (index: number, chip: HTMLElement): Preview => {
    const root = rootRef.current?.getBoundingClientRect();
    const rect = chip.getBoundingClientRect();
    const width = Math.min(CARD_WIDTH, root?.width ?? CARD_WIDTH);
    const left = rect.left - (root?.left ?? 0) + rect.width / 2 - width / 2;
    const max = (root?.width ?? width) - width;
    // A chip on the first line of a chat sits under its header: open below
    // rather than get clipped.
    const below = rect.top < cardHeight.current + 16;
    return {
      part: index,
      x: Math.min(Math.max(0, left), Math.max(0, max)),
      y: below
        ? rect.bottom - (root?.top ?? 0) + 8
        : rect.top - (root?.top ?? 0) - 8,
      below,
      width,
    };
  };

  // Remember how tall the open preview is, to decide the next one's side.
  useLayoutEffect(() => {
    if (preview && cardRef.current) {
      cardHeight.current = cardRef.current.offsetHeight;
    }
  });

  const active = preview ? parts[preview.part] : null;
  const activeSources = (active?.cite ?? [])
    .map((id) => byId.get(id))
    .filter((source): source is CitationSource => Boolean(source));

  // Escape, or a press anywhere but a chip, closes a preview opened by
  // keyboard or tap. iOS doesn't focus a tapped button, so blur alone would
  // leave a tapped preview open.
  useEffect(() => {
    if (!preview) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        hide(true);
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (
        !(
          event.target instanceof Element &&
          event.target.closest("[data-citation-chip]")
        )
      ) {
        hide(true);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [preview, hide]);

  return (
    <MotionConfig reducedMotion="user">
      <div className={cn("relative w-full max-w-lg", className)} ref={rootRef}>
        <p className="m-0 text-pretty text-[14.5px] text-fg leading-7">
          {parts.map((part, index) => {
            const partSources = (part.cite ?? [])
              .map((id) => byId.get(id))
              .filter((source): source is CitationSource => Boolean(source));
            if (partSources.length === 0) {
              // biome-ignore lint/suspicious/noArrayIndexKey: parts are an ordered, static answer
              return <span key={index}>{part.text}</span>;
            }
            const first = partSources[0];
            const isActive = preview?.part === index;
            const isLinked = partSources.some(
              (source) => source.id === hoveredSource
            );
            // The claim a chip supports lights up while it's previewed.
            const claim = cn(
              "rounded-[3px] decoration-1 underline-offset-4 transition-[background-color,text-decoration-color] duration-150",
              isActive || isLinked
                ? "bg-[color-mix(in_srgb,var(--focus)_14%,transparent)] underline decoration-[var(--focus)]"
                : "bg-transparent underline decoration-transparent"
            );
            // The last word rides with the chip, so a chip never starts a
            // line on its own.
            const tail = part.text.match(LAST_WORD)?.[0].trimEnd() ?? "";
            const head = part.text.slice(0, part.text.length - tail.length);
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: parts are an ordered, static answer
              <span key={index}>
                {head && <span className={claim}>{head}</span>}
                <span className="whitespace-nowrap">
                  {tail && <span className={claim}>{tail}</span>}
                  {"\u00a0"}
                  <button
                    aria-describedby={isActive ? previewId : undefined}
                    aria-label={`${labels?.chip ?? "Sources"}: ${partSources.map(siteOf).join(", ")}`}
                    className={cn(
                      "inline-flex h-5 translate-y-[-1px] items-center gap-1 rounded-full py-0 pe-1.5 ps-0.5 align-middle font-medium text-[11px] outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
                      isActive || isLinked
                        ? "bg-fg text-surface"
                        : "bg-[var(--fill-soft)] text-fg-muted hover:bg-[var(--fill-soft-hover)]"
                    )}
                    data-citation-chip=""
                    onBlur={() => hide(true)}
                    // Focus already opened it for mouse and keyboard; a tap
                    // on touch opens it here. Blur or Escape closes it.
                    onClick={(event) =>
                      show(place(index, event.currentTarget), true)
                    }
                    onFocus={(event) =>
                      show(place(index, event.currentTarget), true)
                    }
                    onPointerEnter={(event) => {
                      if (event.pointerType === "mouse") {
                        show(place(index, event.currentTarget));
                      }
                    }}
                    onPointerLeave={(event) => {
                      if (event.pointerType === "mouse") {
                        hide();
                      }
                    }}
                    type="button"
                  >
                    <Monogram
                      className="size-4 rounded-full"
                      source={first}
                      tint={tints.get(siteOf(first))}
                    />
                    {siteOf(first)}
                    {partSources.length > 1 && (
                      <span className="opacity-60">
                        +{partSources.length - 1}
                      </span>
                    )}
                  </button>
                </span>
              </span>
            );
          })}
        </p>

        {/* One preview for every chip. It glides between chips once open,
            and fades in fresh after a pause. */}
        <AnimatePresence>
          {preview && activeSources.length > 0 && (
            <motion.div
              animate={{
                opacity: 1,
                scale: 1,
                x: preview.x,
                y: preview.y,
              }}
              className="pointer-events-none absolute top-0 left-0 z-10"
              exit={{
                opacity: 0,
                scale: 0.97,
                transition: { duration: 0.1, ease: EASE_OUT },
              }}
              id={previewId}
              initial={{ opacity: 0, scale: 0.97, x: preview.x, y: preview.y }}
              role="tooltip"
              style={{
                // This box's top edge is the side facing the chip: the
                // card's bottom when it hangs above, its top when below.
                // Either way it grows from there, toward the chip.
                transformOrigin: "50% 0%",
                width: preview.width,
              }}
              transition={{
                opacity: { duration: 0.14, ease: EASE_OUT },
                scale: { duration: 0.14, ease: EASE_OUT },
                x: warm ? { duration: 0.22, ease: EASE_OUT } : { duration: 0 },
                y: warm ? { duration: 0.22, ease: EASE_OUT } : { duration: 0 },
              }}
            >
              <div
                className={cn(
                  "rounded-xl bg-surface p-1 shadow-[0_8px_24px_-8px_rgb(0_0_0/0.2)] ring-1 ring-line",
                  !preview.below && "-translate-y-full"
                )}
                ref={cardRef}
              >
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.div
                    animate={{ opacity: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, filter: "blur(2px)" }}
                    initial={{ opacity: 0, filter: "blur(2px)" }}
                    key={preview.part}
                    transition={{ duration: 0.16, ease: EASE_OUT }}
                  >
                    {activeSources.map((source) => (
                      <div className="rounded-lg p-2.5" key={source.id}>
                        <div className="flex items-center gap-1.5 text-xs text-fg-muted">
                          <Monogram
                            source={source}
                            tint={tints.get(siteOf(source))}
                          />
                          <span className="truncate">{hostOf(source.url)}</span>
                          <span className="ms-auto shrink-0 tabular-nums">
                            {order.indexOf(source.id) + 1}
                          </span>
                        </div>
                        <p className="m-0 mt-1.5 font-medium text-sm text-fg leading-snug">
                          {source.title}
                        </p>
                        {source.snippet && (
                          <p className="m-0 mt-1 line-clamp-3 text-xs text-fg-muted leading-relaxed">
                            {source.snippet}
                          </p>
                        )}
                      </div>
                    ))}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {cited.length > 0 && (
          <div className="mt-4">
            <button
              aria-controls={listId}
              aria-expanded={listOpen}
              className="group/sources flex items-center gap-2 rounded-full py-1 pe-2.5 ps-1 text-xs text-fg-muted outline-hidden transition-colors duration-150 hover:bg-[var(--fill-soft)] focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
              onClick={() => setListOpen((open) => !open)}
              type="button"
            >
              <span className="flex -space-x-1">
                {cited.slice(0, 4).map((source) => (
                  <Monogram
                    className="size-5 rounded-full ring-2 ring-surface"
                    key={source.id}
                    source={source}
                    tint={tints.get(siteOf(source))}
                  />
                ))}
              </span>
              {labels?.sources ? labels.sources(cited.length) : `${cited.length} sources`}
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-3.5 text-fg-muted transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
                  listOpen && "rotate-180"
                )}
              />
            </button>
            <AnimatePresence initial={false}>
              {listOpen && (
                <motion.ol
                  animate={{ height: "auto", opacity: 1 }}
                  className="m-0 list-none overflow-hidden p-0"
                  exit={{ height: 0, opacity: 0 }}
                  id={listId}
                  initial={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22, ease: EASE_OUT }}
                >
                  {cited.map((source, index) => (
                    <li className="pt-1 first:pt-2" key={source.id}>
                      <a
                        className="group/source flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-inherit no-underline outline-hidden transition-colors duration-150 hover:bg-[var(--fill-soft)] focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                        href={source.url}
                        onBlur={() => setHoveredSource(null)}
                        onClick={(event: ReactMouseEvent) => {
                          if (
                            !onOpen ||
                            event.button !== 0 ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          ) {
                            return;
                          }
                          event.preventDefault();
                          onOpen(source);
                        }}
                        onFocus={() => setHoveredSource(source.id)}
                        onPointerEnter={() => setHoveredSource(source.id)}
                        onPointerLeave={() => setHoveredSource(null)}
                        {...(source.url.startsWith("/")
                          ? {}
                          : { rel: "noopener noreferrer", target: "_blank" })}
                      >
                        <span className="w-3 shrink-0 text-end text-xs text-fg-muted tabular-nums">
                          {index + 1}
                        </span>
                        <Monogram
                          source={source}
                          tint={tints.get(siteOf(source))}
                        />
                        <span className="min-w-0 flex-1 truncate text-sm text-fg">
                          {source.title}
                        </span>
                        <span className="hidden max-w-[45%] shrink-0 truncate text-xs text-fg-muted sm:inline" dir="ltr">
                          {hostOf(source.url)}
                        </span>
                        <ArrowUpRight
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-fg-muted transition-colors duration-150 group-hover/source:text-fg rtl:-scale-x-100"
                        />
                      </a>
                    </li>
                  ))}
                </motion.ol>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
