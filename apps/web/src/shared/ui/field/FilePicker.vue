<script setup lang="ts">
import { useId } from "vue";
import { formatBytes } from "@/shared/format";
import FieldShell from "./FieldShell.vue";

// adds files on every pick; the parent keeps the list
withDefaults(
  defineProps<{
    label: string;
    // per file, from /config
    maxBytes: number;
    accept?: string;
    help?: string;
    error?: string;
    disabled?: boolean;
    action?: string;
    note?: string;
  }>(),
  { action: "add files", note: "" }
);
const emit = defineEmits<{ pick: [files: File[]] }>();
const id = useId();

function pick(event: Event): void {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  // same file can be picked again after removing it
  input.value = "";
  if (files.length > 0) emit("pick", files);
}
</script>

<template>
  <FieldShell :label="label" :for="id" :help="help" :error="error">
    <div class="file">
      <input
        :id="id"
        class="file__input"
        type="file"
        multiple
        :accept="accept"
        :disabled="disabled"
        @change="pick"
      />
      <div class="control file__face" :class="{ 'control--disabled': disabled }" aria-hidden="true">
        <span class="file__action"
          ><span class="file__bracket">[</span>{{ action }}<span class="file__bracket">]</span></span
        >
        <span class="file__name">{{ note }}</span>
        <span class="file__limit">max {{ formatBytes(maxBytes) }} each</span>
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
}

.file__bracket,
.file__name,
.file__limit {
  color: var(--color-text-muted);
}

.file__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file__limit {
  flex: none;
}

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
