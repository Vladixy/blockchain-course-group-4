import { randomUUID } from "node:crypto";
import { parseEther } from "ethers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import type { CreateOrderRequest, ListingDto, OrderDto } from "@group4/shared";
import { expectError } from "../../helpers/assertions.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import {
  ADMIN_ARBITRATOR,
  createRequest,
  HOUR,
  INDEPENDENT_ARBITRATOR,
  sellerListing,
} from "../../helpers/flows.ts";
import { freshBuyer, freshMember, freshSeller } from "../../helpers/members.ts";

async function requestBody(
  seller: TestUser,
  overrides: Partial<CreateOrderRequest> = {},
): Promise<CreateOrderRequest> {
  const listing: ListingDto = await sellerListing(seller, "EXCLUSIVE");
  return {
    listingId: listing.id,
    listingVersion: listing.version,
    licenceMode: "EXCLUSIVE",
    brief: `Brief ${randomUUID()}`,
    acceptedArbitrators: [ADMIN_ARBITRATOR, INDEPENDENT_ARBITRATOR],
    ...overrides,
  };
}

async function offerBody(app: TestApp) {
  return {
    priceWei: parseEther("0.3").toString(),
    deliveryDuration: 24 * HOUR,
    reviewDuration: 24 * HOUR,
    arbitrationDuration: 24 * HOUR,
    fundingExpiry: (await app.chainTime()) + 24 * HOUR,
    arbitrator: INDEPENDENT_ARBITRATOR,
  };
}

