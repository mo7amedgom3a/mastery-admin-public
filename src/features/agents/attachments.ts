import type { SourceItem } from "@/components/ai/sources";
import type { AgentStep, CopilotAttachment } from "./store";

/** `[📎 source:<id> «title»]` for each ready attachment (kept with the message in the chat). */
export function markersFor(items: CopilotAttachment[]): string {
  return items
    .filter((item) => item.sourceId)
    .map((item) => `[📎 source:${item.sourceId} «${item.title.replace(/[\]»]/g, ")").slice(0, 120)}»]`)
    .join("\n");
}

/** The pages a reply's web steps used, once each. */
export function replySources(steps: AgentStep[]): SourceItem[] {
  const seen = new Map<string, SourceItem>();
  for (const step of steps) for (const source of step.sources ?? []) if (!seen.has(source.url)) seen.set(source.url, source);
  return [...seen.values()];
}
