<script setup lang="ts">
import { computed } from "vue";
import { LICENCE_MODE_LABELS } from "@group4/shared";
import type { DisputeDto, OrderDto } from "@group4/shared";
import { formatDuration, formatTime } from "@/shared/format";
import {
  AppButton,
  EthAmount,
  HashValue,
  InfoTip,
  KeyValueList,
  NoticeBox,
  UiPanel,
} from "@/shared/ui";
import { arbitratorName } from "../model/arbitrators";

const props = defineProps<{ dispute: DisputeDto; order: OrderDto | null }>();
const terms = computed(() => props.order?.offer?.terms ?? null);
</script>

<template>
  <UiPanel label="Agreed terms" data-testid="case-terms">
    <template v-if="order" #actions>
      <AppButton
        kind="text"
        :to="{ name: 'order', params: { id: order.id } }"
        data-testid="case-order-link"
        >order</AppButton
      >
    </template>
    <KeyValueList>
      <dt>Buyer</dt>
      <dd>
        <span v-if="order">{{ `${order.buyerName} ` }}</span><HashValue
          :value="dispute.buyerWallet"
        />
      </dd>
      <dt>Seller</dt>
      <dd>
        <span v-if="order">{{ `${order.sellerName} ` }}</span><HashValue
          :value="dispute.sellerWallet"
        />
      </dd>
      <dt>Arbitrator</dt>
      <dd>{{ arbitratorName(dispute.arbitrator) }} <HashValue :value="dispute.arbitrator" /></dd>
      <dt>Price in escrow</dt>
      <dd><EthAmount :wei="dispute.priceWei" strong /></dd>
      <dt>Dispute deposit</dt>
      <dd>
        <EthAmount :wei="dispute.depositWei" />
        <InfoTip
          label="About the dispute deposit"
          text="Paid by the buyer. It goes to the arbitrator on a decision and back to the buyer on timeout."
        />
      </dd>
      <template v-if="order">
        <dt>Listing</dt>
        <dd>{{ order.listing?.title ?? "-" }}</dd>
        <dt>Licence mode</dt>
        <dd>{{ LICENCE_MODE_LABELS[order.licenceMode] }}</dd>
      </template>
      <template v-if="terms">
        <dt>Review window</dt>
        <dd>{{ formatDuration(Number(terms.reviewDuration)) }}</dd>
        <dt>Arbitration window</dt>
        <dd>{{ formatDuration(Number(terms.arbitrationDuration)) }}</dd>
      </template>
      <template v-if="order?.chain">
        <dt>Funded</dt>
        <dd>{{ formatTime(order.chain.fundedAt) }}</dd>
      </template>
      <dt>Order key</dt>
      <dd><HashValue :value="dispute.orderKey" /></dd>
    </KeyValueList>

    <template v-if="order">
      <h3 class="sub">Brief</h3>
      <p v-if="order.brief !== null" class="brief" data-testid="case-brief">{{ order.brief }}</p>
      <p v-else class="muted">Brief not stored: the order was funded outside the application.</p>
      <p v-if="order.briefHash" class="muted">Brief hash <HashValue :value="order.briefHash" /></p>
    </template>
    <NoticeBox v-else tone="neutral" title="Order detail closed">
      <p>The arbitrator reads the order, brief, and final file only while the dispute is active.</p>
    </NoticeBox>
  </UiPanel>
</template>

<style scoped>
.sub {
  margin: var(--space-6) 0 var(--space-2);
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
  color: var(--color-text-muted);
}

.brief {
  white-space: pre-wrap;
  max-width: var(--measure);
}
</style>
