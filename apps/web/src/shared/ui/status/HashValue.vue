<script setup lang="ts">
import { ref } from "vue";
import { shortHash } from "@/shared/format";

const props = withDefaults(defineProps<{ value: string; full?: boolean }>(), { full: false });
const copied = ref(false);

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.value);
    copied.value = true;
    window.setTimeout(() => (copied.value = false), 1500);
  } catch {
    // refused, full value still in title
  }
}
</script>

<template>
  <span class="hash">
    <span class="value" :class="{ 'value--full': full }" :title="value">{{
      full ? value : shortHash(value)
    }}</span>
    <button type="button" class="copy" :aria-label="`Copy ${value}`" @click.stop="copy">
      [{{ copied ? "copied" : "copy" }}]
    </button>
  </span>
</template>

<style scoped>
.hash {
  font-size: var(--text-small);
  white-space: nowrap;
}

.value {
  color: var(--color-text);
}

/* full hash outgrows phones, break anywhere */
.hash:has(.value--full) {
  white-space: normal;
}

.value--full {
  overflow-wrap: anywhere;
}

.hash:has(.value:only-child) {
  white-space: normal;
}

.copy {
  margin-left: var(--space-1);
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-text-muted);
  font-size: var(--text-small);
  cursor: pointer;
}

.copy:hover {
  color: var(--color-text-strong);
}

@media print {
  .copy {
    display: none;
  }
}
</style>
