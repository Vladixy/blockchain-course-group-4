<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId } from "vue";

defineProps<{ text?: string; label?: string }>();

const id = useId();
const mark = ref<HTMLButtonElement | null>(null);
const body = ref<HTMLElement | null>(null);
const open = ref(false);
const above = ref(false);
// until click, Escape or outside press
let pinned = false;
let hovered = false;
let focused = false;
let closeTimer: number | undefined;

function lengthToken(name: string, fallback: number): number {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(name),
  );
  return Number.isFinite(value) ? value : fallback;
}

function place(): void {
  const anchor = mark.value?.getBoundingClientRect();
  const tip = body.value;
  if (anchor === undefined || tip === null || tip === undefined) return;
  const edge = lengthToken("--tip-edge", 8);
  const gap = lengthToken("--tip-gap", 6);
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;
  const viewWidth = document.documentElement.clientWidth;
  const viewHeight = window.innerHeight;
  // clamp inside the viewport
  const left = Math.max(edge, Math.min(anchor.left, viewWidth - width - edge));
  const roomBelow = viewHeight - anchor.bottom - gap - edge;
  const roomAbove = anchor.top - gap - edge;
  above.value = height > roomBelow && roomAbove > roomBelow;
  const top = above.value ? Math.max(edge, anchor.top - gap - height) : anchor.bottom + gap;
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

function onOutsidePress(event: PointerEvent): void {
  const target = event.target;
  if (
    target instanceof Node &&
    (mark.value?.contains(target) === true || body.value?.contains(target) === true)
  )
    return;
  hide();
}

function onDocumentKey(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  // close the tip only, not the dialog
  event.preventDefault();
  event.stopPropagation();
  hide();
}

function listen(on: boolean): void {
  const change = on ? window.addEventListener : window.removeEventListener;
  change("scroll", place, true);
  change("resize", place);
  if (on) {
    document.addEventListener("pointerdown", onOutsidePress, true);
    document.addEventListener("keydown", onDocumentKey, true);
  } else {
    document.removeEventListener("pointerdown", onOutsidePress, true);
    document.removeEventListener("keydown", onDocumentKey, true);
  }
}

function show(): void {
  window.clearTimeout(closeTimer);
  const tip = body.value;
  if (open.value || tip === null) return;
  open.value = true;
  // no popover api: fixed box via open class
  if (typeof tip.showPopover === "function" && !tip.matches(":popover-open")) tip.showPopover();
  place();
  void nextTick(place);
  listen(true);
}

function hide(): void {
  window.clearTimeout(closeTimer);
  pinned = false;
  if (!open.value) return;
  open.value = false;
  const tip = body.value;
  if (tip !== null && typeof tip.hidePopover === "function" && tip.matches(":popover-open"))
    tip.hidePopover();
  listen(false);
}

// lets the pointer move from mark into tip
function hideSoon(): void {
  window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(
    () => {
      if (!pinned && !hovered && !focused) hide();
    },
    lengthToken("--tip-linger", 120),
  );
}

function onEnter(event: PointerEvent): void {
  // touch: taps go through click
  if (event.pointerType === "touch") return;
  hovered = true;
  show();
}

function onLeave(): void {
  hovered = false;
  hideSoon();
}

function onFocus(): void {
  focused = true;
  // keyboard only, pointer focus gets a click
  if (mark.value?.matches(":focus-visible") === true) show();
}

function onBlur(): void {
  focused = false;
  hideSoon();
}

function onClick(): void {
  if (open.value && pinned) {
    hide();
    return;
  }
  pinned = true;
  show();
}

onBeforeUnmount(hide);
</script>

<template>
  <span class="tip">
    <button
      ref="mark"
      type="button"
      class="tip__mark"
      :class="{ 'tip__mark--open': open }"
      :aria-label="label ?? 'More information'"
      :aria-describedby="id"
      @pointerenter="onEnter"
      @pointerleave="onLeave"
      @focus="onFocus"
      @blur="onBlur"
      @click.stop.prevent="onClick"
    >
      <span aria-hidden="true">[?]</span>
    </button>
    <span
      :id="id"
      ref="body"
      role="tooltip"
      popover="manual"
      class="tip__body"
      :class="{ 'tip__body--open': open, 'tip__body--above': above }"
      @pointerenter="onEnter"
      @pointerleave="onLeave"
    >
      <slot>{{ text }}</slot>
    </span>
  </span>
</template>

<style scoped>
.tip {
  display: inline-flex;
  vertical-align: baseline;
}

.tip__mark {
  position: relative;
  padding: 0 var(--space-1);
  background: none;
  border: 0;
  border-radius: var(--radius-control);
  color: var(--color-text-muted);
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
  line-height: inherit;
  letter-spacing: 0;
  cursor: help;
  opacity: var(--tip-mark-opacity);
  transition:
    color var(--duration-fast),
    opacity var(--duration-fast);
}

.tip__mark:hover,
.tip__mark:focus-visible,
.tip__mark--open {
  color: var(--color-text-strong);
  opacity: 1;
}

.tip__body {
  /* reset popover and inherited styles */
  position: fixed;
  inset: auto;
  margin: 0;
  display: none;
  overflow: visible;
  box-sizing: border-box;
  width: max-content;
  max-width: min(var(--tip-max-width), calc(100vw - 2 * var(--tip-edge)));
  padding: var(--space-3) var(--space-4);
  background: var(--tip-bg);
  backdrop-filter: blur(var(--tip-blur));
  border: var(--border-width) solid var(--tip-line);
  border-radius: var(--radius-panel);
  box-shadow: var(--tip-shadow);
  color: var(--color-text-strong);
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
  line-height: var(--leading-text);
  letter-spacing: 0;
  text-align: left;
  text-transform: none;
  white-space: normal;
  cursor: auto;
  z-index: var(--z-tip);
  opacity: 0;
  transform: translateY(calc(-1 * var(--tip-travel)));
  transition:
    opacity var(--duration-slow) var(--tip-ease),
    transform var(--duration-slow) var(--tip-ease),
    overlay var(--duration-slow) allow-discrete,
    display var(--duration-slow) allow-discrete;
}

.tip__body--above {
  transform: translateY(var(--tip-travel));
}

.tip__body:popover-open,
.tip__body--open {
  display: block;
  opacity: 1;
  transform: none;
}

@starting-style {
  .tip__body:popover-open,
  .tip__body--open {
    opacity: 0;
    transform: translateY(calc(-1 * var(--tip-travel)));
  }

  .tip__body--above:popover-open,
  .tip__body--above.tip__body--open {
    transform: translateY(var(--tip-travel));
  }
}

.tip__body :deep(p),
.tip__body :deep(ul),
.tip__body :deep(ol),
.tip__body :deep(dl) {
  margin: 0;
  max-width: none;
}

.tip__body :deep(* + p),
.tip__body :deep(* + ul),
.tip__body :deep(* + ol),
.tip__body :deep(li + li) {
  margin-top: var(--space-2);
}

.tip__body :deep(ul),
.tip__body :deep(ol) {
  padding-left: var(--space-4);
}

.tip__body :deep(strong),
.tip__body :deep(dt) {
  color: var(--color-text-strong);
  font-weight: var(--weight-medium);
}

.tip__body :deep(dd) {
  margin: 0 0 var(--space-2);
  color: var(--color-text);
}

/* bigger touch target, mark stays small */
@media (pointer: coarse) {
  .tip__mark::after {
    content: "";
    position: absolute;
    inset: calc(-1 * var(--space-2));
  }
}

@media (prefers-reduced-motion: reduce) {
  .tip__body,
  .tip__body--above {
    transform: none;
  }
}

@media print {
  .tip {
    display: none;
  }
}
</style>
