<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { FILE_LIMITS } from "@group4/shared";
import type { DeliveryDraftDto, DeliveryDto, OrderDto, UploadDeliveryDto } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { errorMessage, fileUrl } from "@/shared/api/client";
import { useTransaction } from "@/shared/chain";
import { useSubmit } from "@/shared/composables";
import { formatBytes, formatDuration, formatTime, sha256OfFile } from "@/shared/format";
import {
  ActionRow,
  AdvisoryChecks,
  AppButton,
  DeadlineCountdown,
  FileField,
  FormStack,
  HashValue,
  KeyValueList,
  NoticeBox,
  SelectField,
  TransactionProgress,
  UiPanel,
} from "@/shared/ui";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { ordersApi } from "../api/orders-api";
import { submitDeliveryTx } from "../chain/order-chain";
import type { ActionMap } from "../model/order-actions";
import HashOnlySubmit from "./HashOnlySubmit.vue";

const props = defineProps<{
  order: OrderDto;
  delivery: DeliveryDto | null;
  actions: ActionMap;
  primary: boolean;
}>();
const emit = defineEmits<{ changed: []; mined: [blockNumber: number] }>();

const limits = computed(() => runtimeConfig.value?.fileLimits);
const maxFinal = computed(
  () => limits.value?.maxFinalFileBytes ?? FILE_LIMITS.defaultMaxFinalFileBytes,
);
const maxPreview = computed(
  () => limits.value?.maxPreviewSourceBytes ?? FILE_LIMITS.maxPreviewSourceBytes,
);

const finalFile = ref<File | null>(null);
const previewFile = ref<File | null>(null);
const upload = useSubmit();
const tx = useTransaction();
// by delivery id
const browserHashes = ref<Record<string, string>>({});
const lastUpload = ref<UploadDeliveryDto | null>(null);
const selectedId = ref("");
const removeError = ref("");

const uploadAction = computed(() => props.actions.UPLOAD_DELIVERY);
const submitAction = computed(() => props.actions.SUBMIT_DELIVERY);
const onChain = computed(() => props.delivery?.onChain ?? null);
const drafts = computed<DeliveryDraftDto[]>(() => props.delivery?.drafts ?? []);
const fileMissing = computed(
  () => props.delivery?.checks.some((check) => check.code === "FILE_MISSING") ?? false,
);
const reviewSeconds = computed(() => Number(props.order.offer?.terms.reviewDuration ?? 0));

// newest unless one was picked
watch(
  drafts,
  (list) => {
    if (!list.some((draft) => draft.deliveryId === selectedId.value))
      selectedId.value = list[list.length - 1]?.deliveryId ?? "";
  },
  { immediate: true },
);

const selected = computed(
  () => drafts.value.find((draft) => draft.deliveryId === selectedId.value) ?? null,
);
const draftOptions = computed(() =>
  drafts.value.map((draft) => ({
    value: draft.deliveryId,
    label: `${draft.finalFile.name} · ${formatBytes(draft.finalFile.sizeBytes)} · ${formatTime(draft.createdAt)}`,
  })),
);
const selectedBrowserHash = computed(() =>
  selected.value === null ? null : (browserHashes.value[selected.value.deliveryId] ?? null),
);
const hashMismatch = computed(
  () =>
    selected.value !== null &&
    selectedBrowserHash.value !== null &&
    selectedBrowserHash.value !== selected.value.contentHash,
);

const tooLarge = computed(
  () =>
    (finalFile.value !== null && finalFile.value.size > maxFinal.value) ||
    (previewFile.value !== null && previewFile.value.size > maxPreview.value),
);
const uploadReason = computed(() => {
  if (uploadAction.value?.enabled === false) return uploadAction.value.reason;
  if (finalFile.value === null) return "Choose the final file first";
  if (tooLarge.value) return "A file is over its size limit";
  if (upload.submitting.value) return "Uploading";
  return tx.busy.value ? "Waiting for the wallet" : "";
});
const submitReason = computed(() => {
  if (submitAction.value?.enabled === false) return submitAction.value.reason;
  if (selected.value === null)
    return "Upload the file first, or submit a hash without upload below";
  if (hashMismatch.value) return "The server's hash differs from your file's hash";
  return tx.busy.value ? "Waiting for the wallet" : "";
});
// one primary at a time
const primaryIsSubmit = computed(
  () => props.primary && submitAction.value !== undefined && selected.value !== null,
);

