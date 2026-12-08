import { type KeyboardEvent, useRef } from "react";
import { motion } from "motion/react";

import { Icon, type IconName } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

export type ExecTab<K extends string> = { key: K; label: string; icon: IconName; badge?: number };

/**
 * The Executive room's section switcher: a WAI-ARIA tablist with a sliding indicator.
 * Arrow keys follow the reading direction (RTL flips them), Home/End jump to the ends.
 */
export function ExecTabs<K extends string>({
  tabs,
  active,
  onChange,
  label,
  idPrefix = "exec",
}: {
  tabs: ExecTab<K>[];
  active: K;
  onChange: (key: K) => void;
  label: string;
  idPrefix?: string;
}) {
  const refs = useRef(new Map<K, HTMLButtonElement>());

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((tab) => tab.key === active);
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    let next = -1;
    if (event.key === "ArrowRight") next = index + (rtl ? -1 : 1);
    else if (event.key === "ArrowLeft") next = index + (rtl ? 1 : -1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    const target = tabs[(next + tabs.length) % tabs.length];
    onChange(target.key);
    refs.current.get(target.key)?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className="ma-exec-tabs" onKeyDown={onKeyDown}>
      {tabs.map((tab) => {
        const selected = tab.key === active;
        return (
          <button
            key={tab.key}
            ref={(node) => {
              if (node) refs.current.set(tab.key, node);
              else refs.current.delete(tab.key);
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.key}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${tab.key}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.key)}
            className={cn("ma-exec-tabs__tab", selected && "is-active")}
          >
            {selected ? (
              <motion.span layoutId={`${idPrefix}-tab-pill`} className="ma-exec-tabs__pill" transition={{ type: "spring", bounce: 0.18, duration: 0.45 }} />
            ) : null}
            <Icon name={tab.icon} className="ma-exec-tabs__icon" />
            <span>{tab.label}</span>
            {tab.badge ? <span className="ma-exec-tabs__badge">{tab.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
