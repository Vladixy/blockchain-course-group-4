import { parseEther } from "ethers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import type { ListingDto, OrderDto, Page, PatchListingRequest } from "@group4/shared";
import { expectError } from "../../helpers/assertions.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import { ADMIN_ARBITRATOR, INDEPENDENT_ARBITRATOR } from "../../helpers/flows.ts";
import { createListing, freshBuyer, freshSeller } from "../../helpers/members.ts";

function patchBody(
  listing: ListingDto,
  changes: Partial<PatchListingRequest>,
): PatchListingRequest {
  return {
    title: listing.title,
    description: listing.description,
    offersExclusive: listing.offersExclusive,
    offersResale: listing.offersResale,
    exclusivePriceWei: listing.exclusivePriceWei,
    resalePriceWei: listing.resalePriceWei,
    status: listing.status,
    ...changes,
  };
}

function patch(
  user: TestUser,
  listing: ListingDto,
  changes: Partial<PatchListingRequest>,
  version: number | null = listing.version,
) {
  return user.request<ListingDto>("PATCH", apiPath("listing", { id: listing.id }), {
    body: patchBody(listing, changes),
    headers: version === null ? {} : { "if-match": `"${version}"` },
  });
}

async function publicSearch(app: TestApp, q: string): Promise<ListingDto[]> {
  const visitor = TestUser.demo(app, "buyer2");
  const page = await visitor.request<Page<ListingDto>>("GET", apiPath("listings"), {
    query: { q, limit: 100 },
  });
  return page.body.items;
}

describe("commission listings", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  it("publishes a listing that the public can search and read", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller, { title: "Searchable watercolour portrait" });
    expect(listing.version).toBe(1);
    expect(listing.status).toBe("ACTIVE");
    const found = await publicSearch(app, "watercolour portrait");
    expect(found.map((item) => item.id)).toContain(listing.id);
    const visitor = TestUser.demo(app, "buyer1");
    const read = await visitor.request<ListingDto>("GET", apiPath("listing", { id: listing.id }));
    expect(read.status).toBe(200);
    expect(read.body.creatorWallet).toBe(seller.address);
  });

  it("guards edits with If-Match and rejects a stale version", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    expectError(
      await patch(seller, listing, { title: "No version given" }, null),
      400,
      "PRECONDITION_REQUIRED",
    );

    const first = await patch(seller, listing, { title: "First edit wins" });
    expect(first.status).toBe(200);
    expect(first.body.version).toBe(listing.version + 1);

    const stale = await patch(seller, listing, { title: "Second edit from a stale page" });
    expectError(stale, 409, "VERSION_CONFLICT");
    expect(stale.error?.details["currentVersion"]).toBe(first.body.version);
    const now = await seller.get<ListingDto>("listing", { id: listing.id });
    expect(now.title).toBe("First edit wins");
  });

  it("lets only the creator edit a listing", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    const other = await freshBuyer(app);
    expectError(await patch(other, listing, { title: "Hijacked" }), 403, "FORBIDDEN");
  });

  it("refuses listings from arbitrator and treasury accounts", async () => {
    for (const key of ["admin", "arbitrator"] as const) {
      const reserved = TestUser.demo(app, key);
      await reserved.login();
      const response = await reserved.request("POST", apiPath("listings"), {
        body: {
          title: "Reserved wallet listing",
          description: "Should never be created.",
          offersExclusive: true,
          offersResale: false,
          exclusivePriceWei: parseEther("1").toString(),
          resalePriceWei: null,
          status: "ACTIVE",
        },
      });
      expectError(response, 403, "FORBIDDEN");
    }
  });

  it("hides an inactive listing from the public but shows it to its owner", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller, { title: "Soon inactive listing" });
    const updated = await patch(seller, listing, { status: "INACTIVE" });
    expect(updated.status).toBe(200);

    const visitor = TestUser.demo(app, "buyer1");
    expectError(await visitor.request("GET", apiPath("listing", { id: listing.id })), 404);
    expect((await publicSearch(app, "Soon inactive listing")).map((item) => item.id)).not.toContain(
      listing.id,
    );
    expect((await seller.get<ListingDto>("listing", { id: listing.id })).status).toBe("INACTIVE");
    const own = await seller.get<{ items: ListingDto[] }>("myListings");
    expect(own.items.map((item) => item.id)).toContain(listing.id);

    // A buyer can no longer request from it.
    const buyer = await freshBuyer(app);
    const request = await buyer.request("POST", apiPath("orders"), {
      body: {
        listingId: listing.id,
        listingVersion: updated.body.version,
        licenceMode: "EXCLUSIVE",
        brief: "Too late",
        acceptedArbitrators: [INDEPENDENT_ARBITRATOR],
      },
    });
    expectError(request, 404);
  });

  it("keeps an existing request's listing snapshot when the listing is edited later", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller, { title: "Original listing title" });
    const buyer = await freshBuyer(app);
    const { id } = await buyer.post<OrderDto>(
      "orders",
      {},
      {
        listingId: listing.id,
        listingVersion: listing.version,
        licenceMode: "RESALE_PERMITTED",
        brief: "Snapshot check",
        acceptedArbitrators: [ADMIN_ARBITRATOR],
      },
    );
    await patch(seller, listing, { title: "Renamed listing title" });

    const order = await buyer.get<OrderDto>("order", { id });
    expect(order.listing).toEqual({
      id: listing.id,
      title: "Original listing title",
      version: listing.version,
    });

    // A request made against the old version is refused once the listing has moved on.
    const stale = await buyer.request("POST", apiPath("orders"), {
      body: {
        listingId: listing.id,
        listingVersion: listing.version,
        licenceMode: "RESALE_PERMITTED",
        brief: "Stale page",
        acceptedArbitrators: [ADMIN_ARBITRATOR],
      },
    });
    expectError(stale, 409, "VERSION_CONFLICT");
  });

  it("rejects a listing that offers no mode or misses a price", async () => {
    const seller = await freshSeller(app);
    const base = {
      title: "Invalid listing",
      description: "x",
      exclusivePriceWei: null,
      resalePriceWei: null,
      status: "ACTIVE",
    };
    expectError(
      await seller.request("POST", apiPath("listings"), {
        body: { ...base, offersExclusive: false, offersResale: false },
      }),
      422,
      "VALIDATION_FAILED",
    );
    expectError(
      await seller.request("POST", apiPath("listings"), {
        body: { ...base, offersExclusive: true, offersResale: false },
      }),
      422,
      "VALIDATION_FAILED",
    );
  });
});
