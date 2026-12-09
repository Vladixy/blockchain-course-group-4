import assert from "node:assert/strict";
import type { Journey, JourneyContext } from "../fixtures/journey.ts";
import { pngFile } from "../fixtures/files.ts";
import { deliver, fundedOrder, withdraw } from "./steps.ts";

const SELLER_LEGAL_NAME = "Māra Ozola";
const SHORT = ["5", "60"] as const;

/** The seller records a hash on chain without giving the server the file. */
async function submitHashOnly(ctx: JourneyContext, orderId: string): Promise<void> {
  const seller = await ctx.as("seller");
  await seller.goto(`/orders/${orderId}`);
  await seller.click("hash-only-open");
  await seller.attach("hash-only-file", pngFile("never-uploaded").path);
  await seller.click("submit-hash-only");
  await seller.expectData("order-state", "state", /^SUBMITTED$/);
}

async function openDispute(ctx: JourneyContext, orderId: string): Promise<string> {
  const buyer = await ctx.as("buyer1");
  await buyer.goto(`/orders/${orderId}`);
  await buyer.expectVisible("file-missing");
  await buyer.click("open-dispute");
  await buyer.fill("dispute-reason", "The seller recorded a hash but never uploaded the file.");
  await buyer.expectText("dispute-deposit", /0\.001/);
  await buyer.click("confirm-open-dispute");
  await buyer.expectData("order-state", "state", /^DISPUTED$/);
  await buyer.click("dispute-link");
  return buyer.idFromUrl("/disputes/");
}

async function recordText(ctx: JourneyContext, orderId: string): Promise<string> {
  const buyer = await ctx.as("buyer1");
  await buyer.goto(`/orders/${orderId}/agreement-record`);
  await buyer.expectVisible("record");
  return buyer.text("record");
}

/** Step 5: both timeouts, a resolved dispute, and the arbitration fallback. */
export const disputes: Journey = {
  name: "5 timeouts, dispute and arbitration fallback",
  async run(ctx) {
    const buyer = await ctx.as("buyer1");
    const seller = await ctx.as("seller");

    ctx.log("non-delivery refund");
    const late = await fundedOrder(ctx, { delivery: [...SHORT] });
    ctx.stack.advanceTime("10m");
    await buyer.goto(`/orders/${late}`);
    await buyer.click("claim-non-delivery");
    await buyer.expectData("order-state", "state", /^SETTLED$/);
    await buyer.expectData("licence-granted", "granted", /^false$/);
    await withdraw(ctx, "buyer1");

    ctx.log("settlement after the review window");
    const silent = await fundedOrder(ctx, { review: [...SHORT] });
    await deliver(ctx, silent, "unreviewed");
    ctx.stack.advanceTime("10m");
    await seller.goto(`/orders/${silent}`);
    await seller.click("settle-after-review");
    await seller.expectData("order-state", "state", /^SETTLED$/);
    await seller.expectData("licence-granted", "granted", /^true$/);

    ctx.log("dispute resolved by the named arbitrator");
    const disputed = await fundedOrder(ctx, { arbitrator: "arbitrator" });
    await submitHashOnly(ctx, disputed);
    assert.ok(
      !(await recordText(ctx, disputed)).includes(SELLER_LEGAL_NAME),
      "the seller's legal name is shown before any dispute",
    );
    const disputeId = await openDispute(ctx, disputed);
    assert.ok(
      (await recordText(ctx, disputed)).includes(SELLER_LEGAL_NAME),
      "the seller's legal name is not released by the dispute",
    );

    const other = await ctx.as("admin");
    assert.equal(
      await other.status(`/api/v1/disputes/${disputeId}`),
      404,
      "the other arbitrator can read the case",
    );
    await other.goto(`/disputes/${disputeId}`);
    await other.expectVisible("dispute-not-found");

    const arbitrator = await ctx.as("arbitrator");
    await arbitrator.goto(`/disputes/${disputeId}`);
    await arbitrator.select("resolution-split", "PARTIAL");
    await arbitrator.fill("resolution-refund", "0.15");
    await arbitrator.select("resolution-licence", "WITHHOLD");
    await arbitrator.fill(
      "resolution-reason",
      "No file was delivered; the seller keeps a part for the sketches shown in evidence.",
    );
    await arbitrator.click("review-resolution");
    await arbitrator.expectText("summary-refund", /0\.15/);
    await arbitrator.click("sign-resolution");
    await arbitrator.expectVisible("dispute-outcome-label");
    await arbitrator.expectText("dispute-outcome-licence", /no|not|withh/i);
    await arbitrator.goto("/me/balance");
    await arbitrator.expectText("balance-credit", /0\.001/);
    await withdraw(ctx, "arbitrator");
    await buyer.goto(`/orders/${disputed}`);
    await buyer.expectData("order-state", "state", /^SETTLED$/);
    await buyer.expectData("licence-granted", "granted", /^false$/);

    ctx.log("arbitration fallback");
    const ignored = await fundedOrder(ctx, { arbitrator: "arbitrator", arbitration: [...SHORT] });
    await submitHashOnly(ctx, ignored);
    await openDispute(ctx, ignored);
    ctx.stack.advanceTime("10m");
    await buyer.goto(`/orders/${ignored}`);
    await buyer.click("claim-arbitration-timeout");
    await buyer.expectData("order-state", "state", /^SETTLED$/);
    // Price and deposit both return: 0.2 + 0.001, on top of the 0.15 refunded by the resolution.
    await buyer.goto("/me/balance");
    await buyer.expectText("balance-credit", /0\.351/);
    await withdraw(ctx, "buyer1");
  },
};
