import { useT } from "@/lib/i18n";
import { SelectField } from "@/components/ui/select";

import type { AccessTerm } from "./access-term";

export function AccessTermField({ value, onChange }: { value: AccessTerm; onChange: (value: AccessTerm) => void }) {
  const t = useT();
  return (
    <SelectField
      label={t("مدة الوصول", "Access term")}
      value={value}
      onChange={(next) => onChange(next as AccessTerm)}
      options={[
        { value: "never", label: t("بلا انتهاء", "Never expires") },
        { value: "1", label: t("يوم واحد", "1 day") },
        { value: "7", label: t("7 أيام", "7 days") },
        { value: "30", label: t("30 يومًا", "30 days") },
        { value: "90", label: t("90 يومًا", "90 days") },
      ]}
      showLabel
    />
  );
}
