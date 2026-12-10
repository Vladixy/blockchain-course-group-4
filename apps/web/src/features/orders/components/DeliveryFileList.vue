<script setup lang="ts">
import { computed } from "vue";
import type { DeliveryFileDto } from "@group4/shared";
import { fileUrl } from "@/shared/api/client";
import { formatBytes } from "@/shared/format";
import { AdvisoryChecks, AppButton, InfoTip, ProtectedMedia } from "@/shared/ui";
import FileHashCheck from "./FileHashCheck.vue";

const props = withDefaults(
  defineProps<{
    files: DeliveryFileDto[];
    // clean files may be downloaded
    canDownload?: boolean;
    // per-file SHA-256 check against the manifest (several files only)
    hashCheck?: boolean;
    primary?: boolean;
  }>(),
  { canDownload: false, hashCheck: false, primary: false }
);

const several = computed(() => props.files.length > 1);

const PREVIEW_NOTES: Record<string, string> = {
  AUTO: "Made by the server from this file: low resolution, watermarked. The clean file can be downloaded once a licence is granted.",
  CUSTOM:
    "Made from an example image the seller chose; it may not show everything in the file. The clean file can be downloaded once a licence is granted.",
};
</script>

<template>
  <ol class="files" data-testid="delivery-files-list">
    <li v-for="(entry, index) in files" :key="entry.file.id" class="file" data-testid="delivery-file-item">
      <figure v-if="entry.preview" class="file__preview">
        <ProtectedMedia
          :src="fileUrl('preview', entry.preview.id)"
          :kind="entry.preview.mime.startsWith('video/') ? 'video' : 'image'"
          :alt="`Watermarked preview of ${entry.file.name}`"
          :protect="!canDownload"
          data-testid="delivery-preview"
        />
        <figcaption class="muted">
          Preview, not the delivered file.
          <InfoTip label="About this preview" :text="PREVIEW_NOTES[entry.previewMode] ?? ''" />
        </figcaption>
      </figure>
      <p v-else class="muted file__none">No preview for this file.</p>

      <p class="file__meta" data-testid="delivery-file">
        <span v-if="several" class="muted">{{ index + 1 }}.</span>
        <span class="file__name">{{ entry.file.name }}</span>
        <span class="muted">· {{ entry.file.mime }} · {{ formatBytes(entry.file.sizeBytes) }}</span>
      </p>
      <AdvisoryChecks v-if="several" :checks="entry.checks" />

      <AppButton
        v-if="canDownload"
        :kind="primary && index === 0 ? 'primary' : 'secondary'"
        :href="fileUrl('download', entry.file.id)"
        :download="entry.file.name"
        data-testid="download-final"
      >
        Download{{ several ? "" : " the clean file" }}
      </AppButton>
      <FileHashCheck
        v-if="hashCheck && several"
        :expected="`0x${entry.file.sha256}`"
        :label="`Check a downloaded copy of ${entry.file.name}`"
        against="this file's SHA-256 in the delivery manifest"
      />
    </li>
  </ol>
</template>

<style scoped>
.files {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  margin: 0 0 var(--space-4);
  padding: 0;
  list-style: none;
}

.file {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
}

.file__preview {
  margin: 0;
  max-width: 100%;
}

.file__preview figcaption {
  margin-top: var(--space-2);
  font-size: var(--text-small);
}

.file__none {
  margin: 0;
  font-size: var(--text-small);
}

.file__meta {
  margin: 0;
  overflow-wrap: anywhere;
}

.file__name {
  color: var(--color-text-strong);
}
</style>
