<script setup lang="ts">
import { useId } from "vue";
import FieldShell from "./FieldShell.vue";

withDefaults(
  defineProps<{
    label: string;
    help?: string;
    error?: string;
    optional?: boolean;
    maxlength?: number;
    rows?: number;
    disabled?: boolean;
  }>(),
  { rows: 5, disabled: false },
);
const model = defineModel<string>({ required: true });
const id = useId();
</script>

<template>
  <FieldShell :label="label" :for="id" :help="help" :error="error" :optional="optional">
    <!-- blank placeholder lets css detect empty -->
    <textarea
      :id="id"
      v-model="model"
      class="control"
      placeholder=" "
      :rows="rows"
      :maxlength="maxlength"
      :disabled="disabled"
    ></textarea>
    <p v-if="maxlength" class="count" :class="{ 'count--full': model.length >= maxlength }">
      {{ model.length }} / {{ maxlength }}
    </p>
  </FieldShell>
</template>

<style scoped>
.count {
  margin: 0;
  max-width: none;
  text-align: right;
  font-size: var(--text-small);
  color: var(--color-text-muted);
  transition: color var(--duration-control) var(--ease-control);
}

.count--full {
  color: var(--color-warn);
}
</style>
