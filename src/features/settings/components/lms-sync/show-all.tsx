import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/kit";

/** Rows a list shows before "Show all". */
export const SHORT_LIST = 8;

export function ShowAll({ total, open, onToggle }: { total: number; open: boolean; onToggle: () => void }) {
  const t = useT();
  if (total <= SHORT_LIST) return null;
  return <Button sm kind="ghost" label={open ? t("عرض أقل", "Show less") : t(`عرض الكل (${total})`, `Show all (${total})`)} onClick={onToggle} />;
}
