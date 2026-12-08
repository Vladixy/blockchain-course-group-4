<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { OrderAction, OrderDto } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { errorMessage, newIdempotencyKey } from "@/shared/api/client";
import { isUserRejection, useTransaction } from "@/shared/chain";
import type { TransactionState } from "@/shared/chain";
import { useLoader } from "@/shared/composables";
import { runtimeConfig } from "@/shared/config/runtime-config";
import {
  ActionRow,
  AppButton,
  EthAmount,
  LoadingCursor,
  NoticeBox,
  TransactionProgress,
  UiDialog,
  UiPanel,
} from "@/shared/ui";
import { ordersApi } from "../api/orders-api";
import { fundOrderTx, invalidateOrderTx, signOfferTerms } from "../chain/order-chain";
import type { ActionMap } from "../model/order-actions";
import { checkSigningPayload } from "../model/verify-signing-payload";
import SigningSummary from "./SigningSummary.vue";

const props = defineProps<{ order: OrderDto; actions: ActionMap; primary: OrderAction | null }>();
const emit = defineEmits<{ changed: []; mined: [blockNumber: number] }>();

const payload = useLoader(() => ordersApi.signingPayload(props.order.id));
const tx = useTransaction();
const signing = ref<TransactionState>({
  stage: "idle",
  label: "Sign the offer",
  hash: null,
  blockNumber: null,
  message: "",
});
const signBusy = computed(() => ["checking", "requested", "sent"].includes(signing.value.stage));
const confirmCancel = ref(false);
let signatureKey = newIdempotencyKey();

// other party may sign meanwhile
watch(
  () => `${String(props.order.offer?.signed.buyer)}:${String(props.order.offer?.signed.seller)}`,
  () => void payload.reload(),
);

const checks = computed(() => {
  const config = runtimeConfig.value;
  return payload.data.value === null || config === null
    ? []
    : checkSigningPayload(payload.data.value, props.order, config);
});
const failedChecks = computed(() => checks.value.filter((check) => !check.ok));
const busy = computed(() => signBusy.value || tx.busy.value);
const kindOf = (action: OrderAction) => (props.primary === action ? "primary" : "secondary");

const signAction = computed(() => props.actions.SIGN_OFFER);
const fundAction = computed(() => props.actions.FUND);
const invalidateAction = computed(() => props.actions.INVALIDATE_OFFER);

function reasonFor(enabled: boolean | undefined, reason: string | undefined): string {
  if (enabled === false) return reason ?? "";
  if (failedChecks.value.length > 0) return "The terms did not pass the checks above";
  return busy.value ? "Waiting for the wallet" : "";
}

async function sign(): Promise<void> {
  const data = payload.data.value;
  if (data === null || busy.value || failedChecks.value.length > 0) return;
  signing.value = {
    ...signing.value,
    stage: "requested",
    message: "Check the terms in your wallet and sign.",
  };
  let signature: string;
  try {
    signature = await signOfferTerms(data);
  } catch (error) {
    signing.value = {
      ...signing.value,
      stage: "rejected",
      message: isUserRejection(error)
        ? "You declined to sign. Nothing was saved."
        : errorMessage(error),
    };
    return;
  }
  signing.value = { ...signing.value, stage: "sent", message: "Saving your signature." };
  try {
    await ordersApi.submitSignature(props.order.id, data.offerHash, signature, signatureKey);
    signatureKey = newIdempotencyKey();
    signing.value = {
      ...signing.value,
      stage: "mined",
      message: "Your signature is saved with the offer.",
    };
    await payload.reload();
    emit("changed");
  } catch (error) {
    signing.value = {
      ...signing.value,
      stage: "uncertain",
      message: `The signature was made but not saved: ${errorMessage(error)}`,
    };
  }
}

async function fund(): Promise<void> {
  const data = payload.data.value;
  const { buyer, seller } = data?.signatures ?? { buyer: null, seller: null };
  if (data === null || buyer === null || seller === null || failedChecks.value.length > 0) return;
  const mined = await tx.run(fundOrderTx(data, buyer, seller, currentWallet.value));
  if (mined !== null) emit("mined", mined.blockNumber);
}

