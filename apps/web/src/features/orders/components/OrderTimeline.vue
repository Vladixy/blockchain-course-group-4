<script setup lang="ts">
import { computed } from "vue";
import type { OrderDto } from "@group4/shared";
import { useChainClock } from "@/shared/chain";
import { formatTime } from "@/shared/format";
import { DeadlineCountdown, HashValue } from "@/shared/ui";
import { effectiveTime } from "../model/order-actions";
import { buildTimeline } from "../model/order-timeline";

const props = defineProps<{ order: OrderDto }>();
const clock = useChainClock();
const steps = computed(() =>
  buildTimeline(props.order, effectiveTime(props.order, clock.value.time)),
);

const MARKS = { done: "[x]", current: "[>]", upcoming: "[ ]", stopped: "[-]" } as const;
</script>

<template>
  <ol class="timeline" data-testid="order-timeline">
    <li
      v-for="step in steps"
      :key="step.key"
      class="step"
      :class="`step--${step.status}`"
      :data-step="step.key"
      :data-status="step.status"
      :aria-current="step.status === 'current' ? 'step' : undefined"
    >
      <span class="mark" aria-hidden="true">{{ MARKS[step.status] }}</span>
      <div class="body">
        <p class="label">{{ step.label }}</p>
        <p v-if="step.note" class="detail">{{ step.note }}</p>
        <p v-if="step.event" class="detail">
          {{ formatTime(step.event.blockTime) }} · block {{ step.event.blockNumber }}<br />
          tx <HashValue :value="step.event.txHash" />
        </p>
        <p v-else-if="step.serverTime && step.status === 'done'" class="detail">
          {{ formatTime(step.serverTime) }}
        </p>
        <p v-if="step.deadline" class="detail detail--deadline">
          <DeadlineCountdown
            v-if="step.deadline.chainTime"
            :deadline="step.deadline.at"
            :label="step.deadline.label"
          />
          <template v-else>{{ step.deadline.label }} {{ formatTime(step.deadline.at) }}</template>
        </p>
      </div>
    </li>
  </ol>
</template>

<style scoped>
.timeline {
  list-style: none;
  margin: 0;
  padding: 0;
}

.step {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-left: var(--border-width) solid var(--color-line);
  padding-left: var(--space-3);
  color: var(--color-text-muted);
}

.step--done {
  color: var(--color-text);
}

.step--current {
  border-left-color: var(--color-text-strong);
  color: var(--color-text-strong);
}

.step--stopped {
  border-left-color: var(--color-danger);
  color: var(--color-danger);
}

.mark {
  font-size: var(--text-small);
}

.label {
  margin: 0;
  font-weight: var(--weight-medium);
}

.detail {
  margin: var(--space-1) 0 0;
  color: var(--color-text-muted);
  font-size: var(--text-small);
}

.detail--deadline {
  color: var(--color-text);
}
</style>
