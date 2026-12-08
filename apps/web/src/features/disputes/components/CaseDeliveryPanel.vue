<script setup lang="ts">
import type { DeliveryDto } from "@group4/shared";
import { fileUrl } from "@/shared/api/client";
import { formatBytes, formatTime } from "@/shared/format";
import {
  AdvisoryChecks,
  AppButton,
  EmptyState,
  HashValue,
  KeyValueList,
  NoticeBox,
  UiPanel,
} from "@/shared/ui";

defineProps<{ delivery: DeliveryDto | null }>();
</script>

<template>
  <UiPanel label="Delivery" data-testid="case-delivery">
    <EmptyState v-if="delivery === null">Delivery no longer available</EmptyState>
    <template v-else>
      <KeyValueList v-if="delivery.onChain">
        <dt>Content hash</dt>
        <dd><HashValue :value="delivery.onChain.contentHash" /></dd>
        <dt>Manifest hash</dt>
        <dd><HashValue :value="delivery.onChain.manifestHash" /></dd>
        <dt>Review deadline was</dt>
        <dd>{{ formatTime(delivery.onChain.reviewDeadline) }}</dd>
        <template v-if="delivery.confirmed">
          <dt>File</dt>
          <dd>
            {{ delivery.confirmed.finalFile.name }} · {{ delivery.confirmed.finalFile.mime }} ·
            {{ formatBytes(delivery.confirmed.finalFile.sizeBytes) }}
          </dd>
          <dt>Manifest matches the chain</dt>
          <dd>{{ delivery.confirmed.manifestMatchesChain ? "Yes" : "No" }}</dd>
        </template>
      </KeyValueList>
      <EmptyState v-else>No delivery was submitted on-chain</EmptyState>

      <AdvisoryChecks :checks="delivery.checks" />

      <figure v-if="delivery.confirmed?.previewFile" class="preview">
        <img
          :src="fileUrl('preview', delivery.confirmed.previewFile.id)"
          alt="Watermarked preview of the delivery"
        />
        <figcaption class="muted">Watermarked preview</figcaption>
      </figure>

      <div v-if="delivery.confirmed" class="files">
        <AppButton
          v-if="delivery.canDownloadFinal"
          kind="secondary"
          :href="fileUrl('download', delivery.confirmed.finalFile.id)"
          :download="delivery.confirmed.finalFile.name"
          data-testid="case-download-final"
        >
          Download the final file
        </AppButton>
        <NoticeBox v-else tone="neutral"><p>Final file not available in this state.</p></NoticeBox>
      </div>
    </template>
  </UiPanel>
</template>

<style scoped>
.preview {
  margin: var(--space-4) 0 0;
}

.preview img {
  display: block;
  max-width: 100%;
  border-radius: var(--radius-panel);
}

.preview figcaption {
  margin-top: var(--space-1);
  font-size: var(--text-small);
}

.files {
  margin-top: var(--space-4);
}
</style>
