<script setup lang="ts">
import { computed, ref } from "vue";
import {
  DURATION_DEFAULTS,
  DURATION_LIMITS,
  feeOf,
  disputeDepositOf,
  LICENCE_MODE_LABELS,
  templateForMode,
} from "@group4/shared";
import type { OrderDto } from "@group4/shared";
import { session } from "@/features/auth";
import { chainClock } from "@/shared/chain";
import { useRunning, useSubmit } from "@/shared/composables";
import { formatTime } from "@/shared/format";
import {
  AppButton,
  DurationField,
  EthAmount,
  EthField,
  FormStack,
  HashValue,
  InfoTip,
  KeyValueList,
  NoticeBox,
  SelectField,
  UiPanel,
} from "@/shared/ui";
import { ordersApi } from "../api/orders-api";
import { arbitratorName } from "../model/arbitrators";

const props = defineProps<{
  order: OrderDto;
  primary: boolean;
  enabled: boolean;
  reason: string;
  // awaited: busy until the page shows the result
  onChanged?: () => unknown;
}>();

const price = ref<string | null>(null);
const delivery = ref<number>(DURATION_DEFAULTS.deliverySeconds);
const review = ref<number>(DURATION_DEFAULTS.reviewSeconds);
const arbitration = ref<number>(DURATION_DEFAULTS.arbitrationSeconds);
const fundingWindow = ref<number>(DURATION_DEFAULTS.fundingWindowSeconds);
const arbitrator = ref(props.order.acceptedArbitrators[0] ?? "");
const { error, submit } = useSubmit();
const { running, run } = useRunning<"SEND">();

const template = computed(() => templateForMode(props.order.licenceMode));
const arbitratorOptions = computed(() =>
  props.order.acceptedArbitrators.map((address) => ({
    value: address,
    label: `${arbitratorName(address)} (${address.slice(0, 6)}…${address.slice(-4)})`,
  }))
);
const priceWei = computed(() => (price.value === null ? null : BigInt(price.value)));
const fee = computed(() => (priceWei.value === null ? null : feeOf(priceWei.value)));
const net = computed(() =>
  priceWei.value === null || fee.value === null ? null : priceWei.value - fee.value
);
const deposit = computed(() => (priceWei.value === null ? null : disputeDepositOf(priceWei.value)));
const hasIdentity = computed(() => session.value?.user.hasLegalIdentity ?? false);

const inRange = (value: number, max: number) => value >= DURATION_LIMITS.minSeconds && value <= max;
const valid = computed(
  () =>
    price.value !== null &&
    arbitrator.value !== "" &&
    inRange(delivery.value, DURATION_LIMITS.maxDeliverySeconds) &&
    inRange(review.value, DURATION_LIMITS.maxReviewSeconds) &&
    inRange(arbitration.value, DURATION_LIMITS.maxArbitrationSeconds) &&
    inRange(fundingWindow.value, DURATION_LIMITS.maxFundingWindowSeconds)
);
const blockedReason = computed(() => {
  if (!props.enabled) return props.reason;
  if (!hasIdentity.value) return "Declare your legal identity first";
  if (!valid.value) return "Fill in a price and durations within the allowed ranges";
  return "";
});

function send(): void {
  if (blockedReason.value !== "" || price.value === null) return;
  void run("SEND", async () => {
    // chain time, server checks latest block
    const now = Math.max(chainClock.value.time, props.order.chainTime);
    const result = await submit((key) =>
      ordersApi.createOffer(
        props.order.id,
        {
          priceWei: price.value ?? "",
          deliveryDuration: delivery.value,
          reviewDuration: review.value,
          arbitrationDuration: arbitration.value,
          fundingExpiry: now + fundingWindow.value,
          arbitrator: arbitrator.value,
        },
        key
      )
    );
    if (result !== null) await props.onChanged?.();
  });
}
</script>

<template>
  <UiPanel label="Make the offer" data-testid="offer-form">
    <NoticeBox v-if="!hasIdentity" tone="warn" title="Legal identity needed">
      <p>
        Declare your legal name, country, and contact email in your
        <RouterLink :to="{ name: 'my-profile' }">profile</RouterLink> before making an offer.
      </p>
    </NoticeBox>
    <FormStack @submit="send">
      <EthField
        v-model="price"
        label="Price"
        help="The buyer pays exactly this into escrow."
        data-testid="offer-price"
      />
      <DurationField
        v-model="delivery"
        label="Delivery time"
        :min="DURATION_LIMITS.minSeconds"
        :max="DURATION_LIMITS.maxDeliverySeconds"
        help="Counted from funding. After it the buyer can claim a full refund."
        data-testid="offer-delivery"
      />
      <DurationField
        v-model="review"
        label="Review window"
        :min="DURATION_LIMITS.minSeconds"
        :max="DURATION_LIMITS.maxReviewSeconds"
        help="Time the buyer has to accept or dispute after you deliver. After it the order can settle in your favour."
        data-testid="offer-review"
      />
      <DurationField
        v-model="arbitration"
        label="Arbitration window"
        :min="DURATION_LIMITS.minSeconds"
        :max="DURATION_LIMITS.maxArbitrationSeconds"
        help="Time the arbitrator has to decide a dispute. If they do not, the buyer is refunded in full."
        data-testid="offer-arbitration"
      />
      <DurationField
        v-model="fundingWindow"
        label="Funding window"
        :min="DURATION_LIMITS.minSeconds"
        :max="DURATION_LIMITS.maxFundingWindowSeconds"
        help="The buyer must fund before this runs out, in chain time."
        data-testid="offer-funding-window"
      />
      <SelectField
        v-model="arbitrator"
        label="Arbitrator"
        :options="arbitratorOptions"
        help="Only arbitrators the buyer accepted can be named."
        data-testid="offer-arbitrator"
      />

      <KeyValueList>
        <dt>Licence</dt>
        <dd>
          {{ LICENCE_MODE_LABELS[order.licenceMode] }} · template version {{ template.version }}
          <HashValue :value="template.hash" />
        </dd>
        <dt>
          Platform fee
          <InfoTip label="About the platform fee" text="Deducted from your share, not added to the price." />
        </dt>
        <dd><EthAmount :wei="fee" /></dd>
        <dt>You receive on acceptance</dt>
        <dd><EthAmount :wei="net" strong /></dd>
        <dt>
          Dispute deposit
          <InfoTip label="About the dispute deposit" text="Paid by the buyer only if they open a dispute." />
        </dt>
        <dd><EthAmount :wei="deposit" /></dd>
        <dt>Funding expires about</dt>
        <dd>{{ chainClock.time > 0 ? formatTime(chainClock.time + fundingWindow) : "-" }}</dd>
      </KeyValueList>

      <NoticeBox v-if="error" tone="danger" title="Offer not created"
        ><p>{{ error }}</p></NoticeBox
      >
      <template #actions>
        <AppButton
          :kind="primary ? 'primary' : 'secondary'"
          type="submit"
          :busy="running !== null"
          :disabled="blockedReason !== ''"
          :reason="blockedReason"
          data-testid="create-offer"
        >
          Send the offer
        </AppButton>
        <InfoTip
          label="About sending the offer"
          text="This is your final quote: once sent it cannot be edited. Both of you then sign exactly these terms."
        />
      </template>
    </FormStack>
  </UiPanel>
</template>
