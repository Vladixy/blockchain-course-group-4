<script setup lang="ts">
import { ref } from "vue";
import { TEXT_LIMITS } from "@group4/shared";
import type { OrderDto } from "@group4/shared";
import { useRunning, useSubmit } from "@/shared/composables";
import { ActionRow, AppButton, NoticeBox, TextAreaField, UiDialog, UiPanel } from "@/shared/ui";
import { ordersApi } from "../api/orders-api";
import type { ActionMap } from "../model/order-actions";

const props = defineProps<{
  order: OrderDto;
  actions: ActionMap;
  // awaited: busy until the page shows the result
  onChanged?: () => unknown;
}>();

const { error, submit } = useSubmit();
const { running, run } = useRunning<"CANCEL" | "REJECT">();
const rejecting = ref(false);
const reason = ref("");

function cancel(): void {
  void run("CANCEL", async () => {
    const result = await submit((key) => ordersApi.cancelRequest(props.order.id, key));
    if (result !== null) await props.onChanged?.();
  });
}

function reject(): void {
  void run("REJECT", async () => {
    const result = await submit((key) => ordersApi.rejectRequest(props.order.id, reason.value, key));
    if (result === null) return;
    await props.onChanged?.();
    rejecting.value = false;
  });
}
</script>

<template>
  <UiPanel
    v-if="actions.CANCEL_REQUEST"
    label="Your request"
    hint="No answer yet. You can cancel until the seller makes an offer."
  >
    <AppButton
      kind="danger"
      :busy="running === 'CANCEL'"
      :disabled="running !== null || !actions.CANCEL_REQUEST.enabled"
      :reason="actions.CANCEL_REQUEST.reason"
      data-testid="cancel-request"
      @click="cancel"
    >
      Cancel the request
    </AppButton>
    <NoticeBox v-if="error" tone="danger" title="Not cancelled" class="gap"
      ><p>{{ error }}</p></NoticeBox
    >
  </UiPanel>

  <UiPanel
    v-if="actions.REJECT_REQUEST"
    label="Decline"
    hint="Reject if you do not want this work or accept none of the buyer's arbitrators. The buyer sees your reason."
  >
    <AppButton
      kind="danger"
      :disabled="running !== null || !actions.REJECT_REQUEST.enabled"
      :reason="actions.REJECT_REQUEST.reason"
      data-testid="reject-request"
      @click="rejecting = true"
    >
      Reject the request
    </AppButton>
    <NoticeBox v-if="error && !rejecting" tone="danger" title="Not rejected" class="gap"
      ><p>{{ error }}</p></NoticeBox
    >
  </UiPanel>

  <UiDialog :open="rejecting" title="Reject the request" @close="rejecting = false">
    <TextAreaField
      v-model="reason"
      label="Reason for the buyer"
      optional
      :maxlength="TEXT_LIMITS.rejectReason"
      :rows="4"
      data-testid="reject-reason"
    />
    <NoticeBox v-if="error" tone="danger" title="Not rejected"
      ><p>{{ error }}</p></NoticeBox
    >
    <template #actions>
      <ActionRow>
        <AppButton kind="danger" :busy="running === 'REJECT'" data-testid="confirm-reject" @click="reject"
          >Reject</AppButton
        >
        <AppButton kind="text" @click="rejecting = false">keep the request</AppButton>
      </ActionRow>
    </template>
  </UiDialog>
</template>

<style scoped>
.gap {
  margin-top: var(--space-4);
}
</style>
