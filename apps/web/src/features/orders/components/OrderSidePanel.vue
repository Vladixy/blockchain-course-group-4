<script setup lang="ts">
import { computed } from "vue";
import { disputeDepositOf, feeOf, LICENCE_MODE_LABELS } from "@group4/shared";
import type { OrderDto } from "@group4/shared";
import { formatTime } from "@/shared/format";
import {
  AppButton,
  DeadlineCountdown,
  EthAmount,
  InfoTip,
  KeyValueList,
  StateTag,
  UiPanel,
} from "@/shared/ui";
import { nextDeadline, priceOf, turnOf } from "../model/order-actions";
import OrderTimeline from "./OrderTimeline.vue";

const props = defineProps<{ order: OrderDto; time: number; displayState: string }>();

const ROLE_WORDS = {
  BUYER: "the buyer",
  SELLER: "the seller",
  ARBITRATOR: "the arbitrator",
} as const;
const price = computed(() => priceOf(props.order));
const deadline = computed(() => nextDeadline(props.order, props.time));
// state is shared, the turn is per role
const turn = computed(() => turnOf(props.order, props.time));
const fee = computed(() => (price.value === null ? null : feeOf(BigInt(price.value))));
const deposit = computed(() => (price.value === null ? null : disputeDepositOf(BigInt(price.value))));
const bothSigned = computed(
  () =>
    props.order.chain !== null ||
    (props.order.offer?.signed.buyer === true && props.order.offer.signed.seller)
);
</script>

<template>
  <UiPanel label="State" data-testid="order-side">
    <p class="state">
      <span data-testid="order-state" :data-state="displayState"><StateTag :state="displayState" /></span>
    </p>
    <p
      v-if="turn"
      class="turn"
      :class="{ 'turn--mine': turn.mine }"
      data-testid="order-turn"
      :data-mine="turn.mine"
    >
      {{ turn.mine ? `Your turn: ${turn.text.toLowerCase()}` : turn.text }}
    </p>
    <p class="muted" data-testid="order-role">You are {{ ROLE_WORDS[order.role] }}.</p>
    <p v-if="deadline" class="deadline" data-testid="order-next-deadline">
      <DeadlineCountdown v-if="deadline.chainTime" :deadline="deadline.at" :label="deadline.label" />
      <template v-else>{{ deadline.label }} {{ formatTime(deadline.at) }}</template>
    </p>
  </UiPanel>

  <UiPanel label="Amounts">
    <KeyValueList>
      <dt>Licence</dt>
      <dd>{{ LICENCE_MODE_LABELS[order.licenceMode] }}</dd>
      <dt>Price</dt>
      <dd><EthAmount :wei="price" strong /></dd>
      <template v-if="order.chain === null || order.chain.outcome === null">
        <dt>
          Platform fee
          <InfoTip label="About the platform fee" text="Taken from the seller's share." />
        </dt>
        <dd><EthAmount :wei="fee" /></dd>
        <dt>
          Dispute deposit
          <InfoTip label="About the dispute deposit" text="Paid only if the buyer opens a dispute." />
        </dt>
        <dd><EthAmount :wei="deposit" /></dd>
      </template>
      <template v-else>
        <dt>Buyer refund</dt>
        <dd><EthAmount :wei="order.chain.buyerRefundWei" /></dd>
        <dt>Seller credit</dt>
        <dd><EthAmount :wei="order.chain.sellerCreditWei" /></dd>
        <dt>Platform fee</dt>
        <dd><EthAmount :wei="order.chain.feeWei" /></dd>
        <template v-if="order.chain.depositWei !== null && order.chain.depositWei !== '0'">
          <dt>Dispute deposit</dt>
          <dd><EthAmount :wei="order.chain.depositWei" /></dd>
        </template>
      </template>
    </KeyValueList>
    <p v-if="bothSigned && order.role !== 'ARBITRATOR'" class="links">
      <AppButton
        kind="text"
        :to="{ name: 'agreement-record', params: { id: order.id } }"
        data-testid="agreement-record-link"
        >agreement record</AppButton
      >
    </p>
  </UiPanel>

  <UiPanel label="Timeline">
    <OrderTimeline :order="order" />
  </UiPanel>
</template>

<style scoped>
.state {
  margin-bottom: var(--space-2);
}

.turn {
  margin: 0 0 var(--space-2);
  color: var(--color-text-muted);
}

.turn--mine {
  color: var(--color-warn);
  font-weight: var(--weight-medium);
}

.deadline {
  margin: var(--space-2) 0 0;
}

.links {
  margin: var(--space-4) 0 0;
}
</style>
