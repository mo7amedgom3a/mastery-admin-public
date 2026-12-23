import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPut } from "@/lib/api/client";
import type { RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/** The ad platforms' pixels the storefront loads (`/admin/ad-pixels`, marketing scopes). */

type ListOp = "list_ad_pixels_api_v1_admin_ad_pixels_get";
type SaveOp = "save_ad_pixel_api_v1_admin_ad_pixels__platform__put";

export type AdPixelList = SuccessResponse<ListOp>;
export type AdPixel = AdPixelList["items"][number];
export type AdPixelInput = RequestBody<SaveOp>;

export const adPixelsPaths = {
  list: "admin/ad-pixels",
  pixel: "admin/ad-pixels/{platform}",
} as const;

export const adPixelsQuery = () =>
  queryOptions({ queryKey: ["marketing", "ad-pixels"] as const, queryFn: (): Promise<AdPixelList> => apiGet(adPixelsPaths.list) });

/** Audited; the storefront is refreshed before this returns. */
export function saveAdPixel(platform: AdPixel["platform"], body: AdPixelInput): Promise<AdPixel> {
  return apiPut(adPixelsPaths.pixel, { path: { platform }, body });
}