async function invalidate(): Promise<void> {
  confirmCancel.value = false;
  const mined = await tx.run(invalidateOrderTx(props.order, currentWallet.value));
  if (mined !== null) emit("mined", mined.blockNumber);
}
</script>

<template>
  <LoadingCursor v-if="payload.loading.value && !payload.data.value" label="Loading the terms" />
  <NoticeBox v-else-if="payload.error.value" tone="danger" title="The terms could not be loaded"
    ><p>{{ payload.error.value }}</p></NoticeBox
  >
  <template v-else-if="payload.data.value">
    <SigningSummary :order="order" :payload="payload.data.value" />

    <UiPanel label="Checked in your browser">
      <ul class="checks" data-testid="payload-checks">
        <li v-for="check in checks" :key="check.label" :class="check.ok ? 'ok' : 'bad'">
          <span>[ {{ check.ok ? "OK" : "MISMATCH" }} ]</span> {{ check.label }}
        </li>
      </ul>
      <NoticeBox v-if="failedChecks.length > 0" tone="danger" title="Do not sign">
        <p>
          These terms do not match what this page expects. Signing and funding are blocked. Reload
          the page; if it stays, contact the platform.
        </p>
      </NoticeBox>
    </UiPanel>

    <UiPanel v-if="signAction || fundAction || invalidateAction" label="Sign and fund">
      <p v-if="signAction">
        Signing costs nothing and sends no transaction. Your wallet signature is your electronic
        signature on these terms.
      </p>
      <p v-if="fundAction">
        Funding sends exactly <EthAmount :wei="payload.data.value.summary.priceWei" strong /> plus
        gas into escrow. The delivery deadline starts at the funding block.
      </p>
      <ActionRow>
        <AppButton
          v-if="signAction"
          :kind="kindOf('SIGN_OFFER')"
          :disabled="!signAction.enabled || busy || failedChecks.length > 0"
          :reason="reasonFor(signAction.enabled, signAction.reason)"
          data-testid="sign-offer"
          @click="sign"
        >
          Sign the offer
        </AppButton>
        <AppButton
          v-if="fundAction"
          :kind="kindOf('FUND')"
          :disabled="!fundAction.enabled || busy || failedChecks.length > 0"
          :reason="reasonFor(fundAction.enabled, fundAction.reason)"
          data-testid="fund-order"
          @click="fund"
        >
          Fund the order
        </AppButton>
        <AppButton
          v-if="invalidateAction"
          kind="danger"
          :disabled="!invalidateAction.enabled || busy"
          :reason="invalidateAction.enabled ? 'Waiting for the wallet' : invalidateAction.reason"
          data-testid="invalidate-offer"
          @click="confirmCancel = true"
        >
          Cancel the offer on-chain
        </AppButton>
      </ActionRow>
      <TransactionProgress class="progress-gap" :state="signing" />
      <TransactionProgress class="progress-gap" :state="tx.state.value" />
    </UiPanel>
  </template>

  <UiDialog :open="confirmCancel" title="Cancel the offer on-chain" @close="confirmCancel = false">
    <p>
      This transaction permanently invalidates the offer. Nobody can fund it afterwards, even with
      both signatures.
    </p>
    <template #actions>
      <ActionRow>
        <AppButton kind="danger" data-testid="confirm-invalidate" @click="invalidate"
          >Cancel the offer</AppButton
        >
        <AppButton kind="text" @click="confirmCancel = false">keep it</AppButton>
      </ActionRow>
    </template>
  </UiDialog>
</template>

<style scoped>
.checks {
  margin: 0 0 var(--space-3);
  padding: 0;
  list-style: none;
  font-size: var(--text-small);
}

/* panel flows by margins, not gap */
.progress-gap {
  margin-top: var(--space-4);
}

.ok {
  color: var(--color-ok);
}

.bad {
  color: var(--color-danger);
}
</style>
