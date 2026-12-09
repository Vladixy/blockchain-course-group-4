import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import type { ListingDto, ModerationActionDto, Page, ProductDto, ReportDto } from "@group4/shared";
import { expectError, expectNoneOf } from "../../helpers/assertions.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import { acceptedOrder, ADMIN_ARBITRATOR } from "../../helpers/flows.ts";
import { createListing, freshBuyer, freshMember, freshSeller } from "../../helpers/members.ts";
import { buyProduct, createProductDraft, publishedReadyProduct } from "../../helpers/products.ts";

describe("moderation", () => {
  let app: TestApp;
  let moderator: TestUser;
  let visitor: TestUser;

  beforeAll(async () => {
    app = await startTestApp();
    moderator = TestUser.demo(app, "admin");
    await moderator.login();
    visitor = TestUser.demo(app, "buyer2");
  });
  afterAll(async () => {
    await app.stop();
  });

  const report = (
    user: TestUser,
    targetType: "LISTING" | "PRODUCT",
    targetId: string,
    reason = "Looks copied",
  ) =>
    user.request<{ id: string }>("POST", apiPath("reports"), {
      body: { targetType, targetId, category: "COPYRIGHT", reason },
    });
  const act = (user: TestUser, body: Record<string, unknown>) =>
    user.request<ModerationActionDto>("POST", apiPath("moderationActions"), {
      body: { reason: "Moderation test", ...body },
    });
  const reports = async () =>
    (await moderator.get<Page<ReportDto>>("moderationReports", {}, { limit: 100 })).items;

  it("gives the moderation queue and actions to the moderator only", async () => {
    const member = await freshBuyer(app);
    expectError(await member.request("GET", apiPath("moderationReports")), 403, "FORBIDDEN");
    const arbitrator = TestUser.demo(app, "arbitrator");
    await arbitrator.login();
    expectError(await arbitrator.request("GET", apiPath("moderationReports")), 403, "FORBIDDEN");
    const seller = await freshSeller(app);
    const listing = (await seller.get<{ items: ListingDto[] }>("myListings")).items[0];
    expectError(
      await act(member, { targetType: "LISTING", targetId: listing?.id, action: "HIDE" }),
      403,
      "FORBIDDEN",
    );
    expectError(
      await act(arbitrator, { targetType: "LISTING", targetId: listing?.id, action: "HIDE" }),
      403,
      "FORBIDDEN",
    );
    expectError(
      await visitor.request("POST", apiPath("reports"), {
        body: { targetType: "LISTING", targetId: listing?.id, category: "SPAM", reason: "x" },
      }),
      401,
    );
    expect(
      (await moderator.get<{ user: { isModerator: boolean } }>("authSession")).user.isModerator,
    ).toBe(true);
  });

  it("files a member report, hides the listing from the public, marks the report actioned, and unhides it", async () => {
    const seller = await freshSeller(app);
    const title = `Reported listing ${randomBytes(4).toString("hex")}`;
    const listing = await createListing(seller, { title });
    const reporter = await freshBuyer(app);
    const created = await report(reporter, "LISTING", listing.id, "Uses someone else's portfolio");
    expect(created.status).toBe(201);

    const filed = (await reports()).find((r) => r.id === created.body.id);
    expect(filed).toMatchObject({
      reporterWallet: reporter.address,
      targetType: "LISTING",
      targetId: listing.id,
      targetTitle: title,
      targetHidden: false,
      category: "COPYRIGHT",
      reason: "Uses someone else's portfolio",
      status: "OPEN",
    });

    const hidden = await act(moderator, {
      targetType: "LISTING",
      targetId: listing.id,
      action: "HIDE",
      reportId: created.body.id,
    });
    expect(hidden.status).toBe(201);
    expect(hidden.body.actorWallet).toBe(ADMIN_ARBITRATOR);
    expect(hidden.body.reportId).toBe(created.body.id);
    const actioned = (await reports()).find((r) => r.id === created.body.id);
    expect(actioned?.status).toBe("ACTIONED");
    expect(actioned?.targetHidden).toBe(true);

    expectError(await visitor.request("GET", apiPath("listing", { id: listing.id })), 404);
    const search = await visitor.get<Page<ListingDto>>("listings", {}, { q: title, limit: 100 });
    expect(search.items.map((l) => l.id)).not.toContain(listing.id);
    // The owner still sees it, marked hidden; nobody can report or order from it meanwhile.
    expect((await seller.get<ListingDto>("listing", { id: listing.id })).hidden).toBe(true);
    expectError(await report(reporter, "LISTING", listing.id), 404);
    const buyer = await freshBuyer(app);
    const refused = await buyer.request("POST", apiPath("orders"), {
      body: {
        listingId: listing.id,
        listingVersion: listing.version,
        licenceMode: "EXCLUSIVE",
        brief: "Ordering from a hidden listing",
        acceptedArbitrators: [ADMIN_ARBITRATOR],
      },
    });
    expectError(refused, 404);

    expect(
      (await act(moderator, { targetType: "LISTING", targetId: listing.id, action: "UNHIDE" }))
        .status,
    ).toBe(201);
    expect((await visitor.request("GET", apiPath("listing", { id: listing.id }))).status).toBe(200);
  });

  it("refuses a report about something that is not public, and a report id that belongs to another target", async () => {
    const seller = await freshSeller(app);
    const reporter = await freshBuyer(app);
    const inactive = await createListing(seller, { status: "DRAFT" });
    expectError(await report(reporter, "LISTING", inactive.id), 404);
    const draft = await createProductDraft(seller);
    expectError(await report(reporter, "PRODUCT", draft.id), 404);
    expectError(await report(reporter, "LISTING", "00000000-0000-4000-8000-000000000000"), 404);
    expectError(await report(reporter, "LISTING", "not-a-uuid"), 422, "VALIDATION_FAILED");

    const active = await createListing(seller);
    const other = await createListing(seller);
    const filed = await report(reporter, "LISTING", active.id);
    expectError(
      await act(moderator, {
        targetType: "LISTING",
        targetId: other.id,
        action: "HIDE",
        reportId: filed.body.id,
      }),
      422,
    );
    // The refused action changed nothing.
    expect((await visitor.request("GET", apiPath("listing", { id: other.id }))).status).toBe(200);
  });

  it("hides a product from discovery while its owner and purchasers keep access", async () => {
    const seller = await freshSeller(app);
    const { product } = await publishedReadyProduct(seller, {
      title: `Moderated product ${randomBytes(3).toString("hex")}`,
    });
    const purchaser = await freshBuyer(app);
    await buyProduct(purchaser, product);
    expectError(await report(visitor, "PRODUCT", product.id), 401);

    expect(
      (await act(moderator, { targetType: "PRODUCT", targetId: product.id, action: "HIDE" }))
        .status,
    ).toBe(201);
    expectError(await visitor.request("GET", apiPath("product", { id: product.id })), 404);
    expectError(
      await visitor.request("GET", apiPath("filePreview", { id: product.previewFileId ?? "" })),
      404,
    );
    const listed = await visitor.get<Page<ProductDto>>(
      "products",
      {},
      { q: product.title, limit: 100 },
    );
    expect(listed.items.map((p) => p.id)).not.toContain(product.id);

    const ownerView = await seller.get<ProductDto>("product", { id: product.id });
    expect(ownerView.hidden).toBe(true);
    const purchaserView = await purchaser.get<ProductDto>("product", { id: product.id });
    expect(purchaserView.owned).toBe(true);
    expect(
      (await purchaser.request("GET", apiPath("fileDownload", { id: product.finalFile?.id ?? "" })))
        .status,
    ).toBe(200);
    // A direct contract purchase still works and the buyer gets the file.
    const directBuyer = await freshBuyer(app);
    await directBuyer.send(
      directBuyer.contract.buyProduct(product.productKey ?? "", BigInt(product.priceWei), {
        value: BigInt(product.priceWei),
      }),
    );
    expect(
      (
        await directBuyer.request(
          "GET",
          apiPath("fileDownload", { id: product.finalFile?.id ?? "" }),
        )
      ).status,
    ).toBe(200);

    expect(
      (await act(moderator, { targetType: "PRODUCT", targetId: product.id, action: "UNHIDE" }))
        .status,
    ).toBe(201);
    expect((await visitor.request("GET", apiPath("product", { id: product.id }))).status).toBe(200);
  });

  it("shows the moderator only the public target in reports, and grants no order or file access", async () => {
    const buyer = await freshBuyer(app);
    const sellerMember = await freshMember(app, { listing: true });
    const brief = `Private brief ${randomBytes(4).toString("hex")}`;
    const { order, upload } = await acceptedOrder(app, buyer, sellerMember.user, { brief });
    const listing = (await sellerMember.user.get<{ items: ListingDto[] }>("myListings")).items[0];
    await report(buyer, "LISTING", listing?.id ?? "", "Late delivery on my order");

    const queue = await moderator.request("GET", apiPath("moderationReports"), {
      query: { limit: 100 },
    });
    expectNoneOf(queue.body, [
      brief,
      order.id,
      order.orderKey,
      sellerMember.identity?.legalName ?? "",
      sellerMember.identity?.contactEmail ?? "",
    ]);
    expectError(await moderator.request("GET", apiPath("order", { id: order.id })), 404);
    expectError(
      await moderator.request("GET", apiPath("fileDownload", { id: upload.finalFile.id })),
      404,
    );
    expectError(
      await moderator.request("GET", apiPath("filePreview", { id: upload.previewFile?.id ?? "" })),
      404,
    );
    expectError(
      await moderator.request("GET", apiPath("orderAgreementRecord", { id: order.id })),
      404,
    );
  });
});
