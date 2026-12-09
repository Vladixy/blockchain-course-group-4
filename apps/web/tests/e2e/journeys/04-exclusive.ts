import type { Journey } from "../fixtures/journey.ts";
import { accept, deliver, fundedOrder } from "./steps.ts";

const TITLE = "Exclusive sample sold as a ready-made product";

/** Step 4: exclusive work cannot be resold; the same bytes as a ready product are hidden and reported. */
export const exclusive: Journey = {
  name: "4 exclusive commission and the hidden copy",
  async run(ctx) {
    const orderId = await fundedOrder(ctx, { mode: "EXCLUSIVE", price: "0.5" });
    const final = await deliver(ctx, orderId, "exclusive-sample");
    await accept(ctx, orderId);

    // The application refuses to prepare a commissioned product from an exclusive order.
    const seller = await ctx.as("seller");
    await seller.goto(`/orders/${orderId}`);
    await seller.expectVisible("settlement");
    await seller.expectUnavailable("publish-resale");
    await seller.goto(`/me/products/new?order=${orderId}`);
    await seller.expectVisible("create-blocked");

    // The contract cannot know that a ready-made product carries the same bytes; it accepts it.
    await seller.goto("/me/products/new");
    await seller.fill("product-title", TITLE);
    await seller.fill(
      "product-description",
      "The same file as the exclusive commission, offered again.",
    );
    await seller.fill("product-price", "0.05");
    await seller.click("create-product");
    const productId = await seller.idFromUrl("/me/products/");
    await seller.attach("artifact-final", final.path);
    await seller.attach("artifact-preview", final.path);
    await seller.click("upload-artifacts");
    await seller.expectData("artifact-hash-result", "match", /^true$/);
    await seller.click("finalize-product");
    await seller.expectVisible("publish-summary");
    await seller.click("publish-product");

    // The indexer recognises the exclusive file, hides the product, and reports it.
    await seller.expectText("my-product-state", /hidden/i);
    ctx.notes.set("hiddenProduct", productId);
    const visitor = await ctx.as("buyer2");
    await visitor.goto("/products");
    // The page searches by itself once typing pauses; the empty line shows that it has.
    await visitor.fill("product-search", TITLE);
    await visitor.expectText("product-empty", /No products found/);
    await visitor.expectAbsent("product-card");
    const moderator = await ctx.as("admin");
    await moderator.goto("/moderation/reports");
    await moderator.expectText("reports-table", new RegExp(TITLE));
    // The report was filed by the indexer, not by a member.
    await moderator.page.locator('[data-testid^="report-automatic-"]').first().waitFor();
  },
};
