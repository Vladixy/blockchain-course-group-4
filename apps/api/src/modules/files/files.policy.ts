import type { AppContext } from "../../context.ts";
import type {
  DeliveryLink,
  EvidenceLink,
  FileRow,
  ListingMediaLink,
  ProductLink,
} from "./files.repository.ts";

export type FileAccessKind = "meta" | "preview" | "download";

export interface FileGrant {
  // products never leak the source name
  downloadName: string;
}

const CLEAN_EXTENSIONS: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "application/pdf": ".pdf",
  "application/zip": ".zip",
};

function productFileName(title: string, mime: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug === "" ? "product" : slug}${CLEAN_EXTENSIONS[mime] ?? ".bin"}`;
}

// arbitrator only while disputed on-chain
async function viaDelivery(
  ctx: AppContext,
  file: FileRow,
  link: DeliveryLink,
  viewer: string
): Promise<FileGrant | null> {
  const grant: FileGrant = { downloadName: file.original_name };
  if (viewer === link.seller_wallet && link.uploader_wallet === viewer) return grant;
  if (!link.submitted) return null;
  if (viewer === link.buyer_wallet) {
    if (file.purpose === "PREVIEW") return link.chain_state === null ? null : grant;
    return (await ctx.chain.hasOrderLicence(link.order_key, viewer)) ? grant : null;
  }
  if (viewer === link.arbitrator_wallet) {
    const order = await ctx.chain.order(link.order_key);
    return order.state === "DISPUTED" && order.arbitrator === viewer ? grant : null;
  }
  return null;
}

// final file only for the current version
async function viaProduct(
  ctx: AppContext,
  file: FileRow,
  link: ProductLink,
  viewer: string | null
): Promise<FileGrant | null> {
  const grant: FileGrant = { downloadName: productFileName(link.title, file.mime) };
  if (viewer === link.creator_wallet) return grant;
  if (link.status !== "PUBLISHED" || !link.is_current) return null;
  if (file.purpose === "PREVIEW" && !link.hidden) return grant;
  if (viewer === null) return null;
  return (await ctx.chain.hasProductLicence(link.product_key, viewer)) ? grant : null;
}

// readable after the dispute too
function viaEvidence(file: FileRow, link: EvidenceLink, viewer: string): FileGrant | null {
  const isParty = viewer === link.buyer_wallet || viewer === link.seller_wallet;
  const isArbitrator = link.dispute_opened && viewer === link.arbitrator_wallet;
  return isParty || isArbitrator ? { downloadName: file.original_name } : null;
}

// public while the listing is shown in the market; always for its creator
function viaListing(file: FileRow, link: ListingMediaLink, viewer: string | null): FileGrant | null {
  const grant: FileGrant = { downloadName: file.original_name };
  if (viewer !== null && viewer === link.creator_wallet) return grant;
  return link.status === "ACTIVE" && !link.hidden ? grant : null;
}

export interface FileLinks {
  deliveries: DeliveryLink[];
  products: ProductLink[];
  evidence: EvidenceLink[];
  listings: ListingMediaLink[];
}

// never from file ownership or moderator role
export async function grantFor(
  ctx: AppContext,
  file: FileRow,
  links: FileLinks,
  viewer: string | null
): Promise<FileGrant | null> {
  for (const link of links.products) {
    const grant = await viaProduct(ctx, file, link, viewer);
    if (grant !== null) return grant;
  }
  if (file.purpose === "MEDIA") {
    for (const link of links.listings) {
      const grant = viaListing(file, link, viewer);
      if (grant !== null) return grant;
    }
    return null;
  }
  if (viewer === null) return null;
  for (const link of links.deliveries) {
    const grant = await viaDelivery(ctx, file, link, viewer);
    if (grant !== null) return grant;
  }
  for (const link of links.evidence) {
    const grant = viaEvidence(file, link, viewer);
    if (grant !== null) return grant;
  }
  return null;
}
