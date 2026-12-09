import { createHash } from "node:crypto";
import { parseEther } from "ethers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { feeOf } from "@group4/shared";
import type { BalanceDto, DeliveryDto, OrderDto, PurchaseDto } from "@group4/shared";
import { apiPath } from "@group4/shared";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import {
  createRequest,
  demoCast,
  fundOrder,
  makeOffer,
  randomPng,
  signOffer,
  uploadDelivery,
} from "../../helpers/flows.ts";

describe("commission lifecycle: request to withdrawal", () => {
  let app: TestApp;
  let cast: Awaited<ReturnType<typeof demoCast>>;

  beforeAll(async () => {
    app = await startTestApp();
    cast = await demoCast(app);
  });
  afterAll(async () => {
    await app.stop();
  });

  it("runs the accepted exclusive commission from request to withdrawal", async () => {
    const { buyer, seller, admin } = cast;
    const price = parseEther("1");

    const request = await createRequest(app, buyer, seller, { mode: "EXCLUSIVE" });
    expect(request.displayState).toBe("REQUESTED");
    expect(request.role).toBe("BUYER");

    await makeOffer(app, seller, request.id, { priceWei: price });
    await signOffer(seller, request.id);
    const half = await buyer.get<OrderDto>("order", { id: request.id });
    expect(half.offer?.signed).toEqual({ buyer: false, seller: true });
    await signOffer(buyer, request.id);

    const funded = await fundOrder(buyer, request.id);
    expect(funded.chain?.state).toBe("FUNDED");
    expect(funded.chain?.priceWei).toBe(price.toString());
    expect(funded.events.map((event) => event.name)).toContain("OrderFunded");

    const finalBytes = await randomPng();
    const upload = await uploadDelivery(seller, request.id, finalBytes);
    expect(upload.contentHash).toBe(`0x${createHash("sha256").update(finalBytes).digest("hex")}`);
    await seller.send(
      seller.contract.submitDelivery(funded.orderKey, upload.contentHash, upload.manifestHash),
    );

    // Before settlement the buyer sees the delivery and its preview but cannot take the final file.
    const delivery = await buyer.get<DeliveryDto>("orderDelivery", { id: request.id });
    expect(delivery.onChain?.contentHash).toBe(upload.contentHash);
    expect(delivery.confirmed?.manifestMatchesChain).toBe(true);
    expect(delivery.canDownloadFinal).toBe(false);
    const finalId = delivery.confirmed?.finalFile.id ?? "";
    const previewId = delivery.confirmed?.previewFile?.id ?? "";
    expect((await buyer.request("GET", apiPath("fileDownload", { id: finalId }))).status).toBe(404);
    expect((await buyer.request("GET", apiPath("filePreview", { id: previewId }))).status).toBe(
      200,
    );

    await buyer.send(buyer.contract.acceptDelivery(funded.orderKey));
    const settled = await buyer.get<OrderDto>("order", { id: request.id });
    expect(settled.chain?.state).toBe("SETTLED");
    expect(settled.chain?.outcome).toBe("ACCEPTED");
    expect(settled.chain?.licenceGranted).toBe(true);

    // After settlement the licensed buyer downloads exactly the bytes whose hash is on-chain.
    const download = await buyer.request<Buffer>("GET", apiPath("fileDownload", { id: finalId }));
    expect(download.status).toBe(200);
    expect(`0x${createHash("sha256").update(download.body).digest("hex")}`).toBe(
      upload.contentHash,
    );

    const purchases = await buyer.get<{ items: PurchaseDto[] }>("myPurchases");
    expect(
      purchases.items.some(
        (item) =>
          item.kind === "COMMISSION" && item.resourceId === request.id && item.downloadAvailable,
      ),
    ).toBe(true);

    // Pull payments: the seller's net and the treasury's fee are credits until withdrawn.
    const fee = feeOf(price);
    const sellerBalance = await seller.get<BalanceDto>("myBalance");
    expect(BigInt(sellerBalance.creditWei ?? "0")).toBeGreaterThanOrEqual(price - fee);
    const adminBalance = await admin.get<BalanceDto>("myBalance");
    expect(BigInt(adminBalance.creditWei ?? "0")).toBeGreaterThanOrEqual(fee);

    await seller.send(seller.contract.withdrawTo(seller.address));
    const after = await seller.get<BalanceDto>("myBalance");
    expect(after.creditWei).toBe("0");
    expect(BigInt(after.withdrawnTotalWei)).toBeGreaterThanOrEqual(price - fee);
  });
});
