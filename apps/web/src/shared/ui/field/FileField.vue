<script setup lang="ts">
import { computed, useId } from "vue";
import { formatBytes } from "@/shared/format";
import FieldShell from "./FieldShell.vue";

const props = defineProps<{
  label: string;
  // bytes, from /config
  maxBytes: number;
  accept?: string;
  help?: string;
  optional?: boolean;
  disabled?: boolean;
}>();
const model = defineModel<File | null>({ required: true });
const id = useId();

const tooLarge = computed(() => model.value !== null && model.value.size > props.maxBytes);
const error = computed(() =>
  tooLarge.value
    ? `This file is ${formatBytes(model.value?.size ?? 0)}; the limit is ${formatBytes(props.maxBytes)}`
    : "",
);

function pick(event: Event): void {
  // change always targets the input
  const input = event.target as HTMLInputElement;
  model.value = input.files?.[0] ?? null;
}
</script>

<template>
  <FieldShell :label="label" :for="id" :help="help" :error="error" :optional="optional">
    <!-- invisible native input over the face, keeps click/keys/drop -->
    <div class="file">
      <input
        :id="id"
        class="file__input"
        type="file"
        :accept="accept"
        :disabled="disabled"
        @change="pick"
      />
      <div class="control file__face" :class="{ 'control--disabled': disabled }" aria-hidden="true">
        <span class="file__action"
          ><span class="file__bracket">[</span>choose file<span class="file__bracket">]</span></span
        >
        <span v-if="model" class="file__name"
          >{{ model.name }} · {{ formatBytes(model.size) }}</span
        >
        <span v-else class="file__name file__name--none">none chosen</span>
        <span class="file__limit">max {{ formatBytes(maxBytes) }}</span>
      </div>
    </div>
  </FieldShell>
</template>

<style scoped>
.file {
  position: relative;
}

.file__input {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}

.file__input:disabled {
  cursor: not-allowed;
}

/* button part has its own cursor */
.file__input::file-selector-button {
  cursor: inherit;
}

.file__face {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font-size: var(--text-small);
}

.file__action {
  flex: none;
  color: var(--color-text);
  transition: color var(--duration-control) var(--ease-control);
}

.file__bracket {
  color: var(--color-text-muted);
}

.file__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file__name--none,
.file__limit {
  color: var(--color-text-muted);
}

.file__limit {
  flex: none;
}

/* face mirrors the input's states */
@media (hover: hover) {
  .file__input:hover:not(:disabled) + .file__face {
    --line: var(--control-line-hover);
    --fill: var(--control-fill-hover);
  }

  .file__input:hover:not(:disabled) + .file__face .file__action {
    color: var(--color-text-strong);
  }
}

.file__input:focus-visible + .file__face {
  --line: var(--control-line-focus);
  --fill: var(--control-fill-focus);

  box-shadow: var(--control-glow);
}
</style>
