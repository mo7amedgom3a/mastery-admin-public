import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { flowQueries } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { PageHead } from "@/components/ui/kit";
import { Pipeline } from "./pipeline";
import { Tags } from "./tags";
import { Workflows } from "./workflows";

const TABS = [
  ["pipeline", { ar: "مسار المبيعات", en: "Pipeline" }],
  ["tags", { ar: "الوسوم", en: "Tags" }],
  ["workflows", { ar: "الأتمتة", en: "Automations" }],
] as const;
type Tab = (typeof TABS)[number][0];

/** «الأتمتة»: the customers the sales team follows, the tags they carry, and what runs on those tags by itself. */
export default function SalesAutomationPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const [automating, setAutomating] = useState<string | null>(null);
  const tab = TABS.find(([key]) => key === params.get("tab"))?.[0] ?? "pipeline";
  const active = useQuery(flowQueries.workflows()).data?.items.filter((item) => item.status === "active").length;
  const go = (next: Tab, tag?: string | null) => setParams(tag ? { tab: next, tag } : { tab: next }, { preventScrollReset: true });
  return (
    <>
      <PageHead
        title={t("الأتمتة", "Automation")}
        sub={t("وسوم تتبع حالة طلبات العميل وحدها، ومسار ينقل فيه الفريق العملاء، وخطوات تعمل على كل وسم أو مرحلة.", "Tags that follow each customer's orders by themselves, a pipeline the team moves customers through, and steps that run on any tag or stage.")}
      />
      <div className="ma-pagetabs ma-pagetabs--wrap" role="tablist" aria-label={t("أقسام الصفحة", "Page sections")}>
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" id={`flow-tab-${key}`} aria-selected={tab === key} aria-controls="flow-panel" onClick={() => go(key)}>
            {t(label.ar, label.en)}{key === "workflows" && active ? ` (${formatNumber(active)})` : ""}
          </button>
        ))}
      </div>
      <div id="flow-panel" role="tabpanel" aria-labelledby={`flow-tab-${tab}`}>
        {tab === "pipeline" ? <Pipeline /> : null}
        {tab === "tags" ? <Tags tagId={params.get("tag")} onTag={(id) => go("tags", id)} onAutomate={(id) => { setAutomating(id); go("workflows"); }} /> : null}
        {tab === "workflows" ? <Workflows start={automating} onStarted={() => setAutomating(null)} /> : null}
      </div>
    </>
  );
}
