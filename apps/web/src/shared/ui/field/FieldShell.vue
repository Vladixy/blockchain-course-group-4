<script setup lang="ts">
import InfoTip from "../tip/InfoTip.vue";

defineProps<{ label: string; for: string; help?: string; error?: string; optional?: boolean }>();
</script>

<template>
  <div class="field" :class="{ 'field--error': error }">
    <div class="field__head">
      <label class="field__label" :for="$props.for">
        {{ label }} <span v-if="optional" class="field__optional">(optional)</span>
      </label>
      <!-- outside label, else label clicks press it -->
      <InfoTip v-if="help" :text="help" :label="`About ${label}`" />
    </div>
    <slot />
    <p v-if="error" class="field__error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.field__head {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
}

.field__label {
  color: var(--color-text-muted);
  font-size: var(--text-small);
  transition: color var(--duration-control) var(--ease-control);
}

.field:focus-within .field__label {
  color: var(--color-text);
}

.field__optional {
  font-size: var(--text-small);
}

.field__error {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-danger);
}

.field :deep(.control) {
  --line: var(--control-line-filled);
  --fill: var(--control-fill);

  appearance: none;
  width: 100%;
  min-height: var(--control-height);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  background: var(--fill);
  border: var(--border-width) solid var(--line);
  border-radius: var(--control-radius);
  /* transparent, survives forced-colours mode */
  outline: var(--focus-width) solid transparent;
  outline-offset: 0;
  color: var(--color-text-strong);
  transition:
    border-color var(--duration-control) var(--ease-control),
    background-color var(--duration-control) var(--ease-control),
    box-shadow var(--duration-control) var(--ease-control),
    opacity var(--duration-control) var(--ease-control);
}

/* empty: quieter line */
.field :deep(.control:placeholder-shown) {
  --line: var(--control-line);
}

.field :deep(.control::placeholder) {
  color: var(--color-text-muted);
  opacity: 1;
}

/* hide native search decorations */
.field :deep(.control::-webkit-search-cancel-button),
.field :deep(.control::-webkit-search-decoration) {
  appearance: none;
}

@media (hover: hover) {
  .field :deep(.control:hover) {
    --line: var(--control-line-hover);
    --fill: var(--control-fill-hover);
  }
}

.field :deep(.control:focus),
.field :deep(.control--focus) {
  --line: var(--control-line-focus);
  --fill: var(--control-fill-focus);

  outline-color: transparent;
  box-shadow: var(--control-glow);
}

.field.field--error :deep(.control) {
  --line: var(--color-danger);
}

.field.field--error :deep(.control:focus),
.field.field--error :deep(.control--focus) {
  box-shadow: var(--control-glow-danger);
}

.field :deep(.control:disabled),
.field :deep(.control--disabled) {
  --line: var(--control-line-disabled);
  --fill: transparent;

  color: var(--color-text-muted);
  cursor: not-allowed;
  opacity: var(--control-disabled-opacity);
}

.field :deep(textarea.control) {
  min-height: calc(var(--control-height) * 3);
  resize: vertical;
  line-height: var(--leading-text);
  scrollbar-width: thin;
  scrollbar-color: var(--control-line-hover) transparent;
}
</style>
