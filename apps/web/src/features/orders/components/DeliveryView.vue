<script setup lang="ts">
import { computed } from "vue";
import type { DeliveryDto, OrderDto } from "@group4/shared";
import { fileUrl } from "@/shared/api/client";
import { formatBytes } from "@/shared/format";
import {
  ActionRow,
  AdvisoryChecks,
  AppButton,
  HashValue,
  InfoTip,
  KeyValueList,
  NoticeBox,
  UiPanel,
} from "@/shared/ui";
import type { ActionMap } from "../model/order-actions";
import FileHashCheck from "./FileHashCheck.vue";

const props = defineProps<{
  order: OrderDto;
  delivery: DeliveryDto;
  actions: ActionMap;
  primary: boolean;
}>();

const onChain = computed(() => props.delivery.onChain);
const confirmed = computed(() => props.delivery.confirmed);
const fileMissing = computed(() =>
  props.delivery.checks.some((check) => check.code === "FILE_MISSING"),
);
const download = computed(() => props.actions.DOWNLOAD_FINAL);
const showDownload = computed(() => confirmed.value !== null && props.delivery.canDownloadFinal);
</script>

<template>
  <UiPanel label="Delivery" data-testid="delivery-view">
    <div data-testid="delivery-checks">
      <AdvisoryChecks :checks="delivery.checks" />
    </div>
    <NoticeBox
      v-if="fileMissing"
      tone="warn"
      title="It seems no file was uploaded"
      data-testid="file-missing"
    >
      <p>
        The seller submitted a content hash, but no uploaded file matches it. There is no preview
        and nothing to download.
        <template v-if="order.role === 'BUYER'">
          You can still accept, or open a dispute before the review deadline.</template
        >
      </p>
    </NoticeBox>

    <template v-if="confirmed">
      <figure v-if="confirmed.previewFile" class="preview">
        <img
          :src="fileUrl('preview', confirmed.previewFile.id)"
          :alt="`Watermarked preview of ${confirmed.finalFile.name}`"
          class="preview__image"
          data-testid="delivery-preview"
        />
        <figcaption class="muted">
          Watermarked preview. It is not the delivered file and may not show everything in it.
          <InfoTip
            label="About the preview"
            text="The server makes the preview from the seller's preview image. It may leave out parts of the file, for example pages of a PDF or the contents of a ZIP. The clean file can be downloaded once a licence is granted."
          />
        </figcaption>
      </figure>
      <p v-else class="muted">No preview available.</p>
    </template>

    <KeyValueList>
      <template v-if="confirmed">
        <dt>File</dt>
        <dd data-testid="delivery-file">
          {{ confirmed.finalFile.name }} · {{ confirmed.finalFile.mime }} ·
          {{ formatBytes(confirmed.finalFile.sizeBytes) }}
        </dd>
      </template>
      <template v-if="onChain">
        <dt>
          Content hash (on-chain)
          <InfoTip
            label="About the content hash"
            text="SHA-256 of the file. A hash proves which bytes were delivered. It does not prove quality or that they match the preview."
          />
        </dt>
        <dd><HashValue :value="onChain.contentHash" /></dd>
        <dt>Manifest hash (on-chain)</dt>
        <dd>
          <HashValue :value="onChain.manifestHash" />
          <span v-if="confirmed && !confirmed.manifestMatchesChain" class="warn">
            · differs from the stored manifest</span
          >
        </dd>
      </template>
    </KeyValueList>

    <template v-if="download || (order.role !== 'BUYER' && showDownload)">
      <ActionRow class="actions">
        <AppButton
          v-if="showDownload && confirmed"
          :kind="primary ? 'primary' : 'secondary'"
          :href="fileUrl('download', confirmed.finalFile.id)"
          :download="confirmed.finalFile.name"
          data-testid="download-final"
        >
          Download the clean file
        </AppButton>
        <AppButton
          v-else-if="download"
          kind="secondary"
          disabled
          :reason="
            download.enabled ? 'No uploaded file matches the hash on-chain' : download.reason
          "
          data-testid="download-final"
        >
          Download the clean file
        </AppButton>
      </ActionRow>
      <FileHashCheck
        v-if="onChain && order.role === 'BUYER' && download?.enabled"
        :expected="onChain.contentHash"
      />
    </template>
  </UiPanel>
</template>

<style scoped>
.preview {
  margin: 0 0 var(--space-4);
}

.preview__image {
  display: block;
  max-width: 100%;
  margin-bottom: var(--space-2);
  border-radius: var(--radius-panel);
}

.actions {
  margin-top: var(--space-3);
}

.warn {
  color: var(--color-warn);
}
</style>
