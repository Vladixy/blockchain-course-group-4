<script setup lang="ts">
import { computed } from "vue";
import { LICENCE_MODE_LABELS, OUTCOME_LABELS } from "@group4/shared";
import type { OrderDto } from "@group4/shared";
import { formatTime } from "@/shared/format";
import {
  ActionRow,
  AppButton,
  EthAmount,
  HashValue,
  InfoTip,
  KeyValueList,
  NoticeBox,
  UiPanel,
} from "@/shared/ui";
import type { ActionMap } from "../model/order-actions";

const props = defineProps<{ order: OrderDto; actions: ActionMap }>();

const chain = computed(() => props.order.chain);
const outcome = computed(() => chain.value?.outcome ?? "NONE");
const depositToBuyer = computed(
  () => chain.value?.depositRecipient?.toLowerCase() === props.order.buyerWallet.toLowerCase(),
);
const ownCredit = computed(() => {
  const c = chain.value;
  if (c === null) return 0n;
  if (props.order.role === "SELLER") return BigInt(c.sellerCreditWei ?? "0");
  if (props.order.role === "BUYER")
    return (
      BigInt(c.buyerRefundWei ?? "0") + (depositToBuyer.value ? BigInt(c.depositWei ?? "0") : 0n)
    );
  return 0n;
});
const publish = computed(() => props.actions.PUBLISH_RESALE);
</script>

<template>
  <UiPanel v-if="chain" label="Settlement" data-testid="settlement">
    <p class="outcome" data-testid="settlement-outcome" :data-outcome="outcome">
      {{ OUTCOME_LABELS[outcome] }}
    </p>
    <KeyValueList>
      <dt>Settled</dt>
      <dd>{{ formatTime(chain.settledAt) }}</dd>
      <dt>Refund to the buyer</dt>
      <dd><EthAmount :wei="chain.buyerRefundWei" strong /></dd>
      <dt>Credit to the seller</dt>
      <dd><EthAmount :wei="chain.sellerCreditWei" strong /></dd>
      <dt>Platform fee</dt>
      <dd><EthAmount :wei="chain.feeWei" /></dd>
      <template v-if="chain.depositWei !== null && chain.depositWei !== '0'">
        <dt>Dispute deposit</dt>
        <dd>
          <EthAmount :wei="chain.depositWei" /> to
          <template v-if="depositToBuyer">the buyer</template>
          <template v-else-if="chain.depositRecipient"
            >the arbitrator <HashValue :value="chain.depositRecipient"
          /></template>
        </dd>
      </template>
      <dt>Licence</dt>
      <dd data-testid="licence-granted" :data-granted="String(chain.licenceGranted)">
        <template v-if="chain.licenceGranted"
          >Granted to the buyer: {{ LICENCE_MODE_LABELS[order.licenceMode] }}</template
        >
        <template v-else>Not granted. The buyer has no licence to use the work.</template>
      </dd>
    </KeyValueList>

    <NoticeBox v-if="ownCredit > 0n" tone="ok" title="You have credit from this order" class="gap">
      <p>
        <EthAmount :wei="ownCredit" strong /> is credited to you on the contract until you withdraw
        it.
      </p>
    </NoticeBox>

    <ActionRow class="gap">
      <AppButton
        v-if="ownCredit > 0n"
        kind="text"
        :to="{ name: 'balance' }"
        data-testid="withdraw-link"
        >withdraw your balance</AppButton
      >
      <AppButton
        v-if="order.role !== 'ARBITRATOR'"
        kind="text"
        :to="{ name: 'agreement-record', params: { id: order.id } }"
        >agreement record</AppButton
      >
      <AppButton
        v-if="publish"
        kind="secondary"
        :to="publish.enabled ? { name: 'product-new', query: { order: order.id } } : undefined"
        :disabled="!publish.enabled"
        :reason="publish.reason"
        data-testid="publish-resale"
      >
        Publish as a product
      </AppButton>
      <InfoTip
        v-if="publish?.enabled"
        label="About publishing as a product"
        text="This order allows resale and settled with a licence, so you may sell the delivered file to others. It can be published once."
      />
    </ActionRow>
  </UiPanel>
</template>

<style scoped>
.outcome {
  color: var(--color-text-strong);
  font-size: var(--text-body);
}

.gap {
  margin-top: var(--space-4);
}
</style>
