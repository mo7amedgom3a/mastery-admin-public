import type { AdminOrder } from "@/lib/api";
import { formatMinor } from "@/lib/format";
import { useT } from "@/lib/i18n";

type Discounted = Pick<AdminOrder, "coupon_code" | "coupon_name" | "discount_minor" | "voucher_minor" | "currency_code">;

/** The coupon an order used, its name and what it took off; a voucher is shown apart, since it is a balance spent. */
export function OrderCoupon({ order }: { order: Discounted }) {
  const t = useT();
  const { coupon_code: code, coupon_name: name, discount_minor: discount, voucher_minor: voucher, currency_code: currency } = order;
  if (!code && !name && !discount && !voucher) return <span className="ma-cell-sub">{t("بدون كوبون", "No coupon")}</span>;
  return (
    <span className="block">
      {code || name ? <span className="ma-cell-main block"><bdi>{code ?? name}</bdi></span> : null}
      {code && name && name !== code ? <span className="ma-cell-sub block"><bdi>{name}</bdi></span> : null}
      {discount ? <span className="ma-cell-sub block">{t("خصم", "Off")} <bdi className="ma-num">{formatMinor(discount, currency)}</bdi></span> : null}
      {voucher ? <span className="ma-cell-sub block">{t("قسيمة", "Voucher")} <bdi className="ma-num">{formatMinor(voucher, currency)}</bdi></span> : null}
    </span>
  );
}
