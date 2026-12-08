<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import forwardStillUrl from "@/assets/models/backdrop-still-forward.webp";
import stillUrl from "@/assets/models/backdrop-still.webp";
import type { BackdropScene } from "./backdrop-scene";
import { startBackdropMotion, type BackdropMotion } from "./backdrop-motion";
import {
  FIGURE_HEIGHT,
  FIGURE_HEIGHT_SHARE,
  FIGURE_WIDTH,
  FIGURE_WIDTH_SHARE,
  FORWARD_SHIFT,
  STILL_HEIGHT,
  STILL_WIDTH,
} from "./backdrop-view";

const props = defineProps<{
  // fainter and calmer on working pages
  dim: boolean;
  // landing pose, null until first page known
  forward: boolean | null;
}>();

// shifted by the same rule as the live camera
const stillStyle = {
  "--forward-shift": `${FORWARD_SHIFT * 100}vw`,
  "--figure-width": `min(${((FIGURE_HEIGHT_SHARE * FIGURE_WIDTH) / FIGURE_HEIGHT) * 100}vh, ${FIGURE_WIDTH_SHARE * 100}vw)`,
};
const still = computed(() => (props.forward === true ? forwardStillUrl : stillUrl));

// fetch three.js anyway after this
const IDLE_TIMEOUT_MS = 2000;
const IDLE_FALLBACK_MS = 300;

const canvas = ref<HTMLCanvasElement | null>(null);
const live = ref(false);

let scene: BackdropScene | null = null;
let motion: BackdropMotion | null = null;
let cancelIdle: (() => void) | null = null;
let unmounted = false;
let loading = false;
let reducedMotion: MediaQueryList | null = null;
let wideLayout: MediaQueryList | null = null;

function readToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// sidebar rail covers left edge when wide
function leftInset(): number {
  if (!wideLayout?.matches) return 0;
  const width = Number.parseFloat(readToken("--sidebar-rail-width"));
  return Number.isFinite(width) ? width : 0;
}

// skip fetching three.js without webgl 2
function hasWebGL2(): boolean {
  const context = document.createElement("canvas").getContext("webgl2");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return context !== null;
}

function whenIdle(callback: () => void): () => void {
  // safari has no requestIdleCallback
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
    return () => window.cancelIdleCallback(handle);
  }
  const handle = window.setTimeout(callback, IDLE_FALLBACK_MS);
  return () => window.clearTimeout(handle);
}

function stopMotion(): void {
  motion?.dispose();
  motion = null;
}

function stopLive(): void {
  stopMotion();
  scene?.dispose();
  scene = null;
  live.value = false;
}

function startMotion(): void {
  const element = canvas.value;
  if (scene === null || element === null) return;
  stopMotion();
  motion = startBackdropMotion(element, scene, {
    still: reducedMotion?.matches ?? false,
    calm: props.dim,
    forward: props.forward === true,
    leftInset,
    onFirstFrame: () => {
      live.value = true;
    },
  });
}

async function startLive(): Promise<void> {
  cancelIdle = null;
  if (unmounted || loading || scene !== null || !hasWebGL2()) return;
  loading = true;
  try {
    const { createBackdropScene } = await import("./backdrop-scene");
    const element = canvas.value;
    if (unmounted || element === null) return;
    const created = await createBackdropScene(element, {
      colours: {
        figure: readToken("--color-figure"),
        keyLight: readToken("--backdrop-key-light"),
        rimLight: readToken("--backdrop-rim-light"),
        waveLight: readToken("--backdrop-wave-light"),
        fogDark: readToken("--color-bg"),
        fogMid: readToken("--color-bg-raised"),
        fogLight: readToken("--color-surface"),
      },
      onContextLost: stopLive,
    });
    if (unmounted) {
      created.dispose();
      return;
    }
    scene = created;
    startMotion();
  } catch {
    // still image stays, by design
    stopLive();
  } finally {
    loading = false;
  }
}

// after first paint and idle, never blocks pages
function scheduleLive(): void {
  const frame = window.requestAnimationFrame(() => {
    cancelIdle = whenIdle(() => void startLive());
  });
  cancelIdle = () => window.cancelAnimationFrame(frame);
}

watch(
  () => props.dim,
  (dim) => motion?.setCalm(dim),
);
watch(
  () => props.forward,
  (forward, before) => {
    if (forward !== null) motion?.setForward(forward, before === null);
  },
);

onMounted(() => {
  reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  // restart toggles moving vs resting frame
  reducedMotion.addEventListener("change", startMotion);
  wideLayout = window.matchMedia(`(min-width: ${readToken("--stack-breakpoint")})`);
  scheduleLive();
});

onBeforeUnmount(() => {
  unmounted = true;
  cancelIdle?.();
  reducedMotion?.removeEventListener("change", startMotion);
  stopLive();
});
</script>

<template>
  <div
    class="backdrop"
    :class="{ 'backdrop--dim': dim, 'backdrop--live': live }"
    aria-hidden="true"
  >
    <img
      v-if="forward !== null"
      class="backdrop__still"
      :class="{ 'backdrop__still--forward': forward }"
      :style="stillStyle"
      :src="still"
      :width="STILL_WIDTH"
      :height="STILL_HEIGHT"
      alt=""
      decoding="async"
    />
    <canvas ref="canvas" class="backdrop__canvas"></canvas>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  /* negative z-index would hide under body background */
  z-index: var(--z-backdrop);
  overflow: hidden;
  pointer-events: none;
  opacity: var(--backdrop-opacity-full);
  transition: opacity var(--duration-slow);
}

/* fade keeps the scene whole, only quieter */
.backdrop--dim {
  opacity: var(--backdrop-opacity-dim);
}

.backdrop__still,
.backdrop__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transition: opacity var(--duration-slow);
}

/* 16:9 still, cover crop matches the camera */
.backdrop__still {
  object-fit: cover;
}

/* shift like the camera, capped by free room */
.backdrop__still--forward {
  --still-inset: 0px;
  --still-shift: min(
    var(--forward-shift),
    max(0px, (100vw - var(--still-inset) - var(--figure-width)) / 2)
  );
  transform: translateX(var(--still-shift));
  mask-image: linear-gradient(to right, transparent, #000 var(--still-shift));
}

.backdrop__canvas {
  opacity: 0;
}

.backdrop--live .backdrop__canvas {
  opacity: 1;
}

.backdrop--live .backdrop__still {
  opacity: 0;
}

/* centre beside the sidebar rail, like the camera */
@media (min-width: 720px) {
  .backdrop__still {
    object-position: calc(50% + var(--sidebar-rail-width) / 2) 50%;
  }

  .backdrop__still--forward {
    --still-inset: var(--sidebar-rail-width);
  }
}

@media print {
  .backdrop {
    display: none;
  }
}
</style>
