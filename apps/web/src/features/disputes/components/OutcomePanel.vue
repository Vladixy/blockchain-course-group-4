<script setup lang="ts">
import { computed } from "vue";
import { OUTCOME_LABELS } from "@group4/shared";
import type { DisputeDto } from "@group4/shared";
import { formatTime } from "@/shared/format";
import { EthAmount, HashValue, KeyValueList, UiPanel } from "@/shared/ui";
import { arbitratorName } from "../model/arbitrators";
import { allocationOf } from "../model/resolution";

const props = defineProps<{ dispute: DisputeDto; outcome: NonNullable<DisputeDto["outcome"]> }>();

const allocation = computed(() =>
  allocationOf(BigInt(props.dispute.priceWei), BigInt(props.outcome.buyerRefundWei)),
);
const depositTo = computed(() =>
  props.outcome.outcome === "ARBITRATED"
    ? `the arbitrator, ${arbitratorName(props.dispute.arbitrator)}`
    : "the buyer",
);
</script>

<template>
  <UiPanel
    label="Outcome"
    hint="Settlement creates withdrawal credit. Each recipient moves it to their wallet from the balance page."
    data-testid="dispute-outcome"
  >
    <KeyValueList>
      <dt>Outcome</dt>
      <dd class="strong" data-testid="dispute-outcome-label">
        {{ OUTCOME_LABELS[outcome.outcome] }}
      </dd>
      <dt>Settled</dt>
      <dd>{{ formatTime(outcome.settledAt) }}</dd>
      <dt>Refund to the buyer</dt>
      <dd><EthAmount :wei="allocation.buyerRefundWei" strong /></dd>
      <dt>Credit to the seller</dt>
      <dd>
        <EthAmount :wei="allocation.sellerNetWei" strong /> (gross
        <EthAmount :wei="allocation.sellerGrossWei" />, platform fee
        <EthAmount :wei="allocation.feeWei" />)
      </dd>
      <dt>Licence</dt>
      <dd data-testid="dispute-outcome-licence">
        {{ outcome.licenceGranted ? "Granted to the buyer" : "Not granted" }}
      </dd>
      <dt>Dispute deposit</dt>
      <dd><EthAmount :wei="dispute.depositWei" /> credited to {{ depositTo }}</dd>
      <template v-if="outcome.resolutionHash">
        <dt>Resolution hash</dt>
        <dd><HashValue :value="outcome.resolutionHash" /></dd>
      </template>
    </KeyValueList>
    <template v-if="outcome.reason">
      <h3 class="sub">Reasoning of the arbitrator</h3>
      <p class="reason">{{ outcome.reason }}</p>
    </template>
  </UiPanel>
</template>

<style scoped>
.sub {
  margin: var(--space-6) 0 var(--space-2);
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
  color: var(--color-text-muted);
}

.reason {
  white-space: pre-wrap;
  max-width: var(--measure);
  margin: 0;
}
</style>
