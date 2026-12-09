/* oxlint-disable react/only-export-components */
/**
 * The copilot's thinking level (PLAN-AI-CHAT-FEATURES.md, feature 2): a small picker next to the attach
 * button (auto · none · low · medium · high, remembered per agent) and the reply footer that says how
 * long the agent thought, at which level, and what the turn cost.
 */
import { Brain, Check } from "lucide-react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { AgentEffort, AgentEffortInfo } from "@/lib/api/agents/agents";
import { cn } from "@/lib/cn";
import { useLang, useT } from "@/lib/i18n";

const LEVELS: AgentEffort[] = ["auto", "none", "low", "medium", "high"];
const RANK: Record<string, number> = { none: 0, low: 1, medium: 2, high: 3 };

export const EFFORT_NAMES: Record<AgentEffort, [string, string]> = {
  auto: ["تلقائي", "Auto"],
  none: ["بدون", "None"],
  low: ["منخفض", "Low"],
  medium: ["متوسط", "Medium"],
  high: ["عالٍ", "High"],
};

const HINTS: Record<AgentEffort, [string, string]> = {
  auto: ["يختار المستوى حسب طلبك", "Picks the level from your request"],
  none: ["أسرع رد، للأسئلة السريعة", "Fastest, for quick lookups"],
  low: ["للأسئلة والاستعلامات", "For questions and lookups"],
  medium: ["للكتابة والتعديل", "For drafting and editing"],
  high: ["للخطط والمراجعات الشاملة، أبطأ وأعلى تكلفة", "For plans and wide reviews; slower and costlier"],
};

export function EffortPicker({
  value,
  max,
  onChange,
  disabled,
}: {
  value: AgentEffort;
  /** The highest level the deployment allows; levels above it are disabled. */
  max: string;
  onChange: (value: AgentEffort) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const allowed = (level: AgentEffort) => level === "auto" || RANK[level] <= (RANK[max] ?? 3);
  const name = t(...EFFORT_NAMES[value]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={t(`مستوى التفكير: ${name}`, `Thinking level: ${name}`)}
        className={cn(
          "mb-0.5 flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border-0 bg-transparent px-2 text-[12px] text-fg-muted",
          "transition-[background-color,color] duration-150 hover:bg-[var(--fill-soft)] hover:text-fg",
          "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--focus)] disabled:opacity-40",
          value !== "auto" && "text-[var(--agent)]",
        )}
      >
        <Brain className="size-4" />
        <span>{name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="min-w-56">
        <DropdownMenuLabel>{t("مستوى التفكير", "Thinking level")}</DropdownMenuLabel>
        {LEVELS.map((level) => (
          <DropdownMenuItem
            key={level}
            disabled={!allowed(level)}
            onSelect={() => onChange(level)}
            className="flex items-start gap-2"
          >
            <Check className={cn("mt-0.5 size-3.5 shrink-0", level === value ? "opacity-100" : "opacity-0")} />
            <span className="flex flex-col">
              <span className="text-[13px] text-fg">{t(...EFFORT_NAMES[level])}</span>
              <span className="text-[11.5px] text-fg-muted">
                {allowed(level) ? t(...HINTS[level]) : t("غير متاح في هذه البيئة", "Not allowed here")}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function seconds(ms: number, ar: boolean): string {
  const value = ms < 10_000 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000));
  return ar ? `${value} ث` : `${value}s`;
}

function cost(usd: number): string {
  return usd >= 0.01 ? `$${usd.toFixed(2)}` : `$${usd.toFixed(4)}`;
}

/** «فكّر 12 ث · متوسط · $0.004», and why the level was lowered when it was. */
export function EffortFooter({ effort, durationMs, costUsd }: { effort?: AgentEffortInfo; durationMs?: number; costUsd?: number }) {
  const t = useT();
  const ar = useLang() === "ar";
  if (!effort && durationMs == null) return null;
  const parts = [
    durationMs != null ? t(`فكّر ${seconds(durationMs, true)}`, `Thought ${seconds(durationMs, false)}`) : null,
    effort
      ? `${t(...EFFORT_NAMES[effort.effort])}${effort.requested === "auto" && effort.why !== "stored" ? t(" (تلقائي)", " (auto)") : ""}`
      : null,
    costUsd ? cost(costUsd) : null,
  ].filter(Boolean);
  const lowered =
    effort?.lowered === "daily_cap"
      ? t("خُفّض من «عالٍ»: انتهى الحد اليومي", "Lowered from High: daily limit reached")
      : effort?.lowered === "ceiling"
        ? t("خُفّض إلى أعلى مستوى مسموح", "Lowered to the highest level allowed")
        : null;
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-fg-muted" dir={ar ? "rtl" : "ltr"}>
      <Brain className="size-3.5" aria-hidden="true" />
      <span>{parts.join(" · ")}</span>
      {lowered ? <span className="text-[var(--warning,inherit)]">— {lowered}</span> : null}
    </p>
  );
}
