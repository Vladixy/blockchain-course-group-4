<script setup lang="ts">
import { ref, watch } from "vue";

// protect: no context menu, drag, download button or picture-in-picture.
// It slows casual saving only; the watermark and low resolution are the real protection.
const props = withDefaults(
  defineProps<{
    src: string;
    kind: "image" | "video";
    alt: string;
    protect?: boolean;
    // fills its box (cards, thumbnails) instead of keeping the natural size
    cover?: boolean;
  }>(),
  { protect: false, cover: false }
);

const failed = ref(false);
watch(
  () => props.src,
  () => (failed.value = false)
);

function block(event: Event): void {
  if (props.protect) event.preventDefault();
}
</script>

<template>
  <div
    class="media"
    :class="{ 'media--protected': protect, 'media--cover': cover }"
    data-testid="protected-media"
    @contextmenu="block"
    @dragstart="block"
  >
    <p v-if="failed" class="media__failed">Preview unavailable</p>
    <video
      v-else-if="kind === 'video'"
      class="media__item"
      :src="src"
      controls
      preload="metadata"
      playsinline
      :controlslist="protect ? 'nodownload noplaybackrate noremoteplayback' : undefined"
      :disablepictureinpicture="protect || undefined"
      :aria-label="alt"
      @error="failed = true"
    />
    <template v-else>
      <img
        class="media__item"
        :src="src"
        :alt="alt"
        loading="lazy"
        :draggable="!protect"
        @error="failed = true"
      />
      <!-- catches long-press and right-click targets on the image itself -->
      <span v-if="protect" class="media__shield" aria-hidden="true" />
    </template>
  </div>
</template>

<style scoped>
.media {
  position: relative;
  display: block;
  max-width: 100%;
  border-radius: var(--radius-panel);
  overflow: hidden;
  background: var(--color-bg);
}

.media--protected {
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

.media__item {
  display: block;
  max-width: 100%;
  max-height: 32rem;
  margin: 0 auto;
}

.media--cover,
.media--cover .media__item {
  width: 100%;
  height: 100%;
  max-height: none;
}

.media--cover .media__item {
  object-fit: cover;
}

.media__shield {
  position: absolute;
  inset: 0;
}

.media__failed {
  margin: 0;
  padding: var(--space-6);
  text-align: center;
  font-size: var(--text-small);
  color: var(--color-text-muted);
}
</style>
