import { parseEther } from "ethers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import type { PurchaseDto } from "@group4/shared";
import { expectBalanceMatchesChain, expectError } from "../../helpers/assertions.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import { acceptedOrder, deliveredOrder } from "../../helpers/flows.ts";
import { freshBuyer, freshPair } from "../../helpers/members.ts";
import { buyProduct, publishedReadyProduct } from "../../helpers/products.ts";

describe("purchases and balances", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  const purchasesOf = async (user: TestUser) =>
    (await user.get<{ items: PurchaseDto[] }>("myPurchases")).items;

  it("lists exactly the caller's chain-confirmed licences: commissions and products, nothing pending", async () => {
    const { buyer, seller } = await freshPair(app);
    const { order: settled, upload } = await acceptedOrder(app, buyer, seller, {
      priceWei: parseEther("0.3"),
    });
    const { order: pending } = await deliveredOrder(app, buyer, seller);
    const { product } = await publishedReadyProduct(seller, { priceWei: parseEther("0.04") });
    await buyProduct(buyer, product);

    const items = await purchasesOf(buyer);
    expect(items.map((i) => [i.kind, i.resourceId]).sort()).toEqual(
      [
        ["COMMISSION", settled.id],
        ["PRODUCT", product.id],
      ].sort(),
    );
    expect(items.map((i) => i.resourceId)).not.toContain(pending.id);
    const commission = items.find((i) => i.kind === "COMMISSION");
    expect(commission).toMatchObject({
      resourceKey: settled.orderKey,
      priceWei: parseEther("0.3").toString(),
      downloadAvailable: true,
    });
    expect(commission?.finalFile?.id).toBe(upload.finalFile.id);
    expect(commission?.txHash).toMatch(/^0x[0-9a-f]{64}$/);
    const bought = items.find((i) => i.kind === "PRODUCT");
    expect(bought).toMatchObject({
      resourceKey: product.productKey,
      priceWei: parseEther("0.04").toString(),
      downloadAvailable: true,
    });

    // The seller owns the work but holds no licence; a stranger has nothing.
    expect(await purchasesOf(seller)).toEqual([]);
    expect(await purchasesOf(await freshBuyer(app))).toEqual([]);
  });

  it("requires a session, serves no-store, and reads the credit from the contract", async () => {
    const visitor = TestUser.demo(app, "buyer2");
    expectError(await visitor.request("GET", apiPath("myPurchases")), 401);
    expectError(await visitor.request("GET", apiPath("myBalance")), 401);
    const { buyer, seller } = await freshPair(app);
    await acceptedOrder(app, buyer, seller, { priceWei: parseEther("0.3") });
    const response = await seller.request("GET", apiPath("myBalance"));
    expect(response.headers.get("cache-control")).toBe("no-store");
    const balance = await expectBalanceMatchesChain(seller);
    expect(balance.wallet).toBe(seller.address);
    expect(BigInt(balance.creditWei ?? "0")).toBeGreaterThan(0n);
    expect((await expectBalanceMatchesChain(buyer)).creditWei).toBe("0");
  });
});
