<script setup lang="ts">
import type { OrderActionState } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { useTransaction } from "@/shared/chain";
import { waitForIndexed } from "@/shared/composables";
import { AppButton, TransactionProgress } from "@/shared/ui";
import { disputesApi } from "../api/disputes-api";
import { claimArbitrationTimeoutTransaction } from "../chain/dispute-transactions";

const props = defineProps<{ orderId: string; orderKey: string; action: OrderActionState }>();
const emit = defineEmits<{ changed: [] }>();
const tx = useTransaction();

async function claim(): Promise<void> {
  const mined = await tx.run(
    claimArbitrationTimeoutTransaction(currentWallet.value, props.orderKey),
  );
  if (mined === null) return;
  await waitForIndexed(mined.blockNumber, () => disputesApi.order(props.orderId));
  emit("changed");
}
</script>

<template>
  <div class="timeout">
    <p class="muted">
      After the arbitration deadline anyone may settle the order: the buyer gets the full price and
      the deposit back as credit, and no licence is granted.
    </p>
    <AppButton
      kind="secondary"
      :disabled="!action.enabled || tx.busy.value"
      :reason="tx.busy.value ? 'Waiting for the transaction' : action.reason"
      data-testid="claim-arbitration-timeout"
      @click="claim"
    >
      Claim arbitration timeout
    </AppButton>
    <TransactionProgress :state="tx.state.value" />
  </div>
</template>

<style scoped>
.timeout {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
}

.timeout p {
  margin: 0;
  max-width: var(--measure);
}
</style>
