import assert from "node:assert/strict";
import type { Journey } from "../fixtures/journey.ts";
import { note } from "../fixtures/journey.ts";

/** Step 3: the seller resells the accepted artifact; Buyer 2 buys; the first buyer cannot resell. */
export const resale: Journey = {
  name: "3 resale of the commissioned artifact",
  async run(ctx) {
    const orderId = note(ctx.notes, "resaleOrder");
    const seller = await ctx.as("seller");
    await seller.goto(`/orders/${orderId}`);
    await seller.click("publish-resale");
    await seller.expectVisible("source-order");
    await seller.fill("product-title", "Fox in a red scarf (resale)");
    await seller.fill(
      "product-description",
      "The fox illustration from a commission, sold again with a non-exclusive licence.",
    );
    await seller.fill("product-price", "0.05");
    await seller.click("create-product");
    const productId = await seller.idFromUrl("/me/products/");
    await seller.click("finalize-product");
    await seller.expectVisible("publish-summary");
    await seller.click("publish-product");
    await seller.expectVisible("product-published");
    ctx.notes.set("resaleProduct", productId);

    const second = await ctx.as("buyer2");
    await second.goto(`/products/${productId}`);
    await second.expectVisible("product-preview");
    await second.click("buy-product");
    await second.expectVisible("checkout-summary");
    await second.click("confirm-purchase");
    await second.expectVisible("purchase-confirmed");
    assert.equal(
      await second.download("download-product"),
      note(ctx.notes, "resaleFinalHash"),
      "Buyer 2 received different bytes",
    );

    // The commissioning buyer holds a use licence only.
    const first = await ctx.as("buyer1");
    await first.goto(`/orders/${orderId}`);
    await first.expectVisible("settlement");
    await first.expectUnavailable("publish-resale");
    await first.goto(`/me/products/new?order=${orderId}`);
    await first.expectVisible("create-blocked");
  },
};
