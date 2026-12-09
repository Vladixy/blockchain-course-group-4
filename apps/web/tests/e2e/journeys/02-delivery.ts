import assert from "node:assert/strict";
import type { Journey } from "../fixtures/journey.ts";
import { note } from "../fixtures/journey.ts";
import { accept, deliver, withdraw } from "./steps.ts";

/** Step 2: delivery, preview-only before settlement, acceptance, hash check, withdrawals, record. */
export const delivery: Journey = {
  name: "2 delivery, acceptance, withdrawals and agreement record",
  async run(ctx) {
    const orderId = note(ctx.notes, "resaleOrder");
    const final = await deliver(ctx, orderId, "commission-final");
    ctx.notes.set("resaleFinalHash", final.sha256);
    ctx.notes.set("resaleFinalPath", final.path);

    // Before settlement the buyer has the watermarked preview and no way to the clean file.
    const buyer = await ctx.as("buyer1");
    await buyer.goto(`/orders/${orderId}`);
    await buyer.expectVisible("delivery-preview");
    await buyer.expectUnavailable("download-final");

    await accept(ctx, orderId);
    await buyer.expectData("settlement-outcome", "outcome", /ACCEPT|SETTLED|RELEASE/i);
    await buyer.expectData("licence-granted", "granted", /^true$/);
    assert.equal(
      await buyer.download("download-final"),
      final.sha256,
      "the downloaded file is not the delivered file",
    );
    await buyer.attach("verify-file", final.path);
    await buyer.expectData("verify-result", "result", /^match$/);

    await withdraw(ctx, "seller");
    await withdraw(ctx, "admin");

    await buyer.goto(`/orders/${orderId}`);
    await buyer.click("agreement-record-link");
    await buyer.expectVisible("record");
    await buyer.click("verify-chain-run");
    await buyer.expectData("verify-summary", "result", /^match$/);
  },
};
