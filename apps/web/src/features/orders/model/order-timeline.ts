import { OUTCOME_LABELS } from "@group4/shared";
import type { ChainEventRefDto, OrderDto } from "@group4/shared";
import { liveAgreementState, nextDeadline } from "./order-actions";
import type { NextDeadline } from "./order-actions";

export type StepStatus = "done" | "current" | "upcoming" | "stopped";

export interface TimelineStep {
  key: string;
  label: string;
  status: StepStatus;
  // e.g. who signed or how it settled
  note: string;
  // off-chain, iso string
  serverTime: string | null;
  event: ChainEventRefDto | null;
  // current step only
  deadline: NextDeadline | null;
}

function eventNamed(order: OrderDto, name: string): ChainEventRefDto | null {
  return order.events.find((event) => event.name === name) ?? null;
}

interface Draft {
  key: string;
  label: string;
  done: boolean;
  note?: string;
  serverTime?: string | null;
  event?: ChainEventRefDto | null;
}

// first step not done is current
export function buildTimeline(order: OrderDto, time: number): TimelineStep[] {
  const agreement = liveAgreementState(order, time);
  const chain = order.chain;
  const signed = order.offer?.signed ?? { buyer: false, seller: false };
  const funded = eventNamed(order, "OrderFunded");
  const submitted = eventNamed(order, "DeliverySubmitted");
  const disputed = eventNamed(order, "DisputeOpened");
  const settled = eventNamed(order, "OrderSettled");
  const invalidated = eventNamed(order, "OrderInvalidated");

  const signers = [signed.buyer ? "buyer" : "", signed.seller ? "seller" : ""].filter(
    (who) => who !== "",
  );
  const steps: Draft[] = [
    { key: "requested", label: "Request sent", done: true, serverTime: order.createdAt },
    {
      key: "offered",
      label: "Offer made",
      done: order.offer !== null,
      serverTime: order.offer?.createdAt ?? null,
    },
    {
      key: "signed",
      label: "Signed by both parties",
      done: chain !== null || (signed.buyer && signed.seller),
      note:
        chain === null && signers.length === 1 ? `Signed by the ${signers[0] ?? ""} so far` : "",
    },
    { key: "funded", label: "Funded", done: chain !== null, event: funded },
    {
      key: "submitted",
      label: "Delivery submitted",
      done: submitted !== null || (chain?.contentHash ?? null) !== null,
      event: submitted,
    },
  ];
  if (disputed !== null || chain?.state === "DISPUTED") {
    steps.push({ key: "disputed", label: "Dispute opened", done: true, event: disputed });
  }
  const outcome = chain?.outcome ?? null;
  steps.push({
    key: "settled",
    label: "Settled",
    done: chain?.state === "SETTLED",
    event: settled,
    note: outcome !== null && outcome !== "NONE" ? OUTCOME_LABELS[outcome] : "",
  });

  // ended before funding, stop there
  const stoppedBy: Record<string, { label: string; event: ChainEventRefDto | null }> = {
    REJECTED: { label: "Rejected by the seller", event: null },
    CANCELLED: {
      label: order.invalidated ? "Offer cancelled on-chain" : "Cancelled by the buyer",
      event: invalidated,
    },
    EXPIRED: {
      label: order.offer === null ? "Request expired" : "Offer expired unfunded",
      event: null,
    },
  };
  const stop = chain === null ? stoppedBy[agreement] : undefined;

  const deadline = nextDeadline(order, time);
  let currentFound = false;
  const result: TimelineStep[] = [];
  for (const step of steps) {
    let status: StepStatus = step.done ? "done" : "upcoming";
    if (!step.done && !currentFound) {
      currentFound = true;
      status = stop === undefined ? "current" : "stopped";
      if (stop !== undefined) {
        result.push({
          key: "stopped",
          label: stop.label,
          status,
          note: "",
          serverTime: null,
          event: stop.event,
          deadline: null,
        });
        break;
      }
    }
    result.push({
      key: step.key,
      label: step.label,
      status,
      note: step.note ?? "",
      serverTime: step.serverTime ?? null,
      event: step.event ?? null,
      deadline: status === "current" ? deadline : null,
    });
  }
  return result;
}
