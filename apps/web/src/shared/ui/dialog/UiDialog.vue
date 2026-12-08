<script setup lang="ts">
import { ref, watch } from "vue";

const props = defineProps<{ open: boolean; title: string }>();
const emit = defineEmits<{ close: [] }>();
const element = ref<HTMLDialogElement | null>(null);

watch(
  () => [props.open, element.value] as const,
  ([open, dialog]) => {
    if (dialog === null) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  },
  { immediate: true },
);
</script>

<template>
  <dialog
    ref="element"
    class="dialog"
    :aria-label="title"
    @close="emit('close')"
    @cancel.prevent="emit('close')"
  >
    <h2 class="dialog__title">{{ title }}</h2>
    <div class="dialog__body"><slot /></div>
    <div class="dialog__actions"><slot name="actions" /></div>
  </dialog>
</template>

<style scoped>
.dialog {
  width: min(calc(100vw - var(--space-8)), 40rem);
  padding: var(--space-6);
  /* denser, page text must not show through */
  background: var(--surface-overlay);
  border: var(--border-width) solid var(--line-section-hover);
  border-radius: var(--radius-panel);
  color: var(--color-text);
  -webkit-backdrop-filter: var(--surface-blur-overlay);
  backdrop-filter: var(--surface-blur-overlay);
}

.dialog::backdrop {
  background: var(--color-scrim);
  -webkit-backdrop-filter: var(--scrim-blur);
  backdrop-filter: var(--scrim-blur);
}

.dialog__title {
  margin-bottom: var(--space-4);
}

.dialog__actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: var(--space-6);
  flex-wrap: wrap;
  margin-top: var(--space-6);
}
</style>
