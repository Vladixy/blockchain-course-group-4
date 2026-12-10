<script setup lang="ts">
import { computed, ref, useId } from "vue";
import TipBody from "./TipBody.vue";
import { useTip } from "./use-tip";

defineProps<{ text?: string; label?: string }>();

const id = useId();
const mark = ref<HTMLButtonElement | null>(null);
const bodyPart = ref<InstanceType<typeof TipBody> | null>(null);
const body = computed<HTMLElement | null>(() => (bodyPart.value?.$el as HTMLElement | undefined) ?? null);
const tip = useTip(mark, body);
const open = tip.open;
const above = tip.above;

function onFocus(): void {
  // keyboard only, pointer focus gets a click
  tip.focus(mark.value?.matches(":focus-visible") === true);
}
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
      @pointerenter="tip.enter"
      @pointerleave="tip.leave"
      @focus="onFocus"
      @blur="tip.blur"
      @click.stop.prevent="tip.press"
    >
      <span aria-hidden="true">[?]</span>
    </button>
    <TipBody
      :id="id"
      ref="bodyPart"
      :open="open"
      :above="above"
      @pointerenter="tip.enter"
      @pointerleave="tip.leave"
    >
      <slot>{{ text }}</slot>
    </TipBody>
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

/* bigger touch target, mark stays small */
@media (pointer: coarse) {
  .tip__mark::after {
    content: "";
    position: absolute;
    inset: calc(-1 * var(--space-2));
  }
}

@media print {
  .tip {
    display: none;
  }
}
</style>
