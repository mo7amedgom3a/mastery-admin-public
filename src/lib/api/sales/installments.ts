import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost, apiPut, apiRaw } from "@/lib/api/client";
import type { QueryParams, RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/** Prices split into monthly card payments through Stripe (`/api/v1/admin/installments`). */

type ListOp = "list_contracts_api_v1_admin_installments_get";
type TotalsOp = "contract_totals_api_v1_admin_installments_totals_get";
type DetailOp = "contract_detail_api_v1_admin_installments__contract_id__get";
type CancelOp = "cancel_contract_api_v1_admin_installments__contract_id__cancel_post";
type SettleOp = "settle_contract_api_v1_admin_installments__contract_id__settle_post";
type SettingsOp = "installment_settings_api_v1_admin_installments_settings_get";
type PlansOp = "product_plans_api_v1_admin_installments_products__product_id__plans_get";
type ProductsOp = "installment_products_api_v1_admin_installments_products_get";
type ModeOp = "switch_products_api_v1_admin_installments_products_mode_put";
type DefaultPlansOp = "default_plans_api_v1_admin_installments_default_plans_get";
type ChargeOp = "charge_contract_api_v1_admin_installments__contract_id__charge_post";
type WorkflowOp = "contract_workflow_api_v1_admin_installments__contract_id__workflow_get";
type SavePlanOp = "change_product_plan_api_v1_admin_installments_plans__template_id__put";

export type InstallmentsParams = QueryParams<ListOp>;
export type InstallmentFilters = QueryParams<TotalsOp>;
export type InstallmentContractPage = SuccessResponse<ListOp>;
export type InstallmentContract = InstallmentContractPage["items"][number];
export type InstallmentContractStatus = InstallmentContract["status"];
export type InstallmentContractDetail = SuccessResponse<DetailOp>;
export type InstallmentPayment = InstallmentContractDetail["installments"][number];
export type InstallmentTotals = SuccessResponse<TotalsOp>;
export type InstallmentPolicy = SuccessResponse<SettingsOp>;
export type InstallmentPlans = SuccessResponse<PlansOp>;
export type InstallmentPlan = InstallmentPlans["items"][number];
export type InstallmentPlanInput = RequestBody<SavePlanOp>;
export type InstallmentMode = InstallmentPlans["mode"];
export type InstallmentProductsParams = QueryParams<ProductsOp>;
export type InstallmentProductPage = SuccessResponse<ProductsOp>;
export type InstallmentProduct = InstallmentProductPage["items"][number];
export type InstallmentWorkflow = SuccessResponse<WorkflowOp>;
export type InstallmentStopResult = SuccessResponse<CancelOp>;

const base = "admin/installments";

export const installmentsKeys = {
  all: ["sales", "installments"] as const,
  lists: ["sales", "installments", "list"] as const,
  totals: (filters: InstallmentFilters) => ["sales", "installments", "totals", filters] as const,
  detail: (contractId: string) => ["sales", "installments", "detail", contractId] as const,
  workflow: (contractId: string) => ["sales", "installments", "workflow", contractId] as const,
  settings: ["sales", "installments", "settings"] as const,
  allPlans: ["sales", "installments", "plans"] as const,
  plans: (productId: string) => ["sales", "installments", "plans", productId] as const,
  defaultPlans: ["sales", "installments", "plans", "default"] as const,
  products: ["sales", "installments", "products"] as const,
};

export function listInstallmentContracts(params: InstallmentsParams = {}): Promise<InstallmentContractPage> {
  return apiGet(base, { query: params });
}

/** The API's own CSV of the same filters (up to 10,000 contracts). Audited. */
export async function downloadInstallmentsCsv(filters: InstallmentFilters): Promise<void> {
  const response = await apiRaw("GET", `${base}/export.csv`, { query: filters });
  const blob = await response.blob();
  const { saveAs } = await import("file-saver");
  saveAs(blob, "installments.csv");
}

/** Stops future payments. Neither refunds nor closes access. Audited. */
export function cancelInstallmentContract(contract_id: string, body: RequestBody<CancelOp>): Promise<InstallmentStopResult> {
  return apiPost(`${base}/{contract_id}/cancel`, { path: { contract_id }, body });
}

/** Records that the rest was received outside Stripe, and stops future payments. Audited. */
export function settleInstallmentContract(contract_id: string, body: RequestBody<SettleOp>): Promise<SuccessResponse<SettleOp>> {
  return apiPost(`${base}/{contract_id}/settle`, { path: { contract_id }, body });
}

/** Compares the contract with Stripe now, instead of waiting for the daily check. */
export function checkInstallmentContract(contract_id: string): Promise<InstallmentContractDetail> {
  return apiPost(`${base}/{contract_id}/check`, { path: { contract_id } });
}

/** Charges the oldest late payment now, from the saved card. Audited. */
export function chargeInstallmentContract(contract_id: string): Promise<SuccessResponse<ChargeOp>> {
  return apiPost(`${base}/{contract_id}/charge`, { path: { contract_id } });
}

/** Makes the contract's workflow look now, and starts it if it stopped. Charges only what is already due. */
export function runInstallmentWorkflow(contract_id: string): Promise<InstallmentWorkflow> {
  return apiPost(`${base}/{contract_id}/workflow/run`, { path: { contract_id } });
}

export function saveInstallmentPolicy(body: InstallmentPolicy): Promise<InstallmentPolicy> {
  return apiPut(`${base}/settings`, { body });
}

/** Published products and whether customers can pay each in installments. */
export function listInstallmentProducts(params: InstallmentProductsParams = {}): Promise<InstallmentProductPage> {
  return apiGet(`${base}/products`, { query: params });
}

/** Installments always on, always off, or by the price range (`default`), for these products. New purchases only. Audited. */
export function switchInstallmentProducts(body: RequestBody<ModeOp>): Promise<SuccessResponse<ModeOp>> {
  return apiPut(`${base}/products/mode`, { body });
}

/** `product_id` null: a default plan, for every product without a plan of its own. */
export function saveInstallmentPlan(product_id: string | null, template_id: string | null, body: InstallmentPlanInput): Promise<unknown> {
  return template_id
    ? apiPut(`${base}/plans/{template_id}`, { path: { template_id }, body })
    : product_id
      ? apiPost(`${base}/products/{product_id}/plans`, { path: { product_id }, body })
      : apiPost(`${base}/default-plans`, { body });
}

export const installmentsQueries = {
  totals: (filters: InstallmentFilters) =>
    queryOptions({ queryKey: installmentsKeys.totals(filters), queryFn: (): Promise<InstallmentTotals> => apiGet(`${base}/totals`, { query: filters }) }),
  detail: (contract_id: string) =>
    queryOptions({ queryKey: installmentsKeys.detail(contract_id), queryFn: (): Promise<InstallmentContractDetail> => apiGet(`${base}/{contract_id}`, { path: { contract_id } }) }),
  workflow: (contract_id: string) =>
    queryOptions({ queryKey: installmentsKeys.workflow(contract_id), queryFn: (): Promise<InstallmentWorkflow> => apiGet(`${base}/{contract_id}/workflow`, { path: { contract_id } }) }),
  settings: () => queryOptions({ queryKey: installmentsKeys.settings, queryFn: (): Promise<InstallmentPolicy> => apiGet(`${base}/settings`) }),
  defaultPlans: () => queryOptions({ queryKey: installmentsKeys.defaultPlans, queryFn: (): Promise<SuccessResponse<DefaultPlansOp>> => apiGet(`${base}/default-plans`) }),
  plans: (product_id: string) =>
    queryOptions({ queryKey: installmentsKeys.plans(product_id), queryFn: (): Promise<InstallmentPlans> => apiGet(`${base}/products/{product_id}/plans`, { path: { product_id } }) }),
};
