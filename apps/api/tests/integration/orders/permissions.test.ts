import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import type { DeliveryDto, OrderDto } from "@group4/shared";
import { expectError, expectNoneOf } from "../../helpers/assertions.ts";
import { fileForm, TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import {
  createRequest,
  deliveredOrder,
  fundedOrder,
  listOrders,
  makeOffer,
  randomPng,
} from "../../helpers/flows.ts";
import { freshBuyer, freshPair } from "../../helpers/members.ts";

describe("order access across accounts", () => {
  let app: TestApp;
  let buyer: TestUser;
  let seller: TestUser;
  let stranger: TestUser;
  let moderator: TestUser;
  let delivered: { order: OrderDto; finalId: string; previewId: string };

  beforeAll(async () => {
    app = await startTestApp();
    ({ buyer, seller } = await freshPair(app));
    stranger = await freshBuyer(app);
    moderator = TestUser.demo(app, "admin");
    await moderator.login();
    const { order } = await deliveredOrder(app, buyer, seller, {
      brief: "Private brief: a fox in a red scarf.",
    });
    const delivery = await buyer.get<DeliveryDto>("orderDelivery", { id: order.id });
    delivered = {
      order,
      finalId: delivery.confirmed?.finalFile.id ?? "",
      previewId: delivery.confirmed?.previewFile?.id ?? "",
    };
  });
  afterAll(async () => {
    await app.stop();
  });

  it("answers 404 to another member for the order, its brief, delivery, signing payload, and agreement record", async () => {
    const id = delivered.order.id;
    for (const route of [
      "order",
      "orderDelivery",
      "orderSigningPayload",
      "orderAgreementRecord",
    ] as const) {
      const response = await stranger.request("GET", apiPath(route, { id }));
      expectError(response, 404, "NOT_FOUND");
      expectNoneOf(response.body, ["fox in a red scarf", delivered.order.orderKey]);
    }
  });

  it("answers 404 to another member, to a visitor, and to the moderator for the order's files", async () => {
    const visitor = TestUser.demo(app, "buyer2");
    for (const viewer of [stranger, visitor, moderator]) {
      expectError(await viewer.request("GET", apiPath("file", { id: delivered.finalId })), 404);
      expectError(
        await viewer.request("GET", apiPath("fileDownload", { id: delivered.finalId })),
        404,
      );
      expectError(
        await viewer.request("GET", apiPath("filePreview", { id: delivered.previewId })),
        404,
      );
      expectError(await viewer.request("GET", apiPath("file", { id: delivered.previewId })), 404);
    }
  });

  it("answers the same 404 for a guessed order ID that does not exist", async () => {
    const guessed = await stranger.request("GET", apiPath("order", { id: randomUUID() }));
    const real = await stranger.request("GET", apiPath("order", { id: delivered.order.id }));
    expectError(guessed, 404);
    expectError(real, 404);
    expect(real.error?.message).toBe(guessed.error?.message);
    expectError(await stranger.request("GET", apiPath("order", { id: "not-a-uuid" })), 400);
  });

  it("keeps someone else's orders out of every list, whatever role filter the client asks for", async () => {
    for (const role of [undefined, "BUYER", "SELLER", "ARBITRATOR"] as const) {
      const ids = (await listOrders(stranger, role)).map((order) => order.id);
      expect(ids).not.toContain(delivered.order.id);
    }
    expect((await listOrders(buyer, "BUYER")).map((order) => order.id)).toContain(
      delivered.order.id,
    );
    expect((await listOrders(buyer, "SELLER")).map((order) => order.id)).not.toContain(
      delivered.order.id,
    );
    expect((await listOrders(seller, "SELLER")).map((order) => order.id)).toContain(
      delivered.order.id,
    );
  });

  it("does not let another member make an offer, sign, cancel, reject, or dispute on someone else's order", async () => {
    const request = await createRequest(app, buyer, seller);
    const id = request.id;
    expectError(
      await stranger.request("POST", apiPath("orderOffers", { id }), {
        body: {
          priceWei: "1000",
          deliveryDuration: 3600,
          reviewDuration: 3600,
          arbitrationDuration: 3600,
          fundingExpiry: 9_999_999_999,
          arbitrator: request.acceptedArbitrators[0],
        },
      }),
      404,
    );
    expectError(await stranger.request("POST", apiPath("orderCancel", { id }), { body: {} }), 404);
    expectError(
      await stranger.request("POST", apiPath("orderReject", { id }), { body: { reason: "no" } }),
      404,
    );
    await makeOffer(app, seller, id);
    expectError(
      await stranger.request("POST", apiPath("orderSignatures", { id }), {
        body: { offerHash: `0x${"22".repeat(32)}`, signature: `0x${"33".repeat(65)}` },
      }),
      404,
    );
    expectError(
      await stranger.request("POST", apiPath("orderDisputes", { id: delivered.order.id }), {
        body: { reason: "mine now" },
      }),
      404,
    );
    expectError(
      await stranger.request("POST", apiPath("orderReviews", { id: delivered.order.id }), {
        body: { rating: 1, text: "" },
      }),
      404,
    );
  });

  it("does not let another member, or the buyer, upload a delivery to someone else's order", async () => {
    const order = await fundedOrder(app, buyer, seller);
    const form = () => fileForm({ final: { bytes: Buffer.from("not yours"), name: "final.png" } });
    expectError(
      await stranger.request("POST", apiPath("orderDeliveries", { id: order.id }), {
        form: form(),
      }),
      404,
    );
    expectError(
      await buyer.request("POST", apiPath("orderDeliveries", { id: order.id }), { form: form() }),
      403,
    );
    expect((await seller.get<DeliveryDto>("orderDelivery", { id: order.id })).drafts).toEqual([]);
  });

  it("refuses a delivery upload before the order is funded", async () => {
    const request = await createRequest(app, buyer, seller);
    await makeOffer(app, seller, request.id);
    const response = await seller.request("POST", apiPath("orderDeliveries", { id: request.id }), {
      form: fileForm({ final: { bytes: await randomPng(), name: "early.png", type: "image/png" } }),
    });
    expectError(response, 409, "ORDER_STATE_CONFLICT");
  });

  it("derives each caller's role from the session, never from the request", async () => {
    const asBuyer = await buyer.get<OrderDto>(
      "order",
      { id: delivered.order.id },
      { role: "SELLER" },
    );
    expect(asBuyer.role).toBe("BUYER");
    expect(asBuyer.allowedActions).not.toContain("SUBMIT_DELIVERY");
    const asSeller = await seller.get<OrderDto>("order", { id: delivered.order.id });
    expect(asSeller.role).toBe("SELLER");
    expect(asSeller.allowedActions).not.toContain("ACCEPT_DELIVERY");
    // The buyer cannot open a dispute draft for the seller's side or anyone else.
    expectError(
      await seller.request("POST", apiPath("orderDisputes", { id: delivered.order.id }), {
        body: { reason: "seller tries" },
      }),
      403,
    );
  });

  it("states the indexed block on chain-derived responses", async () => {
    const head = await app.ctx.chain.head();
    await app.sync();
    const order = await buyer.get<OrderDto>("order", { id: delivered.order.id });
    expect(order.indexedBlock).toBeGreaterThanOrEqual(head.number);
    const delivery = await buyer.get<DeliveryDto>("orderDelivery", { id: delivered.order.id });
    expect(delivery.indexedBlock).toBeGreaterThanOrEqual(head.number);
    const page = await buyer.get<{ indexedBlock: number }>("orders");
    expect(page.indexedBlock).toBeGreaterThanOrEqual(head.number);
  });
});
