import { useNavigate } from "react-router-dom";

import AICitations from "@/components/kokonutui/ai-citations";
import { useLang, useT } from "@/lib/i18n";

import { changeCitations, replyResources } from "../resources";
import type { AgentStep } from "../store";

/**
 * Under an agent's reply: what it created or changed, each linked to its admin page (Kokonut UI
 * ai-citations). Built from the steps' audit entries, so a link always points at something the agent
 * really touched; nothing shows when the reply changed nothing.
 */
export function ReplyChanges({ steps }: { steps: AgentStep[] }) {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const resources = replyResources(steps);
  if (!resources.length) return null;
  const { parts, sources } = changeCitations(resources, lang);
  return (
    <section
      aria-label={t("ما غيّره المساعد", "What the copilot changed")}
      className="rounded-[var(--radius-card)] p-3 ring-1 ring-line"
    >
      <p className="m-0 mb-1.5 text-[12px] font-bold text-fg-muted">
        {t("ما غيّره في هذا الرد", "Changed in this reply")}
      </p>
      <AICitations
        className="max-w-none"
        parts={parts}
        sources={sources}
        defaultListOpen
        labels={{
          sources: (count) =>
            t(count === 1 ? "رابط واحد" : count === 2 ? "رابطان" : `${count} روابط`, count === 1 ? "1 link" : `${count} links`),
          chip: t("يفتح", "Opens"),
        }}
        onOpen={(source) => navigate(source.url)}
      />
    </section>
  );
}
