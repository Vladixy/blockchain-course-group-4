<script setup lang="ts">
withDefaults(defineProps<{ label?: string }>(), { label: "Loading" });
</script>

<template>
  <p class="loading" role="status">{{ label }} <span class="cursor" aria-hidden="true">█</span></p>
</template>

<style scoped>
.loading {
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
