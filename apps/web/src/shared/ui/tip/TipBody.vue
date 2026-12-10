<script setup lang="ts">
defineProps<{ id: string; open: boolean; above: boolean }>();
</script>

<template>
  <span
    :id="id"
    role="tooltip"
    popover="manual"
    class="tip-body"
    :class="{ 'tip-body--open': open, 'tip-body--above': above }"
  >
    <slot />
  </span>
</template>

<style scoped>
.tip-body {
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

.tip-body--above {
  transform: translateY(var(--tip-travel));
}

.tip-body:popover-open,
.tip-body--open {
  display: block;
  opacity: 1;
  transform: none;
}

@starting-style {
  .tip-body:popover-open,
  .tip-body--open {
    opacity: 0;
    transform: translateY(calc(-1 * var(--tip-travel)));
  }

  .tip-body--above:popover-open,
  .tip-body--above.tip-body--open {
    transform: translateY(var(--tip-travel));
  }
}

.tip-body :deep(p),
.tip-body :deep(ul),
.tip-body :deep(ol),
.tip-body :deep(dl) {
  margin: 0;
  max-width: none;
}

.tip-body :deep(* + p),
.tip-body :deep(* + ul),
.tip-body :deep(* + ol),
.tip-body :deep(li + li) {
  margin-top: var(--space-2);
}

.tip-body :deep(ul),
.tip-body :deep(ol) {
  padding-left: var(--space-4);
}

.tip-body :deep(strong),
.tip-body :deep(dt) {
  color: var(--color-text-strong);
  font-weight: var(--weight-medium);
}

.tip-body :deep(dd) {
  margin: 0 0 var(--space-2);
  color: var(--color-text);
}

@media (prefers-reduced-motion: reduce) {
  .tip-body,
  .tip-body--above {
    transform: none;
  }
}

@media print {
  .tip-body {
    display: none;
  }
}
</style>
