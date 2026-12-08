<script setup lang="ts">
import { computed, inject, onBeforeUnmount, provide, reactive, ref, useId, watch } from "vue";
import type { IconName } from "../icon";
import SideNavItem from "./SideNavItem.vue";
import { sideNavGroupKey, sideNavKey, tokenTime } from "./side-nav";

// count: children's open things, dot on the head icon
withDefaults(defineProps<{ icon: IconName; label: string; count?: number }>(), { count: 0 });

const nav = inject(sideNavKey, undefined);
const bodyId = useId();
const wanted = ref(false);
const activeChildren = reactive(new Set<symbol>());
let timer: number | undefined;
let pointer = "mouse";

provide(sideNavGroupKey, {
  report(child, active) {
    if (active) activeChildren.add(child);
    else activeChildren.delete(child);
  },
});

const compact = computed(() => nav?.compact.value ?? false);
// drawer: always open; rail: only with labels
const shown = computed(() => compact.value || (wanted.value && (nav?.open.value ?? true)));
const current = computed(() => activeChildren.size > 0);

function now(open: boolean): void {
  window.clearTimeout(timer);
  wanted.value = open;
}

function onPointerEnter(event: PointerEvent): void {
  // delay so sweeping the rail opens nothing
  if (event.pointerType !== "mouse") return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => (wanted.value = true), tokenTime("--sidebar-group-open-delay"));
}

function onPointerLeave(): void {
  // open group stays, so rows below don't move
  window.clearTimeout(timer);
}

function onFocusIn(event: FocusEvent): void {
  if (event.target instanceof HTMLElement && event.target.matches(":focus-visible")) now(true);
}

function onHeadClick(): void {
  nav?.expand();
  // only a tap can close it again
  now(pointer === "mouse" ? true : !wanted.value);
}

// collapsing closes every group
watch(
  () => nav?.open.value,
  (open) => {
    if (open === false) now(false);
  },
);

onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<template>
  <div
    class="group"
    :class="{ 'group--open': shown }"
    data-sidenav-row
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @pointerdown.capture="pointer = $event.pointerType"
    @focusin="onFocusIn"
  >
    <SideNavItem
      head
      :icon="icon"
      :label="label"
      :count="count"
      :expanded="shown"
      :current="current"
      :aria-controls="bodyId"
      @click="onHeadClick"
    />
    <div :id="bodyId" class="group__body">
      <div class="group__list" role="group" :aria-label="label">
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* grid row 0fr to 1fr, glides and reverses */
.group__body {
  display: grid;
  grid-template-rows: 0fr;
  visibility: hidden;
  transition:
    grid-template-rows var(--sidebar-group-duration) var(--sidebar-ease),
    visibility 0s var(--sidebar-group-duration);
}

.group--open .group__body {
  grid-template-rows: 1fr;
  visibility: visible;
  transition-delay: 0s;
}

.group__list {
  position: relative;
  min-height: 0;
  overflow: hidden;
  opacity: 0;
  translate: 0 calc(-1 * var(--sidebar-reveal-shift) / 2);
  transition:
    opacity var(--duration-slow),
    translate var(--sidebar-group-duration) var(--sidebar-ease);
}

.group--open .group__list {
  opacity: 1;
  translate: 0 0;
}

/* hairline down the children */
.group__list::before {
  content: "";
  position: absolute;
  inset-block: var(--space-1);
  inset-inline-start: calc(var(--sidebar-rail-width) / 2);
  border-inline-start: var(--border-width) solid var(--sidebar-line);
}

@media (prefers-reduced-motion: reduce) {
  .group__body,
  .group__list {
    transition: none;
  }
}
</style>
