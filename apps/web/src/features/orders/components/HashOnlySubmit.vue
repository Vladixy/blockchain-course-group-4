<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { FILE_LIMITS } from "@group4/shared";
import type { OrderDto } from "@group4/shared";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { ActionRow, AppButton, FileField, HashValue, KeyValueList, UiPanel } from "@/shared/ui";
import { hashOnlyDelivery } from "../model/hash-only-delivery";
import type { HashOnlyDelivery } from "../model/hash-only-delivery";

// nothing leaves the computer
const props = defineProps<{ order: OrderDto; enabled: boolean; reason: string; busy?: boolean }>();
const emit = defineEmits<{ submit: [contentHash: string, manifestHash: string] }>();

const maxBytes = computed(
  () => runtimeConfig.value?.fileLimits.maxFinalFileBytes ?? FILE_LIMITS.defaultMaxFinalFileBytes
);
const localFile = ref<File | null>(null);
const prepared = ref<HashOnlyDelivery | null>(null);

watch(localFile, async (file) => {
  prepared.value =
    file === null ? null : await hashOnlyDelivery(file, props.order.orderKey, props.order.sellerWallet);
});

function submit(): void {
  if (prepared.value !== null && props.enabled)
    emit("submit", prepared.value.contentHash, prepared.value.manifestHash);
}
</script>

<template>
  <UiPanel label="Submit a hash without uploading">
    <details>
      <summary class="summary" data-testid="hash-only-open">
        Use this only if you cannot upload the file now
      </summary>
      <p>
        The file is hashed here, not uploaded. The buyer will see “it seems no file was uploaded” and has
        nothing to preview until you upload the same file. They may dispute on that basis.
      </p>
      <FileField
        v-model="localFile"
        label="Local file to hash"
        :max-bytes="maxBytes"
        data-testid="hash-only-file"
      />
      <KeyValueList v-if="prepared">
        <dt>Content hash (SHA-256)</dt>
        <dd><HashValue :value="prepared.contentHash" /></dd>
        <dt>Manifest hash</dt>
        <dd><HashValue :value="prepared.manifestHash" /></dd>
      </KeyValueList>
      <ActionRow>
        <AppButton
          kind="secondary"
          :busy="busy"
          :disabled="prepared === null || !enabled"
          :reason="!enabled ? reason : 'Choose a file to hash'"
          data-testid="submit-hash-only"
          @click="submit"
        >
          Submit the hash only
        </AppButton>
      </ActionRow>
    </details>
  </UiPanel>
</template>

<style scoped>
.summary {
  cursor: pointer;
  color: var(--color-text-strong);
  margin-bottom: var(--space-3);
}
</style>
