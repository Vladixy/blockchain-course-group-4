<script setup lang="ts">
import { ref, watch } from "vue";
import { fileUrl } from "@/shared/api/client";

const props = withDefaults(defineProps<{ fileId: string | null; compact?: boolean }>(), {
  compact: false,
});
const failed = ref(false);
watch(
  () => props.fileId,
  () => (failed.value = false),
);
</script>

<template>
  <div class="preview" :class="{ 'preview--compact': compact }" data-testid="product-preview">
    <img
      v-if="fileId && !failed"
      :src="fileUrl('preview', fileId)"
      alt="Watermarked preview"
      loading="lazy"
      @error="failed = true"
    />
    <p v-else class="preview__none">{{ failed ? "Preview unavailable" : "No preview" }}</p>
  </div>
</template>

<style scoped>
.preview {
  display: grid;
  place-items: center;
  background: var(--surface-inset);
  border: var(--border-width) solid var(--color-line);
  border-radius: var(--radius-control);
  overflow: hidden;
  min-height: 12rem;
}

.preview--compact {
  aspect-ratio: 4 / 3;
  min-height: 0;
}

.preview img {
  display: block;
  max-width: 100%;
  max-height: 32rem;
}

.preview--compact img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.preview__none {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-text-muted);
}
</style>
