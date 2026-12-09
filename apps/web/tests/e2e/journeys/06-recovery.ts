import assert from "node:assert/strict";
import type { Journey } from "../fixtures/journey.ts";
import { note } from "../fixtures/journey.ts";

/** Step 6: an API restart keeps everything; a reset ends sessions and forgets the old deployment. */
export const recovery: Journey = {
  name: "6 API restart and demo reset",
  async run(ctx) {
    const orderId = note(ctx.notes, "resaleOrder");
    const buyer = await ctx.as("buyer1");

    await ctx.stack.stopServer();
    await ctx.stack.startServer();
    await buyer.goto(`/orders/${orderId}`);
    await buyer.expectData("order-state", "state", /^SETTLED$/);
    assert.equal(
      await buyer.status(`/api/v1/orders/${orderId}`),
      200,
      "the session did not survive an API restart",
    );

    await ctx.stack.stopServer();
    ctx.stack.reset();
    await ctx.stack.startServer();
    // The old cookie names a session of a deployment that no longer exists.
    assert.equal(
      await buyer.status("/api/v1/auth/session"),
      401,
      "the old session still works after the reset",
    );
    await buyer.login();
    assert.equal(
      await buyer.status(`/api/v1/orders/${orderId}`),
      404,
      "an order of the old deployment is still served",
    );
    await buyer.goto("/orders");
    await buyer.expectAbsent("order-row");
  },
};
