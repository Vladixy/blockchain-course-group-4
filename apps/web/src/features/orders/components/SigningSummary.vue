<script setup lang="ts">
import { computed } from "vue";
import { LICENCE_MODE_LABELS, templateForMode } from "@group4/shared";
import type { OrderDto, SigningPayloadDto } from "@group4/shared";
import { formatDuration, formatPercentBps, formatTime } from "@/shared/format";
import { DeadlineCountdown, EthAmount, HashValue, InfoTip, KeyValueList, UiPanel } from "@/shared/ui";
import { ownDetailsOf } from "../model/verify-signing-payload";

// other party's details only as hash
const props = defineProps<{ order: OrderDto; payload: SigningPayloadDto }>();

const terms = computed(() => props.payload.typedData.message);
const summary = computed(() => props.payload.summary);
const template = computed(() => templateForMode(summary.value.licenceMode));
const ownDetails = computed(() => ownDetailsOf(props.payload));
const isBuyer = computed(() => props.order.role === "BUYER");
const ownHash = computed(() =>
  isBuyer.value ? props.payload.buyerDetailsHash : props.payload.sellerDetailsHash
);
const otherHash = computed(() =>
  isBuyer.value ? props.payload.sellerDetailsHash : props.payload.buyerDetailsHash
);
const signed = computed(() => ({
  buyer: props.payload.signatures.buyer !== null,
  seller: props.payload.signatures.seller !== null,
}));
</script>

<template>
  <UiPanel label="Signing and payment summary" data-testid="signing-summary">
    <KeyValueList>
      <dt>Buyer</dt>
      <dd>
        {{ order.buyerName }} <HashValue :value="terms.buyer" />
        <span class="muted"> · {{ signed.buyer ? "signed" : "not signed" }}</span>
      </dd>
      <dt>Seller</dt>
      <dd>
        {{ order.sellerName }} <HashValue :value="terms.seller" />
        <span class="muted"> · {{ signed.seller ? "signed" : "not signed" }}</span>
      </dd>

      <dt>Price paid into escrow</dt>
      <dd data-testid="summary-price"><EthAmount :wei="summary.priceWei" strong /></dd>
      <dt>
        Platform fee
        <InfoTip
          label="About the platform fee"
          :text="`${formatPercentBps(terms.feeBps)} of the seller's share. None is taken on a full refund.`"
        />
      </dt>
      <dd><EthAmount :wei="summary.feeWei" strong /></dd>
      <dt>Seller receives on acceptance</dt>
      <dd><EthAmount :wei="summary.sellerNetWei" strong /></dd>
      <dt>
        Dispute deposit
        <InfoTip
          label="About the dispute deposit"
          text="Paid by the buyer only when opening a dispute. It goes to the arbitrator for any timely decision."
        />
      </dt>
      <dd><EthAmount :wei="summary.disputeDepositWei" strong /></dd>

      <dt>Licence</dt>
      <dd>
        {{ LICENCE_MODE_LABELS[summary.licenceMode] }} · template version {{ template.version }}
        <HashValue :value="summary.licenceTemplateHash" />
      </dd>
      <dt>Arbitrator</dt>
      <dd data-testid="summary-arbitrator">
        {{ summary.arbitratorName }} <HashValue :value="summary.arbitrator" />
      </dd>

      <dt>Offer made</dt>
      <dd>{{ formatTime(Number(terms.offerCreatedAt)) }} <span class="muted">(chain time)</span></dd>
      <dt>Funding expires</dt>
      <dd data-testid="summary-funding-expiry">
        <DeadlineCountdown :deadline="Number(terms.fundingExpiry)" />
      </dd>
      <dt>Delivery deadline</dt>
      <dd>{{ formatDuration(Number(terms.deliveryDuration)) }} after funding</dd>
      <dt>Review window</dt>
      <dd>{{ formatDuration(Number(terms.reviewDuration)) }} after delivery</dd>
      <dt>Arbitration window</dt>
      <dd>{{ formatDuration(Number(terms.arbitrationDuration)) }} after a dispute is opened</dd>
      <dt>If arbitration times out</dt>
      <dd>{{ summary.fallback }}</dd>

      <dt>Your declared details</dt>
      <dd>
        <span v-for="entry in ownDetails" :key="entry.label" class="detail-line"
          >{{ entry.label }}: {{ entry.value }}</span
        >
        <span class="detail-line">Hash <HashValue :value="ownHash" /></span>
      </dd>
      <dt>{{ isBuyer ? "Seller's" : "Buyer's" }} details</dt>
      <dd>
        <span class="detail-line">Sealed. Hash <HashValue :value="otherHash" /></span>
        <span class="detail-line muted">{{ summary.sealedNotice }}</span>
      </dd>

      <dt>Brief hash</dt>
      <dd><HashValue :value="payload.briefHash" /></dd>
      <dt>Party details hash</dt>
      <dd><HashValue :value="payload.partyDetailsHash" /></dd>
      <dt>Offer hash (signed)</dt>
      <dd><HashValue :value="payload.offerHash" /></dd>
    </KeyValueList>

    <details class="template">
      <summary>Read the full licence text</summary>
      <pre class="template__text" data-testid="licence-text">{{ template.text }}</pre>
    </details>
  </UiPanel>
</template>

<style scoped>
.detail-line {
  display: block;
}

.template {
  margin-top: var(--space-4);
}

.template summary {
  cursor: pointer;
  color: var(--color-text-strong);
}

.template__text {
  margin: var(--space-3) 0 0;
  max-width: var(--measure);
  white-space: pre-wrap;
}
</style>
