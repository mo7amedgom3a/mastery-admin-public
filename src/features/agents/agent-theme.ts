import type { CSSProperties } from "react";

/**
 * Each agent has its own colour: the robot's eyes, its ring and the marks in its chat wear it, so an
 * admin can tell at a glance who is answering. Colour is never the only cue: the agent's name is
 * always written next to it. Text stays in the kit's text tokens.
 */
export const AGENT_COLORS: Record<string, string> = {
  // The concierge keeps the storefront advisor's coral: it is the "default" Mastery agent.
  concierge: "#ff6555",
  insights: "#49d4ff",
  catalog: "#8a64ff",
  content: "#e89cff",
  labs: "#13e5cc",
  support: "#fd4b7d",
  customer_success: "#1fed8b",
  sales: "#ff9f1c",
  offers: "#ffcd4c",
  subscriptions: "#3d7bff",
  consultations: "#a3e635",
  marketing: "#ff3fbf",
  security: "#7c8cff",
  emails: "#ffa8d9",
  platform: "#9fb3c8",
  // The AI organization (Executive room): the CEO and the managers of the five departments.
  ceo: "#f5b700",
  revenue: "#ff9f1c",
  product: "#8a64ff",
  customer: "#1fed8b",
  growth: "#ff3fbf",
  trust: "#7c8cff",
};

const FALLBACK = ["#ff6555", "#49d4ff", "#8a64ff", "#13e5cc", "#fd4b7d", "#1fed8b", "#ffcd4c", "#3d7bff"];

export function agentColor(key: string | null | undefined): string {
  if (!key) return AGENT_COLORS.concierge;
  const known = AGENT_COLORS[key];
  if (known) return known;
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return FALLBACK[hash % FALLBACK.length];
}

/** `style` that sets `--agent` for everything inside (bot, rings, dots, thinking orb). */
export function agentStyle(key: string | null | undefined): CSSProperties {
  return { "--agent": agentColor(key) } as CSSProperties;
}

function segments(path: string): string[] {
  return path.split("?", 1)[0].split("/").filter(Boolean);
}

/**
 * The specialist that answers for a dashboard page: the longest matching route prefix, then the one
 * with fewer `*` wildcards. Mirrors the backend's `routing._by_route`, so the page's agent button and
 * an automatic turn pick the same specialist.
 */
export function specialistForRoute(specialists: { key: string; routes?: string[] }[], pathname: string): string | null {
  const path = segments(pathname);
  let best: { size: number; wild: number; key: string } | null = null;
  for (const specialist of specialists) {
    for (const prefix of specialist.routes ?? []) {
      const parts = segments(prefix);
      if (parts.length > path.length || parts.some((want, index) => want !== "*" && want !== path[index])) continue;
      const size = parts.length;
      const wild = parts.filter((part) => part === "*").length;
      if (!best || size > best.size || (size === best.size && wild < best.wild)) best = { size, wild, key: specialist.key };
    }
  }
  return best?.key ?? null;
}
