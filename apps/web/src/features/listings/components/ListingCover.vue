<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { ListingDto } from "@group4/shared";
import defaultCoverUrl from "@/assets/listing-default.webp";
import { fileUrl } from "@/shared/api/client";

const props = defineProps<{ listing: ListingDto }>();

const failed = ref(false);
watch(
  () => props.listing.cover?.thumbFileId,
  () => (failed.value = false)
);
// cover thumbnail, or the static default when there is none or it fails to load
const src = computed(() =>
  props.listing.cover === null || failed.value
    ? defaultCoverUrl
    : fileUrl("preview", props.listing.cover.thumbFileId)
);
const isVideo = computed(() => props.listing.cover?.kind === "VIDEO" && !failed.value);
</script>

<template>
  <div class="cover" data-testid="listing-cover">
    <img
      :src="src"
      :alt="listing.cover === null ? '' : `Cover of ${listing.title}`"
      loading="lazy"
      @error="failed = true"
    />
    <span v-if="isVideo" class="cover__badge">video</span>
  </div>
</template>

<style scoped>
.cover {
  position: relative;
  aspect-ratio: 4 / 3;
  border-radius: var(--radius-control);
  overflow: hidden;
  background: var(--color-bg);
  border: var(--border-width) solid var(--color-line);
}

.cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover__badge {
  position: absolute;
  right: var(--space-2);
  bottom: var(--space-2);
  padding: 0 var(--space-2);
  border-radius: var(--radius-control);
  background: var(--color-scrim);
  color: var(--color-text-strong);
  font-size: var(--text-small);
}
</style>
