import { NON_EXCLUSIVE_TEMPLATE } from "@group4/shared";
import type { CheckResultDto, FileRefDto, ProductDto } from "@group4/shared";
import type { ProductRow } from "./products.repository.ts";

export interface ProductViewInput {
  row: ProductRow;
  creatorName: string;
  viewer: string | null;
  owned: boolean;
  finalFile: FileRefDto | null;
  fileAvailable: boolean;
  checks: CheckResultDto[];
  indexedBlock: number;
}

// private parts for creator or licence holder
export function toProductDto(input: ProductViewInput): ProductDto {
  const { row } = input;
  const isCreator = input.viewer !== null && input.viewer === row.creator_wallet;
  return {
    id: row.id,
    productKey: row.status === "PUBLISHED" || isCreator ? row.product_key : null,
    creatorWallet: row.creator_wallet,
    creatorName: input.creatorName,
    sourceType: row.source_type,
    title: row.title,
    description: row.description,
    status: row.status,
    priceWei: row.price_wei,
    active: row.active,
    hidden: row.hidden,
    version: row.version,
    previewFileId: row.preview_file_id,
    contentHash: row.content_hash,
    licenceTemplateHash: NON_EXCLUSIVE_TEMPLATE.hash,
    checks: input.checks,
    fileAvailable: input.fileAvailable,
    metadataAvailable: row.metadata_available,
    isCreator,
    owned: input.owned,
    finalFile: isCreator || input.owned ? input.finalFile : null,
    sourceOrderId: isCreator ? row.source_order_id : null,
    publishedAt: row.published_at,
    indexedBlock: input.indexedBlock,
  };
}