const onChainMismatch = ref<string | null>(null);

async function send(): Promise<void> {
  const file = finalFile.value;
  if (file === null || uploadReason.value !== "") return;
  const localHash = await sha256OfFile(file);
  onChainMismatch.value =
    onChain.value !== null && onChain.value.contentHash !== localHash ? localHash : null;
  const result = await upload.submit((key) =>
    ordersApi.uploadDelivery(props.order.id, file, previewFile.value, key),
  );
  if (result === null) return;
  browserHashes.value = { ...browserHashes.value, [result.deliveryId]: localHash };
  lastUpload.value = result;
  selectedId.value = result.deliveryId;
  finalFile.value = null;
  previewFile.value = null;
  emit("changed");
}

async function submitSelected(): Promise<void> {
  const draft = selected.value;
  if (draft === null || submitReason.value !== "") return;
  const mined = await tx.run(
    submitDeliveryTx(props.order, draft.contentHash, draft.manifestHash, currentWallet.value),
  );
  if (mined !== null) emit("mined", mined.blockNumber);
}

async function submitHashes(contentHash: string, manifestHash: string): Promise<void> {
  if (tx.busy.value || submitAction.value?.enabled !== true) return;
  const mined = await tx.run(
    submitDeliveryTx(props.order, contentHash, manifestHash, currentWallet.value),
  );
  if (mined !== null) emit("mined", mined.blockNumber);
}

async function removeDraft(draft: DeliveryDraftDto): Promise<void> {
  removeError.value = "";
  try {
    await ordersApi.removeDraft(props.order.id, draft.deliveryId);
    emit("changed");
  } catch (error) {
    removeError.value = errorMessage(error);
  }
}
</script>

