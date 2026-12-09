<script setup lang="ts">
import type { DeliveryDto } from "@group4/shared";
import { formatTime } from "@/shared/format";
import { AdvisoryChecks, EmptyState, HashValue, KeyValueList, NoticeBox, UiPanel } from "@/shared/ui";
import { DeliveryFileList } from "@/features/orders";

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
          <dt>Files</dt>
          <dd>{{ delivery.confirmed.files.length }}</dd>
          <dt>Manifest matches the chain</dt>
          <dd>{{ delivery.confirmed.manifestMatchesChain ? "Yes" : "No" }}</dd>
        </template>
      </KeyValueList>
      <EmptyState v-else>No delivery was submitted on-chain</EmptyState>

      <AdvisoryChecks :checks="delivery.checks" />

      <div v-if="delivery.confirmed" class="files">
        <DeliveryFileList :files="delivery.confirmed.files" :can-download="delivery.canDownloadFinal" />
        <NoticeBox v-if="!delivery.canDownloadFinal" tone="neutral"
          ><p>The clean files are not available in this state.</p></NoticeBox
        >
      </div>
    </template>
  </UiPanel>
</template>

<style scoped>
.files {
  margin-top: var(--space-4);
}
</style>
