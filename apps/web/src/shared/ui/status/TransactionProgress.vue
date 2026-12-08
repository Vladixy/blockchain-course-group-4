<script setup lang="ts">
import { computed } from "vue";
import type { TransactionState } from "@/shared/chain";
import HashValue from "./HashValue.vue";

const props = defineProps<{ state: TransactionState }>();

const HEADINGS: Record<TransactionState["stage"], string> = {
  idle: "",
  checking: "Checking",
  requested: "Waiting for your wallet",
  rejected: "Not sent",
  sent: "Sent, not yet mined",
  mined: "Confirmed",
  reverted: "Reverted",
  replaced: "Cancelled or replaced",
  uncertain: "Outcome unknown",
};

// success only for mined
const tone = computed(() => {
  const stage = props.state.stage;
  if (stage === "mined") return "ok";
  if (stage === "reverted" || stage === "replaced") return "danger";
  if (stage === "rejected" || stage === "uncertain") return "warn";
  return "pending";
});
const working = computed(() => ["checking", "requested", "sent"].includes(props.state.stage));
</script>

<template>
  <div
    v-if="state.stage !== 'idle'"
    class="progress"
    :class="`progress--${tone}`"
    role="status"
    :data-stage="state.stage"
  >
    <p class="heading">
      {{ state.label }}: {{ HEADINGS[state.stage] }}
      <span v-if="working" class="cursor" aria-hidden="true">█</span>
    </p>
    <p class="message">{{ state.message }}</p>
    <p v-if="state.hash" class="detail">
      Transaction <HashValue :value="state.hash" />
      <template v-if="state.blockNumber !== null"> · block {{ state.blockNumber }}</template>
    </p>
  </div>
</template>

<style scoped>
.progress {
  /* line and heading carry the state colour */
  border: var(--border-width) solid var(--line-section);
  border-radius: var(--radius-panel);
  background: var(--surface-inset);
  padding: var(--space-3) var(--space-4);
  transition: border-color var(--duration-slow);
}

.progress--ok {
  border-color: var(--line-ok);
}

.progress--warn {
  border-color: var(--line-warn);
}

.progress--danger {
  border-color: var(--line-danger);
}

.progress--ok .heading {
  color: var(--color-ok);
}

.progress--warn .heading {
  color: var(--color-warn);
}

.progress--danger .heading {
  color: var(--color-danger);
}

.heading {
  margin: 0 0 var(--space-1);
  font-size: var(--text-small);
  color: var(--color-text-strong);
}

.message,
.detail {
  margin: 0;
}

.detail {
  margin-top: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-small);
}

.cursor {
  animation: blink var(--blink) steps(1) infinite;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}
</style>
