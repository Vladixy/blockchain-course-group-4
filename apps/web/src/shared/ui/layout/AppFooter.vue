<script setup lang="ts">
import { RouterLink } from "vue-router";
import type { RouteLocationRaw } from "vue-router";
import { LogoMark } from "../logo";

// `course` unused, kept for old callers
defineProps<{ about: RouteLocationRaw; course?: string; note: string }>();
</script>

<template>
  <footer class="footer">
    <div class="footer__row">
      <LogoMark size="small" />
      <span class="footer__note">{{ note }}</span>
      <RouterLink :to="about">[about]</RouterLink>
    </div>
  </footer>
</template>

<style scoped>
.footer {
  margin-top: var(--space-16);
  border-top: var(--border-width) solid var(--color-line);
  background: var(--color-bg);
}

.footer__row {
  display: flex;
  align-items: baseline;
  gap: var(--space-2) var(--space-6);
  flex-wrap: wrap;
  padding: var(--space-4) var(--page-gutter);
  color: var(--color-text-muted);
  font-size: var(--text-small);
}

.footer__note {
  flex: 1;
  min-width: 12rem;
}

@media print {
  .footer {
    display: none;
  }
}
</style>
