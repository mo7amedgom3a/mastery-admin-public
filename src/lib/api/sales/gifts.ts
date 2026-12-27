import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPatch, apiPost, apiPut } from "@/lib/api/client";
import type { QueryParams, RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/** What customers bought for other people (`/api/v1/admin/gifts`). */

type ListGiftsOp = "list_gifts_api_v1_admin_gifts_get";
type SettingsOp = "gift_settings_api_v1_admin_gifts_settings_get";
type SaveTiersOp = "save_gift_tiers_api_v1_admin_gifts_settings_put";
type RecipientOp = "change_gift_recipient_api_v1_admin_gifts__gift_id__recipient_patch";

export type GiftsParams = QueryParams<ListGiftsOp>;
export type GiftPage = SuccessResponse<ListGiftsOp>;
export type Gift = GiftPage["items"][number];
export type GiftSettings = SuccessResponse<SettingsOp>;
export type GiftTier = GiftSettings["tiers"][number];

export const giftsKeys = {
  all: ["sales", "gifts"] as const,
  order: (orderId: string) => ["sales", "gifts", "order", orderId] as const,
  settings: ["sales", "gift-settings"] as const,
};

export function listGifts(params: GiftsParams = {}): Promise<GiftPage> {
  return apiGet("admin/gifts", { query: params });
}

/** Sends the gift's e-mail again, to the same address. Audited. */
export function resendGift(gift_id: string): Promise<Gift> {
  return apiPost("admin/gifts/{gift_id}/resend", { path: { gift_id } });
}

/** Corrects the address and e-mails the new one; the link sent to the old one stops working. Audited. */
export function changeGiftRecipient(gift_id: string, body: RequestBody<RecipientOp>): Promise<Gift> {
  return apiPatch("admin/gifts/{gift_id}/recipient", { path: { gift_id }, body });
}

export function saveGiftTiers(tiers: GiftTier[]): Promise<SuccessResponse<SaveTiersOp>> {
  return apiPut("admin/gifts/settings", { body: { tiers } });
}

export const giftsQueries = {
  /** The gift behind an order: the paid one, or the one the recipient got when opening it. */
  ofOrder: (orderId: string) => queryOptions({ queryKey: giftsKeys.order(orderId), queryFn: () => listGifts({ order_id: orderId }) }),
  settings: () => queryOptions({ queryKey: giftsKeys.settings, queryFn: (): Promise<GiftSettings> => apiGet("admin/gifts/settings") }),
};
