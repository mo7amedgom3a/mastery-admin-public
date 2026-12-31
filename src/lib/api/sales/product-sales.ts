import { queryOptions } from "@tanstack/react-query";

import { apiGet } from "@/lib/api/client";
import { ordersKeys } from "@/lib/api/sales/orders";
import type { QueryParams, SuccessResponse } from "@/lib/api/operation-types";

type ListOp = "product_sales_list_api_v1_admin_sales_products_get";
type DetailOp = "product_sales_detail_api_v1_admin_sales_products__product_id__get";

/** Any product as the sales team sees it; every total is in US dollars. */
export type ProductSalesList = SuccessResponse<ListOp>;
export type ProductSalesSummary = ProductSalesList["products"][number];
export type ProductSales = SuccessResponse<DetailOp>;
export type ProductSalesOrder = ProductSales["orders"][number];
export type ProductInterest = ProductSales["interest"][number];

// Under the orders, like the live diplomas: a change to an order refreshes these numbers too.
const all = [...ordersKeys.all, "products"] as const;

const getList = (period: QueryParams<ListOp>): Promise<ProductSalesList> => apiGet("admin/sales/products", { query: period });
const getOne = (product_id: string, query: QueryParams<DetailOp>): Promise<ProductSales> => apiGet("admin/sales/products/{product_id}", { path: { product_id }, query });

export const productSalesQueries = {
  list: (period: QueryParams<ListOp> = {}) => queryOptions({ queryKey: [...all, "list", period], queryFn: () => getList(period) }),
  one: (productId: string, query: QueryParams<DetailOp> = {}) => queryOptions({ queryKey: [...all, "one", productId, query], queryFn: () => getOne(productId, query) }),
};
