<script setup lang="ts">
import { useId } from "vue";
import FieldShell from "./FieldShell.vue";

withDefaults(
  defineProps<{
    label: string;
    help?: string;
    error?: string;
    optional?: boolean;
    type?: "text" | "email" | "search";
    maxlength?: number;
    placeholder?: string;
    disabled?: boolean;
    autocomplete?: string;
  }>(),
  { type: "text", disabled: false, autocomplete: "off" },
);
const model = defineModel<string>({ required: true });
const id = useId();
</script>

<template>
  <FieldShell :label="label" :for="id" :help="help" :error="error" :optional="optional">
    <input
      :id="id"
      v-model="model"
      class="control"
      :type="type"
      :maxlength="maxlength"
      :placeholder="placeholder || ' '"
      :disabled="disabled"
      :autocomplete="autocomplete"
    />
  </FieldShell>
</template>
