import { useCopilot } from "@/features/agents/store";
import { sourceChipKind, type ContentSourceDetail, type SourceSegment } from "@/lib/api/content-sources";

/**
 * "Write with AI" from a Studio: open the copilot on the given agent, with the source attached and the
 * request already sent. The agent reads the source (`sources.read`) and saves the draft with its own write
 * tool; the Studio reloads when the copilot reports a change (COPILOT_CHANGED_EVENT).
 */
export function openAgentWithSource({
  specialist,
  source,
  text,
}: {
  specialist: string;
  source: ContentSourceDetail;
  segment: SourceSegment | null;
  text: string;
}): void {
  useCopilot.getState().openCompose({
    hint: specialist,
    text,
    send: true,
    attachments: [
      { id: source.source_id, sourceId: source.source_id, title: source.title, kind: sourceChipKind(source), status: "ready" },
    ],
  });
}
