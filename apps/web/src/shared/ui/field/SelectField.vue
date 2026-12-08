<script setup lang="ts">
import { useId } from "vue";
import DropdownSelect from "./DropdownSelect.vue";
import FieldShell from "./FieldShell.vue";

defineProps<{
  label: string;
  options: { value: string; label: string; disabled?: boolean }[];
  help?: string;
  error?: string;
  disabled?: boolean;
}>();
const model = defineModel<string>({ required: true });
const id = useId();
</script>

<template>
  <FieldShell :label="label" :for="id" :help="help" :error="error">
    <DropdownSelect
      :id="id"
      v-model="model"
      :options="options"
      :disabled="disabled"
      :invalid="Boolean(error)"
    />
  </FieldShell>
</template>
