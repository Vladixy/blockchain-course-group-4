import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath, TEXT_LIMITS } from "@group4/shared";
import type { Page, ProfileDto, ReviewDto } from "@group4/shared";
import { expectError } from "../../helpers/assertions.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import {
  acceptedOrder,
  createRequest,
  deliveredOrder,
  disputedOrder,
  resolveDispute,
} from "../../helpers/flows.ts";
import { freshBuyer, freshPair } from "../../helpers/members.ts";

describe("reviews", () => {
  let app: TestApp;
  let arbitrator: TestUser;

  beforeAll(async () => {
    app = await startTestApp();
    arbitrator = TestUser.demo(app, "arbitrator");
    await arbitrator.login();
  });
  afterAll(async () => {
    await app.stop();
  });

  const review = (user: TestUser, orderId: string, body: unknown) =>
    user.request<ReviewDto>("POST", apiPath("orderReviews", { id: orderId }), { body });

  it("accepts one immutable review from the buyer of a settled order", async () => {
    const { buyer, seller } = await freshPair(app);
    const { order } = await acceptedOrder(app, buyer, seller);
    expect(order.allowedActions).toContain("REVIEW");

    expectError(await review(seller, order.id, { rating: 5, text: "Self praise" }), 403);
    expectError(await review(arbitrator, order.id, { rating: 1, text: "Not a party" }), 404);
    expectError(
      await review(await freshBuyer(app), order.id, { rating: 1, text: "Stranger" }),
      404,
    );

    const created = await review(buyer, order.id, { rating: 4, text: "Good work, a little late." });
    expect(created.status).toBe(201);
    expect(created.body.outcome).toBe("ACCEPTED");
    expect(created.body.sellerWallet).toBe(seller.address);
    expectError(await review(buyer, order.id, { rating: 1, text: "Changed my mind" }), 409);
    const after = await buyer.get<{ allowedActions: string[] }>("order", { id: order.id });
    expect(after.allowedActions).not.toContain("REVIEW");

    const listed = await buyer.get<Page<ReviewDto>>("profileReviews", { address: seller.address });
    expect(listed.items.map((r) => [r.rating, r.text])).toEqual([[4, "Good work, a little late."]]);
  });

  it("refuses reviews before settlement and for orders that never reached the chain", async () => {
    const { buyer, seller } = await freshPair(app);
    const request = await createRequest(app, buyer, seller);
    expectError(
      await review(buyer, request.id, { rating: 5, text: "" }),
      409,
      "ORDER_STATE_CONFLICT",
    );
    const { order } = await deliveredOrder(app, buyer, seller);
    expectError(
      await review(buyer, order.id, { rating: 5, text: "" }),
      409,
      "ORDER_STATE_CONFLICT",
    );
    const { order: disputed } = await disputedOrder(app, buyer, seller);
    expectError(
      await review(buyer, disputed.id, { rating: 2, text: "" }),
      409,
      "ORDER_STATE_CONFLICT",
    );
  });

  it("lets a refunded buyer review and summarises ratings on the public profile", async () => {
    const { buyer, seller } = await freshPair(app);
    const { order: accepted } = await acceptedOrder(app, buyer, seller);
    const { order: refunded, draft } = await disputedOrder(app, buyer, seller);
    await resolveDispute(arbitrator, draft.disputeId, {
      buyerRefundWei: BigInt(refunded.chain?.priceWei ?? "0"),
      grantLicence: false,
    });

    expect((await review(buyer, accepted.id, { rating: 5, text: "" })).status).toBe(201);
    const second = await review(buyer, refunded.id, {
      rating: 2,
      text: "Refunded after a dispute.",
    });
    expect(second.status).toBe(201);
    expect(second.body.outcome).toBe("ARBITRATED");

    const visitor = TestUser.demo(app, "buyer2");
    const profile = await visitor.get<ProfileDto>("profile", { address: seller.address });
    expect(profile.reviewSummary).toEqual({ count: 2, averageRating: 3.5 });
    const reviews = await visitor.get<Page<ReviewDto>>("profileReviews", {
      address: seller.address,
    });
    expect(reviews.items).toHaveLength(2);
    expect(reviews.items.every((r) => r.buyerWallet === buyer.address)).toBe(true);
  });

  it("validates the rating and the text", async () => {
    const { buyer, seller } = await freshPair(app);
    const { order } = await acceptedOrder(app, buyer, seller);
    for (const body of [
      { rating: 0, text: "" },
      { rating: 6, text: "" },
      { rating: 3.5, text: "" },
      { rating: "5", text: "" },
      { rating: 5, text: "x".repeat(TEXT_LIMITS.reviewText + 1) },
      { rating: 5 },
    ]) {
      expectError(await review(buyer, order.id, body), 422, "VALIDATION_FAILED");
    }
    expect(
      (await review(buyer, order.id, { rating: 5, text: "x".repeat(TEXT_LIMITS.reviewText) }))
        .status,
    ).toBe(201);
  });
});
