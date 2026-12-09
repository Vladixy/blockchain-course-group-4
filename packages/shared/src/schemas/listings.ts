import { z } from "zod";
import { LICENCE_MODES, TEXT_LIMITS } from "../constants-and-enums.ts";
import { LISTING_STATUSES } from "../enums/index.ts";
import type { ListingStatus, MediaKind } from "../enums/index.ts";
import { addressSchema, boundedText, paginationQuerySchema, positiveWeiSchema } from "./primitives.ts";

const listingFields = {
  title: boundedText(3, TEXT_LIMITS.listingTitle),
  description: boundedText(1, TEXT_LIMITS.listingDescription),
  offersExclusive: z.boolean(),
  offersResale: z.boolean(),
  exclusivePriceWei: positiveWeiSchema.nullable(),
  resalePriceWei: positiveWeiSchema.nullable(),
};

interface ModeFields {
  offersExclusive?: boolean | undefined;
  offersResale?: boolean | undefined;
  exclusivePriceWei?: string | null | undefined;
  resalePriceWei?: string | null | undefined;
}

export function listingModesAreConsistent(value: ModeFields): boolean {
  if (!value.offersExclusive && !value.offersResale) return false;
  if (value.offersExclusive && !value.exclusivePriceWei) return false;
  if (value.offersResale && !value.resalePriceWei) return false;
  return true;
}
const MODES_MESSAGE = "Offer at least one licence mode and give each offered mode a price";

export const createListingSchema = z
  .object({ ...listingFields, status: z.enum(["DRAFT", "ACTIVE"]) })
  .refine(listingModesAreConsistent, MODES_MESSAGE);
export type CreateListingRequest = z.infer<typeof createListingSchema>;

export const patchListingSchema = z
  .object({ ...listingFields, status: z.enum(LISTING_STATUSES) })
  .refine(listingModesAreConsistent, MODES_MESSAGE);
export type PatchListingRequest = z.infer<typeof patchListingSchema>;

export const listingSearchSchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  creator: addressSchema.optional(),
  mode: z.enum(LICENCE_MODES).optional(),
});
export type ListingSearch = z.infer<typeof listingSearchSchema>;

export const patchListingMediaSchema = z.object({ cover: z.literal(true) });
export type PatchListingMediaRequest = z.infer<typeof patchListingMediaSchema>;

export interface ListingMediaDto {
  id: string;
  kind: MediaKind;
  // image/jpeg, or video/mp4 for videos
  displayFileId: string;
  // always image/jpeg: the image itself or a video frame, for cards
  thumbFileId: string;
  originalName: string;
  isCover: boolean;
  width: number;
  height: number;
}

export interface ListingDto {
  id: string;
  creatorWallet: string;
  creatorName: string;
  title: string;
  description: string;
  offersExclusive: boolean;
  offersResale: boolean;
  exclusivePriceWei: string | null;
  resalePriceWei: string | null;
  status: ListingStatus;
  hidden: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  // in upload order
  media: ListingMediaDto[];
  cover: ListingMediaDto | null;
}
