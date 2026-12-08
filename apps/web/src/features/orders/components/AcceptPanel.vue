<script setup lang="ts">
import { computed } from "vue";
import { feeOf, LICENCE_MODE_LABELS } from "@group4/shared";
import type { OrderDto } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { useTransaction } from "@/shared/chain";
import { useRunning } from "@/shared/composables";
import {
  AppButton,
  DeadlineCountdown,
  EthAmount,
  InfoTip,
  KeyValueList,
  TransactionProgress,
  UiPanel,
} from "@/shared/ui";
import { acceptDeliveryTx } from "../chain/order-chain";
import type { ActionMap } from "../model/order-actions";

const props = defineProps<{
  order: OrderDto;
  actions: ActionMap;
  primary: boolean;
  // awaited: busy until the page shows the result
  onMined?: (blockNumber: number) => unknown;
}>();
const tx = useTransaction();
const { running, run } = useRunning<"ACCEPT_DELIVERY">();

const accept = computed(() => props.actions.ACCEPT_DELIVERY);
const price = computed(() => BigInt(props.order.chain?.priceWei ?? "0"));
const fee = computed(() => feeOf(price.value));

function acceptDelivery(): void {
  void run("ACCEPT_DELIVERY", async () => {
    const mined = await tx.run(acceptDeliveryTx(props.order, currentWallet.value));
    if (mined !== null) await props.onMined?.(mined.blockNumber);
  });
}
</script>

<template>
  <UiPanel v-if="accept && order.chain" label="Accept the delivery">
    <p>Accepting settles the order now. It cannot be undone, and you can no longer open a dispute.</p>
    <KeyValueList>
      <dt>Released to the seller</dt>
      <dd><EthAmount :wei="price - fee" strong /></dd>
      <dt>Platform fee</dt>
      <dd><EthAmount :wei="fee" strong /></dd>
      <dt>Refund to you</dt>
      <dd><EthAmount :wei="0n" strong /></dd>
      <dt>Your licence</dt>
      <dd>
        {{ LICENCE_MODE_LABELS[order.licenceMode] }}, recorded on-chain. The clean file becomes downloadable.
      </dd>
      <dt v-if="order.chain.reviewDeadline">
        Review deadline
        <InfoTip
          label="About the review deadline"
          text="If you do nothing, anyone can settle the order the same way once the review deadline has passed."
        />
      </dt>
      <dd v-if="order.chain.reviewDeadline">
        <DeadlineCountdown :deadline="order.chain.reviewDeadline" />
      </dd>
    </KeyValueList>
    <AppButton
      class="gap"
      :kind="primary ? 'primary' : 'secondary'"
      :busy="running !== null"
      :disabled="!accept.enabled"
      :reason="accept.reason"
      data-testid="accept-delivery"
      @click="acceptDelivery"
    >
      Accept and release payment
    </AppButton>
    <TransactionProgress class="gap" :state="tx.state.value" :busy="running !== null" />
  </UiPanel>
</template>

<style scoped>
/* panel flows by margins, not gap */
.gap {
  margin-top: var(--space-4);
}
</style>
