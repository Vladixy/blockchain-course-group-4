import type { ListingDto } from "@group4/shared";
import type { ListingRow } from "./listings.repository.ts";

export function toListingDto(
  row: ListingRow,
  creatorName: string,
  media: Pick<ListingDto, "media" | "cover"> = { media: [], cover: null }
): ListingDto {
  return {
    id: row.id,
    creatorWallet: row.creator_wallet,
    creatorName,
    title: row.title,
    description: row.description,
    offersExclusive: row.offers_exclusive,
    offersResale: row.offers_resale,
    exclusivePriceWei: row.exclusive_price_wei,
    resalePriceWei: row.resale_price_wei,
    status: row.status,
    hidden: row.hidden,
    version: row.version,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    media: media.media,
    cover: media.cover,
  };
}
