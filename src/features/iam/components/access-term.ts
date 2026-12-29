import { apiDate } from "@/lib/dates";
import { useT } from "@/lib/i18n";

/** How long an attached policy lasts: "never" (permanent) or a number of days. */
export type AccessTerm = "never" | "1" | "7" | "30" | "90";

export function termToExpiry(term: AccessTerm): string | null {
  if (term === "never") return null;
  return new Date(Date.now() + Number(term) * 24 * 60 * 60 * 1000).toISOString();
}

/** "· ends 21 Dec…" / "· expired" / "" (permanent) for a binding row. */
export function useExpiryNote() {
  const t = useT();
  return (binding: { expires_at?: string | null; expired?: boolean }): string => {
    if (!binding.expires_at) return "";
    if (binding.expired) return ` · ${t("منتهٍ", "expired")}`;
    const iso = /[zZ]|[+-]\d\d:\d\d$/.test(binding.expires_at) ? binding.expires_at : `${binding.expires_at}Z`;
    return ` · ${t("ينتهي", "ends")} ${apiDate(iso).toLocaleString()}`;
  };
}
