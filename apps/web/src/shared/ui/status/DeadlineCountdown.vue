<script setup lang="ts">
import { computed } from "vue";
import { useChainClock } from "@/shared/chain";
import { formatDuration, formatTime } from "@/shared/format";

// chain time, updates per block
const props = defineProps<{ deadline: number; label?: string }>();
const clock = useChainClock();
const left = computed(() => props.deadline - clock.value.time);
const known = computed(() => clock.value.time > 0);
</script>

<template>
  <span
    class="deadline"
    :class="{
      'deadline--passed': known && left < 0,
      'deadline--close': known && left >= 0 && left < 3600,
    }"
  >
    <!-- space inside the interpolation: vue drops a trailing text space -->
    <span v-if="label" class="deadline__label">{{ `${label} ` }}</span>
    <span>{{ formatTime(deadline) }}</span>
    <span v-if="known" class="deadline__left">
      · {{ left >= 0 ? `${formatDuration(left)} left` : `passed ${formatDuration(-left)} ago` }}
    </span>
  </span>
</template>

<style scoped>
.deadline__label {
  color: var(--color-text-muted);
}

.deadline__left {
  font-size: var(--text-small);
}

.deadline--close .deadline__left {
  color: var(--color-warn);
}

.deadline--passed .deadline__left {
  color: var(--color-danger);
}
</style>
