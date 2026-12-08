import type { BalanceDto, PurchaseDto } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { confirmedDeliveryOf } from "../deliveries/deliveries.service.ts";
import { bytesPresent, fileRows, toFileRef } from "../files/files.service.ts";
import { findOrderByKey } from "../orders/orders.service.ts";
import { findProductByKey } from "../products/products.service.ts";
import * as repo from "./purchases.repository.ts";

// chain-confirmed licences only
export async function listPurchases(
  ctx: AppContext,
  auth: AuthContext,
): Promise<{ items: PurchaseDto[]; indexedBlock: number }> {
  const licences = await repo.licencesOf(ctx.db, ctx.manifest.deploymentId, auth.wallet);
  const items: PurchaseDto[] = [];
  for (const licence of licences) {
    let resourceId: string | null = null;
    let title = "Metadata unavailable";
    let priceWei: string | null = null;
    let finalFileId: string | null = null;

    if (licence.kind === "PRODUCT") {
      const product = await findProductByKey(ctx, ctx.db, licence.resource_key);
      priceWei = await repo.purchasePrice(
        ctx.db,
        ctx.manifest.deploymentId,
        licence.resource_key,
        auth.wallet,
      );
      if (product !== null) {
        resourceId = product.id;
        title = product.title;
        finalFileId = product.final_file_id;
      }
    } else {
      const order = await findOrderByKey(ctx, ctx.db, licence.resource_key);
      if (order !== null) {
        resourceId = order.id;
        title = order.listing_snapshot?.title ?? "Commission";
        priceWei = order.price_wei;
        finalFileId = (await confirmedDeliveryOf(ctx.db, order.id))?.final_file_id ?? null;
      }
    }

    const file =
      finalFileId === null
        ? undefined
        : (await fileRows(ctx, ctx.db, [finalFileId])).get(finalFileId);
    items.push({
      kind: licence.kind === "PRODUCT" ? "PRODUCT" : "COMMISSION",
      resourceId,
      resourceKey: licence.resource_key,
      title,
      priceWei,
      grantedAt: licence.granted_at,
      txHash: licence.tx_hash,
      finalFile: file === undefined ? null : toFileRef(file),
      downloadAvailable: file !== undefined && bytesPresent(ctx, file),
    });
  }
  return { items, indexedBlock: ctx.sync.indexedBlock };
}

// credit from contract; totals are projections
export async function getBalance(ctx: AppContext, auth: AuthContext): Promise<BalanceDto> {
  const totals = await repo.creditTotals(ctx.db, ctx.manifest.deploymentId, auth.wallet);
  // null = unknown, not zero
  const creditWei = await ctx.chain.creditOf(auth.wallet).then(
    (credit) => credit.toString(),
    () => null,
  );
  return {
    wallet: auth.wallet,
    creditWei,
    creditedTotalWei: totals.credited,
    withdrawnTotalWei: totals.withdrawn,
    indexedBlock: ctx.sync.indexedBlock,
  };
}
