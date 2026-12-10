<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { ListingDto } from "@group4/shared";
import { fileUrl } from "@/shared/api/client";
import { ProtectedMedia } from "@/shared/ui";

const props = defineProps<{ listing: ListingDto }>();

// cover first, then upload order
const ordered = computed(() => {
  const cover = props.listing.cover;
  return cover === null
    ? props.listing.media
    : [cover, ...props.listing.media.filter((m) => m.id !== cover.id)];
});
const selectedId = ref<string | null>(null);
watch(
  () => props.listing.id,
  () => (selectedId.value = null)
);
const selected = computed(
  () => ordered.value.find((m) => m.id === selectedId.value) ?? ordered.value[0] ?? null
);
</script>

<template>
  <!-- nothing without media: the page hides the panel, the default cover is only for cards -->
  <div v-if="selected !== null" class="gallery" data-testid="listing-gallery">
    <ProtectedMedia
      :key="selected.id"
      class="gallery__stage"
      :src="fileUrl('preview', selected.displayFileId)"
      :kind="selected.kind === 'VIDEO' ? 'video' : 'image'"
      :alt="selected.originalName"
      data-testid="listing-gallery-stage"
    />
    <ul v-if="ordered.length > 1" class="gallery__strip">
      <li v-for="item in ordered" :key="item.id">
        <button
          type="button"
          class="gallery__thumb"
          :class="{ 'gallery__thumb--active': item.id === selected.id }"
          :aria-label="`Show ${item.originalName}`"
          :aria-pressed="item.id === selected.id"
          @click="selectedId = item.id"
        >
          <img :src="fileUrl('preview', item.thumbFileId)" alt="" loading="lazy" />
          <span v-if="item.kind === 'VIDEO'" class="gallery__badge">video</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.gallery {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

/* fixed-height stage: wide columns letterbox instead of growing; contain never crops the work */
.gallery__stage {
  display: grid;
  place-items: center;
  height: clamp(16rem, 45vh, 28rem);
}

.gallery__stage :deep(.media__item) {
  width: 100%;
  height: 100%;
  max-height: none;
  object-fit: contain;
}

.gallery__strip {
  display: flex;
  gap: var(--space-2);
  margin: 0;
  padding: 0 0 var(--space-1);
  list-style: none;
  overflow-x: auto;
}

.gallery__thumb {
  position: relative;
  display: block;
  width: 6rem;
  aspect-ratio: 4 / 3;
  padding: 0;
  border: var(--border-width) solid var(--color-line);
  border-radius: var(--radius-control);
  overflow: hidden;
  background: var(--color-bg);
  cursor: pointer;
  opacity: 0.7;
  transition: opacity var(--duration-fast) ease-out;
}

.gallery__thumb--active,
.gallery__thumb:hover {
  opacity: 1;
}

.gallery__thumb--active {
  border-color: var(--color-text-strong);
}

.gallery__thumb:focus-visible {
  outline: var(--focus-width) solid var(--color-text-strong);
  outline-offset: var(--focus-offset);
}

.gallery__thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.gallery__badge {
  position: absolute;
  right: 2px;
  bottom: 2px;
  padding: 0 var(--space-1);
  border-radius: var(--radius-control);
  background: var(--color-scrim);
  color: var(--color-text-strong);
  font-size: 10px;
}
</style>
