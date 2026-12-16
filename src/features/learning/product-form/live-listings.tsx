import { Card } from "@/components/ui/kit";
import { useT } from "@/lib/i18n";

import { ToggleField } from "./fields";

export type LiveListings = { show_in_live: boolean; show_in_diplomas: boolean };

/** Where one live diploma is listed. It stays a single product, so an edit, a price or a batch shows in both lists. */
export function LiveListingsCard({ value, onChange }: { value: LiveListings; onChange: (next: LiveListings) => void }) {
  const t = useT();
  return (
    <Card title={t("أماكن الظهور", "Where it is listed")} className="ma-section-gap">
      <p className="ma-cell-sub">
        {t(
          "منتج واحد يظهر في القائمتين: أي تعديل في المحتوى أو السعر أو الدفعات يظهر فيهما معًا.",
          "One product in both lists: any change to its content, price or cohorts shows in both.",
        )}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
        <ToggleField
          id="ld-in-live"
          label={t("يظهر في الدبلومات المباشرة", "List with the live diplomas")}
          checked={value.show_in_live}
          onChange={(checked) => onChange({ ...value, show_in_live: checked })}
        />
        <ToggleField
          id="ld-in-diplomas"
          label={t("يظهر في الدبلومات", "List with the diplomas")}
          checked={value.show_in_diplomas}
          onChange={(checked) => onChange({ ...value, show_in_diplomas: checked })}
        />
      </div>
      {!value.show_in_live && !value.show_in_diplomas ? (
        <span className="ma-help" style={{ color: "var(--danger)" }} role="alert">
          {t(
            "اختر قائمة واحدة على الأقل. لإخفاء الدبلوم غيّر حالته إلى «غير منشور».",
            "Choose at least one list. To hide the diploma, set its status to Unpublished.",
          )}
        </span>
      ) : null}
    </Card>
  );
}
