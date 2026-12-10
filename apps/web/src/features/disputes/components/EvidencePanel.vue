<script setup lang="ts">
import { computed, ref } from "vue";
import { evidenceFieldsSchema, FILE_LIMITS, TEXT_LIMITS } from "@group4/shared";
import type { DisputeDto } from "@group4/shared";
import { fileUrl } from "@/shared/api/client";
import { useChainClock } from "@/shared/chain";
import { useSubmit } from "@/shared/composables";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { formatBytes, formatTime } from "@/shared/format";
import {
  AppButton,
  EmptyState,
  FileField,
  FormStack,
  HashValue,
  InfoTip,
  NoticeBox,
  TextAreaField,
  UiPanel,
} from "@/shared/ui";
import { disputesApi } from "../api/disputes-api";

const props = defineProps<{ dispute: DisputeDto; blockedReason?: string }>();
const emit = defineEmits<{ updated: [dispute: DisputeDto] }>();

const clock = useChainClock();
const { submitting, error, submit } = useSubmit();
const text = ref("");
const file = ref<File | null>(null);
const textError = ref("");
const added = ref(false);

const maxBytes = computed(
  () => runtimeConfig.value?.fileLimits.maxEvidenceBytes ?? FILE_LIMITS.maxEvidenceBytes
);
const isParty = computed(() => props.dispute.role === "BUYER" || props.dispute.role === "SELLER");
const now = computed(() => (clock.value.time > 0 ? clock.value.time : props.dispute.chainTime));
const closedReason = computed(() => {
  if (props.dispute.status !== "ACTIVE" || props.dispute.arbitrationDeadline === null)
    return "Evidence can be added only while the dispute is active.";
  if (now.value > props.dispute.arbitrationDeadline) return "The arbitration deadline has passed.";
  return props.blockedReason ?? "";
});

const ROLE_WORDS: Record<DisputeDto["role"], string> = {
  BUYER: "Buyer",
  SELLER: "Seller",
  ARBITRATOR: "Arbitrator",
};

async function add(): Promise<void> {
  textError.value = "";
  if (!evidenceFieldsSchema.safeParse({ text: text.value }).success) {
    added.value = false;
    textError.value = `Write the evidence text, up to ${TEXT_LIMITS.evidenceText} characters.`;
    return;
  }
  if (file.value !== null && file.value.size > maxBytes.value) return;
  const updated = await submit((key) =>
    disputesApi.addEvidence(props.dispute.id, text.value.trim(), file.value, key)
  );
  // replaced when the attempt ends, so a retry does not collapse and reopen it
  added.value = updated !== null;
  if (updated === null) return;
  text.value = "";
  file.value = null;
  emit("updated", updated);
}
</script>

<template>
  <UiPanel label="Evidence" data-testid="evidence">
    <EmptyState v-if="dispute.evidence.length === 0">No evidence yet</EmptyState>
    <ol v-else class="items">
      <li v-for="item in dispute.evidence" :key="item.id" class="item" data-testid="evidence-item">
        <p class="meta">
          <span class="strong">{{ `${ROLE_WORDS[item.authorRole]} ` }}</span><HashValue
            :value="item.authorWallet"
          />
          ·
          <span>{{ formatTime(item.createdAt) }}</span>
        </p>
        <p class="text">{{ item.text }}</p>
        <p v-if="item.file" class="file">
          <AppButton
            kind="text"
            :href="fileUrl('download', item.file.id)"
            :download="item.file.name"
            data-testid="evidence-file"
          >
            {{ item.file.name }}
          </AppButton>
          <span class="muted"> · {{ item.file.mime }} · {{ formatBytes(item.file.sizeBytes) }}</span>
        </p>
      </li>
    </ol>

    <template v-if="isParty">
      <h3 class="sub">Add evidence</h3>
      <NoticeBox v-if="closedReason" tone="neutral"
        ><p>{{ closedReason }}</p></NoticeBox
      >
      <FormStack v-else @submit="add">
        <TextAreaField
          v-model="text"
          label="Statement"
          help="Visible to the other party and the arbitrator."
          :maxlength="TEXT_LIMITS.evidenceText"
          :error="textError"
          :disabled="submitting"
          data-testid="evidence-text"
        />
        <FileField
          v-model="file"
          label="File"
          :max-bytes="maxBytes"
          accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
          help="PNG, JPEG, or PDF."
          optional
          :disabled="submitting"
          data-testid="evidence-file-input"
        />
        <template #actions>
          <AppButton type="submit" kind="secondary" :busy="submitting" data-testid="add-evidence"
            >Add evidence</AppButton
          >
          <InfoTip label="About evidence" text="Evidence cannot be edited or removed." />
        </template>
      </FormStack>
      <NoticeBox v-if="error" tone="danger" title="Not added"
        ><p>{{ error }}</p></NoticeBox
      >
      <NoticeBox v-if="added" tone="ok" title="Added"><p>Your evidence is part of the case.</p></NoticeBox>
    </template>
  </UiPanel>
</template>

<style scoped>
.items {
  list-style: none;
  margin: 0;
  padding: 0;
}

.item {
  padding: var(--space-3) 0;
  border-bottom: var(--border-width) solid var(--color-line);
}

.item:first-child {
  padding-top: 0;
}

.item p {
  margin: 0;
}

.meta {
  font-size: var(--text-small);
  color: var(--color-text-muted);
}

.text {
  white-space: pre-wrap;
  max-width: var(--measure);
  margin-top: var(--space-1);
}

.file {
  margin-top: var(--space-2);
  font-size: var(--text-small);
}

.sub {
  margin: var(--space-6) 0 var(--space-3);
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
  color: var(--color-text-muted);
}
</style>
