<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { formatEth, parseEth } from "@/shared/format";
import FieldShell from "./FieldShell.vue";

// model: wei string, null if invalid; no floats
const props = defineProps<{ label: string; help?: string; error?: string; disabled?: boolean }>();
const model = defineModel<string | null>({ required: true });
const id = useId();
const text = ref(model.value === null ? "" : formatEth(model.value, false));

watch(text, (value) => {
  const wei = parseEth(value);
  model.value = wei !== null && wei > 0n ? wei.toString() : null;
});
watch(model, (value) => {
  if (value !== null && parseEth(text.value)?.toString() !== value)
    text.value = formatEth(value, false);
});

const shownError = computed(() => {
  if (props.error) return props.error;
  return text.value.trim() !== "" && model.value === null
    ? "Enter a positive amount, for example 0.5"
    : "";
});
</script>

<template>
  <FieldShell :label="label" :for="id" :help="help" :error="shownError">
    <div class="eth">
      <input
        :id="id"
        v-model="text"
        class="control"
        inputmode="decimal"
        autocomplete="off"
        placeholder="0.0"
        :disabled="disabled"
      />
      <span class="eth__unit">ETH</span>
    </div>
  </FieldShell>
</template>

<style scoped>
.eth {
  position: relative;
}

/* room for the unit */
.eth input.control {
  padding-right: calc(var(--space-3) * 2 + 3ch);
}

.eth__unit {
  transition: color var(--duration-control) var(--ease-control);
  position: absolute;
  right: var(--space-3);
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-text-muted);
  font-size: var(--text-small);
  pointer-events: none;
}

.eth input.control:focus + .eth__unit {
  color: var(--color-text);
}
</style>