<template>
  <UiPanel label="Your delivery" data-testid="delivery-upload">
    <template v-if="submitAction" #hint>
      The buyer sees only a watermarked preview until they accept. Uploading changes nothing
      on-chain: the review window of
      {{ formatDuration(reviewSeconds) }} starts when you submit the hashes.
    </template>
    <template v-if="submitAction">
      <p v-if="order.chain">
        <DeadlineCountdown :deadline="order.chain.deliveryDeadline" label="Delivery deadline" />
      </p>
    </template>
    <template v-else-if="fileMissing">
      <NoticeBox tone="warn" title="The buyer sees “file missing”">
        <p>
          No upload of yours matches the content hash on-chain. Upload the exact file you hashed.
        </p>
      </NoticeBox>
      <p v-if="onChain">On-chain content hash <HashValue :value="onChain.contentHash" /></p>
    </template>
    <p v-else>Delivery submitted. Only a file matching the on-chain hash counts.</p>

    <FormStack v-if="uploadAction" @submit="send">
      <FileField
        v-model="finalFile"
        label="Final file"
        :max-bytes="maxFinal"
        help="PNG, JPEG, PDF, or ZIP are expected; other types are stored but flagged to the buyer."
        data-testid="delivery-final-file"
      />
      <FileField
        v-model="previewFile"
        label="Preview source"
        :max-bytes="maxPreview"
        accept="image/png,image/jpeg"
        optional
        help="PNG or JPEG. The server makes a watermarked copy for the buyer."
        data-testid="delivery-preview-file"
      />
      <NoticeBox v-if="upload.error.value" tone="danger" title="Upload failed"
        ><p>{{ upload.error.value }}</p></NoticeBox
      >
      <NoticeBox v-if="onChainMismatch" tone="warn" title="This file is not the one on-chain">
        <p>
          Its SHA-256 <HashValue :value="onChainMismatch" /> differs from the submitted content
          hash, so it will not clear the warning.
        </p>
      </NoticeBox>
      <template #actions>
        <AppButton
          :kind="primary && !primaryIsSubmit ? 'primary' : 'secondary'"
          type="submit"
          :disabled="uploadReason !== ''"
          :reason="uploadReason"
          data-testid="upload-delivery"
        >
          Upload
        </AppButton>
      </template>
    </FormStack>
  </UiPanel>

  <UiPanel v-if="submitAction && drafts.length > 0" label="Submit on-chain">
    <SelectField
      v-if="drafts.length > 1"
      v-model="selectedId"
      label="Upload to submit"
      :options="draftOptions"
      data-testid="delivery-draft"
    />
    <template v-if="selected">
      <p v-if="selected.previewFile" class="preview">
        <img
          :src="fileUrl('preview', selected.previewFile.id)"
          :alt="`Watermarked preview of ${selected.finalFile.name}`"
          class="preview__image"
        />
      </p>
      <AdvisoryChecks :checks="selected.checks" />
      <KeyValueList>
        <dt>File</dt>
        <dd>
          {{ selected.finalFile.name }} · {{ selected.finalFile.mime }} ·
          {{ formatBytes(selected.finalFile.sizeBytes) }}
        </dd>
        <dt>Content hash (server)</dt>
        <dd><HashValue :value="selected.contentHash" /></dd>
        <dt>Your browser's SHA-256</dt>
        <dd
          data-testid="upload-hash-match"
          :data-result="
            selectedBrowserHash === null ? 'unknown' : hashMismatch ? 'mismatch' : 'match'
          "
        >
          <template v-if="selectedBrowserHash === null"
            ><span class="muted">Not computed: uploaded earlier</span></template
          >
          <template v-else-if="hashMismatch"
            ><span class="bad">[ MISMATCH ]</span> <HashValue :value="selectedBrowserHash"
          /></template>
          <template v-else
            ><span class="good">[ MATCH ]</span> the server stored exactly your file</template
          >
        </dd>
        <dt>Manifest hash</dt>
        <dd><HashValue :value="selected.manifestHash" /></dd>
      </KeyValueList>
      <p class="consequence">
        Submitting records these two hashes permanently and starts the buyer's
        {{ formatDuration(reviewSeconds) }} review window. One submission per order.
      </p>
    </template>
    <ActionRow>
      <AppButton
        :kind="primaryIsSubmit ? 'primary' : 'secondary'"
        :disabled="submitReason !== ''"
        :reason="submitReason"
        data-testid="submit-delivery"
        @click="submitSelected"
      >
        Submit the delivery
      </AppButton>
      <AppButton
        v-if="selected && !selected.confirmed"
        kind="text"
        :disabled="tx.busy.value"
        data-testid="remove-draft"
        @click="removeDraft(selected)"
      >
        delete this upload
      </AppButton>
    </ActionRow>
    <NoticeBox v-if="removeError" tone="danger" title="Not deleted"
      ><p>{{ removeError }}</p></NoticeBox
    >
  </UiPanel>

  <HashOnlySubmit
    v-if="submitAction"
    :order="order"
    :enabled="submitAction.enabled && !tx.busy.value"
    :reason="submitAction.enabled ? 'Waiting for the wallet' : submitAction.reason"
    @submit="submitHashes"
  />

  <TransactionProgress :state="tx.state.value" />
  <NoticeBox
    v-if="!submitAction && lastUpload && lastUpload.checks.length > 0"
    tone="warn"
    title="The server noted something about your upload"
  >
    <AdvisoryChecks :checks="lastUpload.checks" />
  </NoticeBox>
</template>

<style scoped>
.preview {
  margin: 0 0 var(--space-4);
}

.preview__image {
  display: block;
  max-width: 100%;
  border-radius: var(--radius-panel);
}

.consequence {
  margin-top: var(--space-4);
}

.good {
  color: var(--color-ok);
}

.bad {
  color: var(--color-danger);
}
</style>
