import { computed } from "vue";
import type { DisputeDto } from "@group4/shared";
import { session } from "@/features/auth";
import { chainClock } from "@/shared/chain";
import { attentionList } from "@/shared/composables";
import { disputesApi } from "../api/disputes-api";

// arbitrator decides in time, buyer is refunded after; evidence is optional
export function disputeStep(dispute: DisputeDto, clockTime: number): string | null {
  if (dispute.status !== "ACTIVE" || dispute.outcome !== null) return null;
  if (dispute.arbitrationDeadline === null) return null;
  const timely = Math.max(dispute.chainTime, clockTime) <= dispute.arbitrationDeadline;
  if (dispute.role === "ARBITRATOR" && timely) return "Decide the case";
  if (dispute.role === "BUYER" && !timely) return "Claim the timeout refund";
  return null;
}

// someone else's move
export function disputeWaiting(dispute: DisputeDto, clockTime: number): string | null {
  if (dispute.status !== "ACTIVE" || dispute.outcome !== null) return null;
  if (dispute.arbitrationDeadline === null || disputeStep(dispute, clockTime) !== null) return null;
  const timely = Math.max(dispute.chainTime, clockTime) <= dispute.arbitrationDeadline;
  return timely
    ? "Waiting for the arbitrator to decide"
    : "Deadline passed; the buyer can claim a refund";
}

const list = attentionList(() =>
  session.value === null ? null : disputesApi.list("active").then((page) => page.items),
);

export const refreshDisputeAttention = list.refresh;
export const noteDisputes = list.note;

export const disputesNeedingAction = computed(
  () =>
    list.items.value.filter((dispute) => disputeStep(dispute, chainClock.value.time) !== null)
      .length,
);