describe("commission requests", () => {
  let app: TestApp;
  let seller: TestUser;

  beforeAll(async () => {
    app = await startTestApp();
    seller = await freshSeller(app);
  });
  afterAll(async () => {
    await app.stop();
  });

  describe("creation rules", () => {
    it("requires the buyer to have declared a legal identity", async () => {
      const { user: buyer } = await freshMember(app, { identity: null });
      const response = await buyer.request("POST", apiPath("orders"), {
        body: await requestBody(seller),
      });
      expectError(response, 422, "LEGAL_IDENTITY_REQUIRED");
    });

    it("rejects an empty arbitrator shortlist, a duplicate, and an address that is not an approved arbitrator", async () => {
      const buyer = await freshBuyer(app);
      expectError(
        await buyer.request("POST", apiPath("orders"), {
          body: await requestBody(seller, { acceptedArbitrators: [] }),
        }),
        422,
        "VALIDATION_FAILED",
      );
      expectError(
        await buyer.request("POST", apiPath("orders"), {
          body: await requestBody(seller, {
            acceptedArbitrators: [ADMIN_ARBITRATOR, ADMIN_ARBITRATOR],
          }),
        }),
        422,
        "VALIDATION_FAILED",
      );
      const unapproved = await buyer.request("POST", apiPath("orders"), {
        body: await requestBody(seller, {
          acceptedArbitrators: [INDEPENDENT_ARBITRATOR, seller.address],
        }),
      });
      expectError(unapproved, 422, "ARBITRATOR_NOT_ALLOWED");
      expect(unapproved.error?.details["unapproved"]).toEqual([seller.address]);
    });

    it("refuses requests from arbitrator and treasury accounts", async () => {
      for (const key of ["admin", "arbitrator"] as const) {
        const reserved = TestUser.demo(app, key);
        await reserved.login();
        expectError(
          await reserved.request("POST", apiPath("orders"), { body: await requestBody(seller) }),
          403,
          "FORBIDDEN",
        );
      }
    });

    it("refuses a request to one's own listing and a mode the listing does not offer", async () => {
      const own = await seller.request("POST", apiPath("orders"), {
        body: await requestBody(seller),
      });
      expectError(own, 422);
      const resaleOnly = await freshSeller(app);
      const listing = (await resaleOnly.get<{ items: ListingDto[] }>("myListings")).items[0];
      if (listing === undefined) throw new Error("listing expected");
      await resaleOnly.call(
        "PATCH",
        "listing",
        { id: listing.id },
        {
          headers: { "if-match": String(listing.version) },
          body: {
            title: listing.title,
            description: listing.description,
            offersExclusive: false,
            offersResale: true,
            exclusivePriceWei: null,
            resalePriceWei: listing.resalePriceWei,
            status: "ACTIVE",
          },
        },
      );
      const buyer = await freshBuyer(app);
      const response = await buyer.request("POST", apiPath("orders"), {
        body: {
          listingId: listing.id,
          listingVersion: listing.version + 1,
          licenceMode: "EXCLUSIVE",
          brief: "Exclusive please",
          acceptedArbitrators: [ADMIN_ARBITRATOR],
        },
      });
      expectError(response, 422);
    });

    it("stores the shortlist as sent, and no route can change it afterwards", async () => {
      const buyer = await freshBuyer(app);
      const order = await createRequest(app, buyer, seller, {
        acceptedArbitrators: [INDEPENDENT_ARBITRATOR],
      });
      expect(order.acceptedArbitrators).toEqual([INDEPENDENT_ARBITRATOR]);
      expect(order.displayState).toBe("REQUESTED");
      const attempt = await buyer.request("PATCH", apiPath("order", { id: order.id }), {
        body: { acceptedArbitrators: [ADMIN_ARBITRATOR, INDEPENDENT_ARBITRATOR] },
      });
      expectError(attempt, 404);
      expect((await buyer.get<OrderDto>("order", { id: order.id })).acceptedArbitrators).toEqual([
        INDEPENDENT_ARBITRATOR,
      ]);
    });
  });

  describe("cancellation, rejection, and expiry", () => {
    it("lets the seller reject a request whose shortlist they do not accept, and nothing can follow", async () => {
      const buyer = await freshBuyer(app);
      const order = await createRequest(app, buyer, seller, {
        acceptedArbitrators: [ADMIN_ARBITRATOR],
      });
      // The buyer cannot reject; the seller can.
      expectError(
        await buyer.request("POST", apiPath("orderReject", { id: order.id }), {
          body: { reason: "x" },
        }),
        403,
      );
      const rejected = await seller.post<OrderDto>(
        "orderReject",
        { id: order.id },
        {
          reason: "I only work with the independent arbitrator.",
        },
      );
      expect(rejected.displayState).toBe("REJECTED");
      const seen = await buyer.get<OrderDto>("order", { id: order.id });
      expect(seen.rejectReason).toBe("I only work with the independent arbitrator.");

      expectError(
        await seller.request("POST", apiPath("orderOffers", { id: order.id }), {
          body: { ...(await offerBody(app)), arbitrator: ADMIN_ARBITRATOR },
        }),
        409,
        "ORDER_STATE_CONFLICT",
      );
      expectError(
        await buyer.request("POST", apiPath("orderCancel", { id: order.id }), { body: {} }),
        409,
        "ORDER_STATE_CONFLICT",
      );
    });

    it("lets only the buyer cancel, and a cancelled request cannot gain an offer", async () => {
      const buyer = await freshBuyer(app);
      const order = await createRequest(app, buyer, seller);
      expectError(
        await seller.request("POST", apiPath("orderCancel", { id: order.id }), { body: {} }),
        403,
      );
      const cancelled = await buyer.post<OrderDto>("orderCancel", { id: order.id }, {});
      expect(cancelled.displayState).toBe("CANCELLED");
      expectError(
        await seller.request("POST", apiPath("orderOffers", { id: order.id }), {
          body: await offerBody(app),
        }),
        409,
        "ORDER_STATE_CONFLICT",
      );
    });

    it("expires an unanswered request after its seven days, so it can no longer receive an offer", async () => {
      const buyer = await freshBuyer(app);
      const order = await createRequest(app, buyer, seller);
      const expiresIn = Date.parse(order.requestExpiresAt) - Date.now();
      expect(expiresIn).toBeGreaterThan(7 * 24 * HOUR * 1000 - 60_000);
      // Seven days pass on the server clock.
      await app.ctx.db.query(
        "UPDATE orders SET expires_at = now() - interval '1 second' WHERE id = $1",
        [order.id],
      );

      const seen = await buyer.get<OrderDto>("order", { id: order.id });
      expect(seen.displayState).toBe("EXPIRED");
      expect(seen.allowedActions).toEqual([]);
      const offer = await seller.request("POST", apiPath("orderOffers", { id: order.id }), {
        body: await offerBody(app),
      });
      expectError(offer, 409, "ORDER_STATE_CONFLICT");
      expect(offer.error?.details["state"]).toBe("EXPIRED");
      expectError(
        await buyer.request("POST", apiPath("orderCancel", { id: order.id }), { body: {} }),
        409,
      );
    });
  });

  describe("races between first offer, cancellation, and rejection", () => {
    const ROUNDS = 3;

    it("lets exactly one of a first offer and a cancellation win, and the loser gets 409", async () => {
      const buyer = await freshBuyer(app);
      for (let round = 0; round < ROUNDS; round += 1) {
        const order = await createRequest(app, buyer, seller);
        const body = await offerBody(app);
        const [offer, cancel] = await Promise.all([
          seller.request("POST", apiPath("orderOffers", { id: order.id }), { body }),
          buyer.request("POST", apiPath("orderCancel", { id: order.id }), { body: {} }),
        ]);
        const statuses = [offer.status, cancel.status].sort();
        expect(statuses, `round ${round}: ${offer.status} ${cancel.status}`).toEqual(
          offer.status === 409 ? [200, 409] : [201, 409],
        );
        const loser = offer.status === 409 ? offer : cancel;
        expect(loser.error?.code).toBe("ORDER_STATE_CONFLICT");
        const final = await buyer.get<OrderDto>("order", { id: order.id });
        if (offer.status === 409) {
          expect(final.displayState).toBe("CANCELLED");
          expect(final.offer).toBeNull();
        } else {
          expect(final.displayState).toBe("OFFERED");
          expect(final.offer).not.toBeNull();
        }
      }
    });

    it("lets exactly one of a first offer and a rejection win, and the loser gets 409", async () => {
      const buyer = await freshBuyer(app);
      for (let round = 0; round < ROUNDS; round += 1) {
        const order = await createRequest(app, buyer, seller);
        const body = await offerBody(app);
        // The same seller double-clicks: one tab offers, the other rejects.
        const [offer, reject] = await Promise.all([
          seller.request("POST", apiPath("orderOffers", { id: order.id }), { body }),
          seller.request("POST", apiPath("orderReject", { id: order.id }), {
            body: { reason: "changed my mind" },
          }),
        ]);
        const won = [offer.status, reject.status].filter(
          (status) => status === 200 || status === 201,
        );
        expect(won, `round ${round}: ${offer.status} ${reject.status}`).toHaveLength(1);
        const loser = offer.status === 409 ? offer : reject;
        expectError(loser, 409, "ORDER_STATE_CONFLICT");
        const final = await buyer.get<OrderDto>("order", { id: order.id });
        expect(final.displayState).toBe(offer.status === 409 ? "REJECTED" : "OFFERED");
      }
    });

    it("never stores a second offer when two offers race", async () => {
      const buyer = await freshBuyer(app);
      const order = await createRequest(app, buyer, seller);
      const body = await offerBody(app);
      const results = await Promise.all([
        seller.request("POST", apiPath("orderOffers", { id: order.id }), { body }),
        seller.request("POST", apiPath("orderOffers", { id: order.id }), {
          body: { ...body, priceWei: parseEther("0.4").toString() },
        }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      const offers = await app.ctx.db.query(
        "SELECT count(*)::int AS n FROM offers WHERE order_id = $1",
        [order.id],
      );
      expect(offers.rows[0]?.["n"]).toBe(1);
    });
  });

  describe("idempotency keys", () => {
    it("replays the saved result for an identical retry and refuses a different body under the same key", async () => {
      const buyer = await freshBuyer(app);
      const body = await requestBody(seller);
      const key = randomUUID();
      const first = await buyer.request<OrderDto>("POST", apiPath("orders"), { body, key });
      expect(first.status).toBe(201);
      const retry = await buyer.request<OrderDto>("POST", apiPath("orders"), { body, key });
      expect(retry.status).toBe(201);
      expect(retry.body.id).toBe(first.body.id);

      const rows = await app.ctx.db.query(
        "SELECT count(*)::int AS n FROM orders WHERE buyer_wallet = $1",
        [buyer.address],
      );
      expect(rows.rows[0]?.["n"]).toBe(1);

      const changed = await buyer.request("POST", apiPath("orders"), {
        body: { ...body, brief: "A different brief" },
        key,
      });
      expectError(changed, 409, "IDEMPOTENCY_CONFLICT");
    });

    it("scopes a key to its wallet, and requires one on durable writes", async () => {
      const buyer = await freshBuyer(app);
      const other = await freshBuyer(app);
      const key = randomUUID();
      const mine = await buyer.request<OrderDto>("POST", apiPath("orders"), {
        body: await requestBody(seller),
        key,
      });
      const theirs = await other.request<OrderDto>("POST", apiPath("orders"), {
        body: await requestBody(seller),
        key,
      });
      expect(mine.status).toBe(201);
      expect(theirs.status).toBe(201);
      expect(theirs.body.id).not.toBe(mine.body.id);
      expect(theirs.body.buyerWallet).toBe(other.address);

      const missing = await buyer.request("POST", apiPath("orders"), {
        body: await requestBody(seller),
        headers: { "idempotency-key": "" },
      });
      expectError(missing, 400, "IDEMPOTENCY_KEY_REQUIRED");
    });

    it("replays a cancellation instead of failing it as a state conflict", async () => {
      const buyer = await freshBuyer(app);
      const order = await createRequest(app, buyer, seller);
      const key = randomUUID();
      const first = await buyer.request<OrderDto>(
        "POST",
        apiPath("orderCancel", { id: order.id }),
        { body: {}, key },
      );
      const retry = await buyer.request<OrderDto>(
        "POST",
        apiPath("orderCancel", { id: order.id }),
        { body: {}, key },
      );
      expect(first.status).toBe(200);
      expect(retry.status).toBe(200);
      expect(retry.body.displayState).toBe("CANCELLED");
    });
  });
});
