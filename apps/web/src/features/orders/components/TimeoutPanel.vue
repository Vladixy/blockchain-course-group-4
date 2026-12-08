<script setup lang="ts">
import { computed } from "vue";
import type { OrderDto } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { useTransaction } from "@/shared/chain";
import { useRunning } from "@/shared/composables";
import {
  ActionRow,
  AppButton,
  DeadlineCountdown,
  EthAmount,
  TransactionProgress,
  UiPanel,
} from "@/shared/ui";
import { claimNonDeliveryTx, settleAfterReviewTx } from "../chain/order-chain";
import type { ActionMap } from "../model/order-actions";

const props = defineProps<{
  order: OrderDto;
  actions: ActionMap;
  primary: "CLAIM_NON_DELIVERY" | "SETTLE_AFTER_REVIEW" | null;
  // awaited: busy until the page shows the result
  onMined?: (blockNumber: number) => unknown;
}>();
const tx = useTransaction();
const { running, run } = useRunning<"CLAIM_NON_DELIVERY" | "SETTLE_AFTER_REVIEW">();

const claim = computed(() => props.actions.CLAIM_NON_DELIVERY);
const settle = computed(() => props.actions.SETTLE_AFTER_REVIEW);

function runClaim(): void {
  void run("CLAIM_NON_DELIVERY", async () => {
    const mined = await tx.run(claimNonDeliveryTx(props.order, currentWallet.value));
    if (mined !== null) await props.onMined?.(mined.blockNumber);
  });
}

function runSettle(): void {
  void run("SETTLE_AFTER_REVIEW", async () => {
    const mined = await tx.run(settleAfterReviewTx(props.order, currentWallet.value));
    if (mined !== null) await props.onMined?.(mined.blockNumber);
  });
}
</script>

<template>
  <UiPanel v-if="(claim || settle) && order.chain" label="After the deadline">
    <template v-if="claim">
      <p>
        After the delivery deadline anyone can trigger the refund: the buyer is credited the full
        <EthAmount :wei="order.chain.priceWei" />, no fee is taken, and no licence is granted.
      </p>
      <p>
        <DeadlineCountdown :deadline="order.chain.deliveryDeadline" label="Delivery deadline" />
      </p>
    </template>
    <template v-if="settle">
      <p>
        After the review deadline anyone can settle the order as accepted: the seller is paid and the buyer's
        licence is recorded.
      </p>
      <p v-if="order.chain.reviewDeadline">
        <DeadlineCountdown :deadline="order.chain.reviewDeadline" label="Review deadline" />
      </p>
    </template>
    <ActionRow>
      <AppButton
        v-if="claim"
        :kind="primary === 'CLAIM_NON_DELIVERY' ? 'primary' : 'secondary'"
        :busy="running === 'CLAIM_NON_DELIVERY'"
        :disabled="!claim.enabled || running !== null"
        :reason="claim.reason"
        data-testid="claim-non-delivery"
        @click="runClaim"
      >
        Claim the non-delivery refund
      </AppButton>
      <AppButton
        v-if="settle"
        :kind="primary === 'SETTLE_AFTER_REVIEW' ? 'primary' : 'secondary'"
        :busy="running === 'SETTLE_AFTER_REVIEW'"
        :disabled="!settle.enabled || running !== null"
        :reason="settle.reason"
        data-testid="settle-after-review"
        @click="runSettle"
      >
        Settle after the review deadline
      </AppButton>
    </ActionRow>
    <TransactionProgress class="progress-gap" :state="tx.state.value" :busy="running !== null" />
  </UiPanel>
</template>

<style scoped>
/* panel flows by margins, not gap */
.progress-gap {
  margin-top: var(--space-4);
}
</style>
