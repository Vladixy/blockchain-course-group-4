<script setup lang="ts">
import { InfoTip } from "../tip";

withDefaults(
  defineProps<{
    label?: string;
    hint?: string;
    tone?: "surface" | "raised";
    interactive?: boolean;
  }>(),
  {
    label: "",
    hint: "",
    tone: "surface",
    interactive: false,
  },
);
</script>

<template>
  <section class="panel" :class="[`panel--${tone}`, { 'panel--interactive': interactive }]">
    <header v-if="label || $slots['actions']" class="panel__head">
      <div v-if="label" class="panel__heading">
        <h2 class="panel__label">{{ label }}</h2>
        <InfoTip v-if="$slots['hint']" :label="`About ${label}`"><slot name="hint" /></InfoTip>
        <InfoTip v-else-if="hint" :text="hint" :label="`About ${label}`" />
      </div>
      <div class="panel__actions"><slot name="actions" /></div>
    </header>
    <slot />
  </section>
</template>

<style scoped>
.panel {
  /* nested standalone surfaces draw nothing */
  --standalone-fill: transparent;
  --standalone-line: transparent;
  --standalone-pad: 0;
  --standalone-blur: none;

  position: relative;
  background: var(--surface-section);
  border: var(--border-width) solid var(--line-section);
  border-radius: var(--radius-panel);
  padding: var(--space-4) var(--space-6) var(--space-6);
  min-width: 0;
  /* readable over the bright figure */
  -webkit-backdrop-filter: var(--surface-blur);
  backdrop-filter: var(--surface-blur);
  transition:
    background-color var(--duration-slow),
    border-color var(--duration-slow);
}

.panel--raised {
  background: var(--surface-inset);
}

.panel--interactive:hover,
.panel--interactive:focus-within {
  background: var(--surface-section-hover);
}

/* blur stacks; lift so popups aren't covered */
.panel:hover,
.panel:focus-within {
  z-index: var(--z-section-active);
  border-color: var(--line-section-hover);
}

/* nested panel: no second blur */
.panel :deep(.panel) {
  background: var(--surface-inset);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}

.panel__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.panel__heading {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
}

/* size and colour from base h2 */
.panel__label {
  min-width: 0;
  overflow-wrap: anywhere;
}

.panel__actions {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
}

@media (max-width: 720px) {
  .panel {
    padding: var(--space-4);
  }
}

@media print {
  .panel {
    background: none;
    border-color: var(--color-print-text);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
