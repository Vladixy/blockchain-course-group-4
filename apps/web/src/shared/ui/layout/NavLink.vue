<script setup lang="ts">
import { RouterLink } from "vue-router";
import type { RouteLocationRaw } from "vue-router";

defineProps<{ to: RouteLocationRaw }>();
</script>

<template>
  <RouterLink class="nav" :to="to" active-class="nav--active">[<slot />]</RouterLink>
</template>

<style scoped>
.nav {
  font-size: var(--text-small);
  color: var(--color-text-muted);
}

.nav:hover,
.nav--active {
  color: var(--color-text-strong);
}
</style>
