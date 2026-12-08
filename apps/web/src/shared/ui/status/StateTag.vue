<script setup lang="ts">
import { computed } from "vue";
import { STATE_LABELS } from "@group4/shared";

const props = defineProps<{ state: string }>();
const entry = computed(
  () => STATE_LABELS[props.state] ?? { label: props.state.replaceAll("_", " "), tone: "neutral" },
);
</script>

<template>
  <span class="tag" :class="`tag--${entry.tone}`" :data-state="state">[ {{ entry.label }} ]</span>
</template>

<style scoped>
.tag {
  font-size: var(--text-small);
  white-space: nowrap;
  color: var(--color-text);
}

.tag--ok {
  color: var(--color-ok);
}

.tag--warn {
  color: var(--color-warn);
}

.tag--danger {
  color: var(--color-danger);
}
</style>
