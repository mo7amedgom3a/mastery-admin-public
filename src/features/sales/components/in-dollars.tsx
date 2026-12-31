import { useT } from "@/lib/i18n";
import { chargedIn, formatUsd, type Priced } from "@/lib/usd";

/** An amount in dollars and, under it, what the customer was charged when that was another currency. For detail pages. */
export function InDollars({ minor, row }: { minor: number; row: Priced }) {
  const t = useT();
  const charged = chargedIn(minor, row);
  return (
    <>
      {formatUsd(minor, row)}
      {charged ? <span className="ma-cell-sub block">{t("دُفع", "Charged")} <bdi>{charged}</bdi></span> : null}
    </>
  );
}
