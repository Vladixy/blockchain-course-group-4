<script setup lang="ts">
import { computed } from "vue";
import { OUTCOME_LABELS } from "@group4/shared";
import type { OrderDto } from "@group4/shared";
import { useChainClock } from "@/shared/chain";
import {
  AppButton,
  DeadlineCountdown,
  EthAmount,
  HashValue,
  KeyValueList,
  StateTag,
  UiPanel,
} from "@/shared/ui";
import { arbitratorName } from "../model/arbitrators";
import { findAction, liveActionStates } from "../model/live-actions";
import ClaimTimeoutAction from "./ClaimTimeoutAction.vue";
import OpenDisputeForm from "./OpenDisputeForm.vue";

const props = defineProps<{ order: OrderDto }>();
const emit = defineEmits<{ changed: [] }>();

const clock = useChainClock();
const actions = computed(() => liveActionStates(props.order, clock.value.time));
const openAction = computed(() => findAction(actions.value, "OPEN_DISPUTE"));
const timeoutAction = computed(() => findAction(actions.value, "CLAIM_ARBITRATION_TIMEOUT"));

const chain = computed(() => props.order.chain);
const caseExists = computed(
  () => props.order.dispute !== null && props.order.dispute.status !== "DRAFT",
);
const canOpen = computed(
  () =>
    chain.value?.state === "SUBMITTED" && props.order.role === "BUYER" && openAction.value !== null,
);
const wasDisputed = computed(
  () =>
    chain.value?.state === "DISPUTED" ||
    caseExists.value ||
    chain.value?.outcome === "ARBITRATED" ||
    chain.value?.outcome === "ARBITRATION_TIMEOUT",
);
const isParty = computed(() => props.order.role === "BUYER" || props.order.role === "SELLER");
const shownState = computed(() =>
  caseExists.value && props.order.dispute !== null
    ? props.order.dispute.status
    : (chain.value?.state ?? ""),
);

const depositNote = computed(() => {
  const recipient = chain.value?.depositRecipient;
  if (recipient === null || recipient === undefined)
    return "Held by the contract until the dispute ends";
  if (recipient === props.order.buyerWallet) return "Returned to the buyer";
  return `Paid to the arbitrator, ${arbitratorName(recipient)}`;
});
</script>

<template>
  <UiPanel label="Dispute" data-testid="dispute-panel">
    <template v-if="wasDisputed" #actions>
      <AppButton
        v-if="order.dispute && caseExists"
        kind="text"
        :to="{ name: 'dispute', params: { id: order.dispute.id } }"
        data-testid="dispute-link"
      >
        case file
      </AppButton>
    </template>

    <OpenDisputeForm
      v-if="canOpen && openAction"
      :order="order"
      :action="openAction"
      @changed="emit('changed')"
    />

    <div v-else-if="wasDisputed && chain" class="case">
      <p><StateTag :state="shownState" data-testid="dispute-state" /></p>
      <KeyValueList>
        <dt>Arbitrator</dt>
        <dd>{{ arbitratorName(chain.arbitrator) }} <HashValue :value="chain.arbitrator" /></dd>
        <dt>Dispute deposit</dt>
        <dd><EthAmount :wei="chain.depositWei" /> · {{ depositNote }}</dd>
        <template v-if="chain.state === 'DISPUTED' && chain.arbitrationDeadline !== null">
          <dt>Arbitration deadline</dt>
          <dd>
            <DeadlineCountdown
              :deadline="chain.arbitrationDeadline"
              data-testid="arbitration-deadline"
            />
          </dd>
        </template>
        <template v-if="chain.state === 'SETTLED' && chain.outcome">
          <dt>Outcome</dt>
          <dd data-testid="dispute-outcome">{{ OUTCOME_LABELS[chain.outcome] }}</dd>
          <dt>Refund to the buyer</dt>
          <dd><EthAmount :wei="chain.buyerRefundWei" /></dd>
          <dt>Credit to the seller</dt>
          <dd>
            <EthAmount :wei="chain.sellerCreditWei" /> after the platform fee of
            <EthAmount :wei="chain.feeWei" />
          </dd>
          <dt>Licence</dt>
          <dd>{{ chain.licenceGranted ? "Granted to the buyer" : "Not granted" }}</dd>
        </template>
      </KeyValueList>

      <ClaimTimeoutAction
        v-if="chain.state === 'DISPUTED' && isParty && timeoutAction"
        :order-id="order.id"
        :order-key="order.orderKey"
        :action="timeoutAction"
        @changed="emit('changed')"
      />
    </div>
  </UiPanel>
</template>

<style scoped>
.case {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.case p {
  margin: 0;
}
</style>
