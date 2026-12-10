<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { createDisputeSchema, disputeDepositOf, TEXT_LIMITS } from "@group4/shared";
import type { DisputeDraftDto, OrderActionState, OrderDto } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { useChainClock, useTransaction } from "@/shared/chain";
import { useRunning, useSubmit, waitForIndexed } from "@/shared/composables";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { formatDuration, formatPercentBps, formatTime } from "@/shared/format";
import {
  AppButton,
  DeadlineCountdown,
  EthAmount,
  HashValue,
  InfoTip,
  KeyValueList,
  NoticeBox,
  TextAreaField,
  TransactionProgress,
} from "@/shared/ui";
import { disputesApi } from "../api/disputes-api";
import { openDisputeTransaction } from "../chain/dispute-transactions";
import { arbitratorName } from "../model/arbitrators";

const props = defineProps<{
  order: OrderDto;
  action: OrderActionState;
  // awaited: busy until the page shows the result
  onChanged?: () => unknown;
}>();

const clock = useChainClock();
const tx = useTransaction();
const draftSubmit = useSubmit();
const { running, run } = useRunning<"OPEN">();

const open = ref(false);
const reason = ref("");
const reasonError = ref("");
const draft = ref<DisputeDraftDto | null>(null);
// immutable, api returns it again
const earlierReason = ref<string | null>(null);

const priceWei = computed(() => BigInt(props.order.chain?.priceWei ?? "0"));
const depositWei = computed(() => disputeDepositOf(priceWei.value));
const depositBps = computed(() => runtimeConfig.value?.disputeDepositBps ?? 0);
const arbitrator = computed(() => props.order.chain?.arbitrator ?? props.order.offer?.terms.arbitrator ?? "");
const arbitrationSeconds = computed(() => Number(props.order.offer?.terms.arbitrationDuration ?? "0"));
const now = computed(() => (clock.value.time > 0 ? clock.value.time : props.order.chainTime));
const busy = computed(() => running.value !== null);

watch(
  () => props.order.dispute,
  async (dispute) => {
    if (dispute === null || dispute.status !== "DRAFT") return;
    const existing = await disputesApi.get(dispute.id).catch(() => null);
    earlierReason.value = existing?.reason ?? null;
  },
  { immediate: true }
);

function confirm(): void {
  reasonError.value = "";
  if (earlierReason.value === null && draft.value === null) {
    const parsed = createDisputeSchema.safeParse({ reason: reason.value });
    if (!parsed.success) {
      reasonError.value = `Write the reason, up to ${TEXT_LIMITS.disputeReason} characters.`;
      return;
    }
  }
  void run("OPEN", async () => {
    if (draft.value === null) {
      const text = earlierReason.value ?? reason.value.trim();
      draft.value = await draftSubmit.submit((key) => disputesApi.createDraft(props.order.id, text, key));
      if (draft.value === null) return;
    }
    // api and ui deposit must match
    if (BigInt(draft.value.depositWei) !== depositWei.value) {
      draftSubmit.error.value = "The server computed a different deposit. Reload the page before paying.";
      return;
    }
    const mined = await tx.run(
      openDisputeTransaction(
        currentWallet.value,
        props.order.orderKey,
        draft.value.reasonHash,
        depositWei.value
      )
    );
    if (mined === null) return;
    await waitForIndexed(mined.blockNumber, () => disputesApi.order(props.order.id));
    await props.onChanged?.();
  });
}
</script>

<template>
  <div class="open-dispute">
    <template v-if="!open">
      <AppButton
        kind="danger"
        :disabled="!action.enabled"
        :reason="action.reason"
        data-testid="open-dispute"
        @click="open = true"
      >
        Open dispute
      </AppButton>
      <InfoTip
        label="About disputes"
        text="If the delivery does not match the terms, the arbitrator decides how the escrow is divided."
      />
    </template>

    <template v-else>
      <NoticeBox v-if="earlierReason !== null" tone="warn" title="A reason was already prepared">
        <p>You prepared this reason earlier. It cannot be changed; opening the dispute sends its hash.</p>
        <p class="reason-text">{{ earlierReason }}</p>
      </NoticeBox>
      <TextAreaField
        v-else
        v-model="reason"
        label="Reason for the dispute"
        help="Private: only the seller and the arbitrator can read it. Only its hash goes on-chain."
        :maxlength="TEXT_LIMITS.disputeReason"
        :error="reasonError"
        :disabled="busy || draft !== null"
        data-testid="dispute-reason"
      />

      <h3 class="summary-title">What you agree to by opening the dispute</h3>
      <KeyValueList data-testid="dispute-summary">
        <dt>Escrow held</dt>
        <dd><EthAmount :wei="priceWei" /> stays locked until the dispute ends</dd>
        <dt>
          Dispute deposit
          <InfoTip
            label="Where the deposit goes"
            text="The deposit goes to the arbitrator when they decide, whichever side wins."
          />
        </dt>
        <dd>
          <EthAmount :wei="depositWei" strong data-testid="dispute-deposit" />
          ({{ formatPercentBps(depositBps) }} of the price), paid now from your wallet, plus gas
        </dd>
        <dt>Arbitrator</dt>
        <dd>
          <span class="strong">{{ `${arbitratorName(arbitrator)} ` }}</span><HashValue :value="arbitrator" />
        </dd>
        <dt>
          Arbitration deadline
          <InfoTip
            label="If the arbitrator misses the deadline"
            text="If the arbitrator misses the deadline, you get the full price and the deposit back, and no licence."
          />
        </dt>
        <dd>
          {{ formatDuration(arbitrationSeconds) }} after the opening block, about
          <span>{{ formatTime(now + arbitrationSeconds) }}</span>
        </dd>
        <dt>
          Send before
          <InfoTip
            label="About the review deadline"
            text="The dispute counts only if the transaction is mined before the review deadline."
          />
        </dt>
        <dd>
          <DeadlineCountdown v-if="order.chain?.reviewDeadline" :deadline="order.chain.reviewDeadline" />
        </dd>
      </KeyValueList>
      <p class="rules">
        Your declared legal details are released to the seller and theirs to you, not to the arbitrator.
      </p>

      <div class="actions">
        <AppButton
          kind="danger"
          :busy="busy"
          :disabled="!action.enabled"
          :reason="action.reason"
          data-testid="confirm-open-dispute"
          @click="confirm"
        >
          Pay the deposit and open the dispute
        </AppButton>
        <AppButton kind="text" :disabled="busy" data-testid="cancel-open-dispute" @click="open = false"
          >Cancel</AppButton
        >
      </div>
      <NoticeBox v-if="draftSubmit.error.value" tone="danger" title="Not opened"
        ><p>{{ draftSubmit.error.value }}</p></NoticeBox
      >
      <TransactionProgress :state="tx.state.value" :busy="busy" />
    </template>
  </div>
</template>

<style scoped>
.open-dispute {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.open-dispute p {
  margin: 0;
  max-width: var(--measure);
}

.summary-title {
  margin: 0;
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
  color: var(--color-text-muted);
}

.rules {
  margin: 0;
  max-width: var(--measure);
}

.reason-text {
  white-space: pre-wrap;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4);
}
</style>
