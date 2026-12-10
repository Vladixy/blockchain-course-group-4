<script setup lang="ts">
import type { OrderActionState } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { useTransaction } from "@/shared/chain";
import { useRunning, waitForIndexed } from "@/shared/composables";
import { ActionRow, AppButton, InfoTip, TransactionProgress } from "@/shared/ui";
import { disputesApi } from "../api/disputes-api";
import { claimArbitrationTimeoutTransaction } from "../chain/dispute-transactions";

const props = defineProps<{
  orderId: string;
  orderKey: string;
  action: OrderActionState;
  // awaited: busy until the page shows the result
  onChanged?: () => unknown;
}>();
const tx = useTransaction();
const { running, run } = useRunning<"CLAIM">();

function claim(): void {
  void run("CLAIM", async () => {
    const mined = await tx.run(claimArbitrationTimeoutTransaction(currentWallet.value, props.orderKey));
    if (mined === null) return;
    await waitForIndexed(mined.blockNumber, () => disputesApi.order(props.orderId));
    await props.onChanged?.();
  });
}
</script>

<template>
  <div class="timeout">
    <ActionRow>
      <AppButton
        kind="secondary"
        :busy="running !== null"
        :disabled="!action.enabled"
        :reason="action.reason"
        data-testid="claim-arbitration-timeout"
        @click="claim"
      >
        Claim arbitration timeout
      </AppButton>
      <InfoTip
        label="About the arbitration timeout"
        text="After the arbitration deadline anyone may settle the order: the buyer gets the full price and the deposit back as credit, and no licence is granted."
      />
    </ActionRow>
    <TransactionProgress :state="tx.state.value" :busy="running !== null" />
  </div>
</template>

<style scoped>
.timeout {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
}
</style>
