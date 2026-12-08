import { orderActionStates } from "@group4/shared";
import type { OrderAction, OrderActionState, OrderDto } from "@group4/shared";

// api only knows indexed time
export function liveActionStates(order: OrderDto, chainTime: number): OrderActionState[] {
  const chain = order.chain;
  return orderActionStates({
    role: order.role,
    agreementState: order.agreementState,
    signed: order.offer?.signed ?? { buyer: false, seller: false },
    fundingExpiry: order.offer === null ? null : Number(order.offer.terms.fundingExpiry),
    licenceMode: order.licenceMode,
    chain:
      chain === null
        ? null
        : {
            state: chain.state,
            deliveryDeadline: chain.deliveryDeadline,
            reviewDeadline: chain.reviewDeadline,
            arbitrationDeadline: chain.arbitrationDeadline,
            licenceGranted: chain.licenceGranted,
            productPublished: chain.productPublished,
          },
    hasReview: order.hasReview,
    // server time until first block
    chainTime: chainTime > 0 ? chainTime : order.chainTime,
  });
}

export function findAction(
  states: OrderActionState[],
  action: OrderAction,
): OrderActionState | null {
  return states.find((state) => state.action === action) ?? null;
}
