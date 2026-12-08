<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { formatDuration } from "@/shared/format";
import DropdownSelect from "./DropdownSelect.vue";
import FieldShell from "./FieldShell.vue";

// model in whole seconds
const props = defineProps<{ label: string; min: number; max: number; help?: string }>();
const model = defineModel<number>({ required: true });
const id = useId();

const UNITS = [
  { value: "60", label: "minutes" },
  { value: "3600", label: "hours" },
  { value: "86400", label: "days" },
];

function bestUnit(seconds: number): number {
  if (seconds % 86_400 === 0) return 86_400;
  return seconds % 3600 === 0 ? 3600 : 60;
}

const unit = ref(String(bestUnit(model.value)));
const amount = ref(String(model.value / Number(unit.value)));

watch([amount, unit], () => {
  const value = Number(amount.value);
  if (Number.isInteger(value) && value > 0) model.value = value * Number(unit.value);
});

const error = computed(() => {
  const value = Number(amount.value);
  if (!Number.isInteger(value) || value <= 0) return "Enter a whole number";
  if (model.value < props.min) return `At least ${formatDuration(props.min)}`;
  if (model.value > props.max) return `At most ${formatDuration(props.max)}`;
  return "";
});
</script>

<template>
  <FieldShell :label="label" :for="id" :help="help" :error="error">
    <div class="duration">
      <input
        :id="id"
        v-model="amount"
        class="control"
        placeholder=" "
        inputmode="numeric"
        autocomplete="off"
      />
      <DropdownSelect v-model="unit" :options="UNITS" :label="`${label} unit`" />
    </div>
  </FieldShell>
</template>

<style scoped>
.duration {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-2);
}
</style>
