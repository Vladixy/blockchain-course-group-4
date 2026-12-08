<script setup lang="ts">
import { useTemplateRef } from "vue";
import { useRevealRoot } from "./reveal";

withDefaults(defineProps<{ tone?: "neutral" | "ok" | "warn" | "danger"; title?: string }>(), {
  tone: "neutral",
  title: "",
});

// opens and closes smoothly when the caller's v-if toggles it
useRevealRoot(useTemplateRef<HTMLElement>("root"));
</script>

<template>
  <!-- unpadded wrapper: height animates to zero, caller classes land here -->
  <div ref="root" class="reveal">
    <div class="notice" :class="`notice--${tone}`" :role="tone === 'danger' ? 'alert' : 'status'">
      <p v-if="title" class="notice__title">{{ title }}</p>
      <div class="notice__body"><slot /></div>
    </div>
  </div>
</template>

<style scoped>
.notice {
  border: var(--border-width) solid var(--line-section);
  border-radius: var(--radius-panel);
  background: var(--surface-inset);
  padding: var(--space-3) var(--space-4);
}

.notice--ok {
  border-color: var(--line-ok);
}

.notice--warn {
  border-color: var(--line-warn);
}

.notice--danger {
  border-color: var(--line-danger);
}

.notice__title {
  margin: 0 0 var(--space-1);
  color: var(--color-text-strong);
  font-weight: var(--weight-medium);
}

.notice__body :deep(p:last-child) {
  margin-bottom: 0;
}

@media print {
  .notice {
    background: none;
    border-color: var(--color-print-text);
  }
}
</style>
