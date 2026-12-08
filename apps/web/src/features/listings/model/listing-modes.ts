import { LICENCE_MODE_LABELS } from "@group4/shared";
import type { LicenceMode, ListingDto, PatchListingRequest } from "@group4/shared";

export interface OfferedMode {
  mode: LicenceMode;
  label: string;
  priceWei: string;
}

type ModeFields = Pick<
  ListingDto,
  "offersExclusive" | "offersResale" | "exclusivePriceWei" | "resalePriceWei"
>;

export function offeredModes(listing: ModeFields): OfferedMode[] {
  const modes: OfferedMode[] = [];
  if (listing.offersExclusive && listing.exclusivePriceWei !== null) {
    modes.push({
      mode: "EXCLUSIVE",
      label: LICENCE_MODE_LABELS.EXCLUSIVE,
      priceWei: listing.exclusivePriceWei,
    });
  }
  if (listing.offersResale && listing.resalePriceWei !== null) {
    modes.push({
      mode: "RESALE_PERMITTED",
      label: LICENCE_MODE_LABELS.RESALE_PERMITTED,
      priceWei: listing.resalePriceWei,
    });
  }
  return modes;
}

// from the plan's licence policy
export const LICENCE_EXPLANATIONS: Record<LicenceMode, { buyer: string; creator: string }> = {
  EXCLUSIVE: {
    buyer: "You receive an exclusive use licence for the delivered work.",
    creator:
      "The creator keeps the copyright but may not sell the delivered work to anyone else on this platform.",
  },
  RESALE_PERMITTED: {
    buyer:
      "You receive a non-exclusive use licence for the delivered work, usually at a lower price.",
    creator:
      "The creator keeps the copyright and may sell the accepted work to other buyers as a product.",
  },
};

// PATCH needs the full body
export function withStatus(
  listing: ListingDto,
  status: PatchListingRequest["status"],
): PatchListingRequest {
  return {
    title: listing.title,
    description: listing.description,
    offersExclusive: listing.offersExclusive,
    offersResale: listing.offersResale,
    exclusivePriceWei: listing.exclusivePriceWei,
    resalePriceWei: listing.resalePriceWei,
    status,
  };
}
