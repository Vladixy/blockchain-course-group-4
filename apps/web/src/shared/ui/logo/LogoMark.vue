<script setup lang="ts">
import { APP_NAME } from "@group4/shared";

withDefaults(defineProps<{ size?: "large" | "medium" | "small" }>(), {
  size: "medium",
});

// word split off so the rail can show #4 alone
const split = APP_NAME.indexOf("#");
const word = split < 0 ? "" : APP_NAME.slice(0, split);
const number = split < 0 ? APP_NAME : APP_NAME.slice(split);
</script>

<template>
  <span class="logo" :class="`logo--${size}`"
    ><span class="logo__word">{{ word }}</span
    >{{ number }}</span
  >
</template>

<style scoped>
.logo {
  font-weight: var(--weight-logo);
  letter-spacing: var(--logo-tracking);
  color: var(--color-logo);
  text-shadow: var(--logo-glow);
  line-height: var(--leading-heading);
  white-space: nowrap;
}

.logo--large {
  font-size: var(--text-title);
}

.logo--medium {
  font-size: var(--text-heading);
}

.logo--small {
  font-size: var(--text-small);
  text-shadow: var(--logo-glow-weak);
}

@media print {
  .logo {
    color: var(--color-print-text);
    text-shadow: none;
  }
}
</style>
