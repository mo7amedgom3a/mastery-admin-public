import type { AdminEntitlement, AdminOrder, AdminOrderLine, AdminOrderTransactions, CustomerGrant } from "@/lib/api";

/** Orders that were really bought or given: tries that were never paid are left out. */
export const BOUGHT = new Set(["paid", "fulfilled", "partially_refunded", "refunded"]);
const CONTAINERS = new Set(["package", "bundle"]);

/** One product a customer bought, or was given by an admin. */
export type SummaryRow = {
  key: string;
  title: string;
  productType: string | null;
  productRef: string | null;
  productId: string | null;
  order: AdminOrder;
  /** The live cohort this line is a seat in. */
  cohort: { id: string; number: number } | null;
  /** Set when an admin gave the product without payment. */
  grant: CustomerGrant | null;
  /** What this product cost after the coupon. */
  paidMinor: number;
  /** The whole order's total, when it held more than this product. */
  orderTotalMinor: number | null;
  refundedMinor: number;
  access: AdminEntitlement | null;
  /** Everything removed with this product: its own access and, for a package, the access to what is inside. */
  removable: AdminEntitlement[];
};

export type SalesSummary = {
  rows: SummaryRow[];
  /** Access that no listed order explains: imported from the LMS, or opened by a subscription. */
  otherAccess: AdminEntitlement[];
};

const same = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b) && a!.toLowerCase() === b!.toLowerCase();
const isLive = (access: AdminEntitlement) => access.status === "active" || access.status === "suspended";

const netOf = (line: AdminOrderLine) => line.total_amount_minor - (line.discount_minor ?? 0);

export function buildSalesSummary(orders: AdminOrderTransactions[], entitlements: AdminEntitlement[], grants: CustomerGrant[]): SalesSummary {
  const explained = new Set<string>();
  const rows = orders.filter(({ order }) => BOUGHT.has(order.status)).flatMap(({ order, lines = [], payment }): SummaryRow[] => {
    const ofOrder = entitlements.filter((item) => item.source_type === "order" && same(item.source_id, order.order_id));
    const base = { order, refundedMinor: payment?.refunded_minor ?? 0 };
    if (!lines.length) {
      return [{ ...base, key: order.ref, title: (order.product_titles ?? []).join(" · ") || "—", productType: null, productRef: null, productId: null, cohort: null, grant: null, paidMinor: order.amount_minor, orderTotalMinor: null, access: null, removable: [] }];
    }
    const isLine = (item: AdminEntitlement) => lines.some((line) => same(line.product_id, item.product_id));
    // With one package in the order, the rest of the order's access is what the package holds. With two it can't be told apart.
    const containers = lines.filter((line) => CONTAINERS.has(line.product_type ?? ""));
    const members = containers.length === 1 ? ofOrder.filter((item) => !isLine(item)) : [];
    return lines.map((line, index) => {
      const own = ofOrder.filter((item) => same(item.product_id, line.product_id));
      const covered = line === containers[0] ? [...own, ...members] : own;
      covered.forEach((item) => explained.add(item.entitlement_id));
      return {
        ...base,
        key: `${order.ref}:${index}`,
        title: line.title || line.slug || "—",
        productType: line.product_type ?? null,
        productRef: line.product_ref ?? null,
        productId: line.product_id ?? null,
        cohort: line.cohort_id && line.cohort_number != null ? { id: line.cohort_id, number: line.cohort_number } : null,
        grant: grants.find((item) => same(item.order_id, order.order_id) && same(item.product_id, line.product_id)) ?? null,
        paidMinor: lines.length === 1 ? order.amount_minor : netOf(line),
        orderTotalMinor: lines.length === 1 ? null : order.amount_minor,
        access: own.find(isLive) ?? own[0] ?? null,
        removable: covered.filter(isLive),
      };
    });
  });
  return { rows, otherAccess: entitlements.filter((item) => !explained.has(item.entitlement_id)) };
}
