<script setup lang="ts">
// cards need a `key` for the transitions
</script>

<template>
  <TransitionGroup tag="div" class="grid" name="appear"><slot /></TransitionGroup>
</template>

<style scoped>
.grid {
  display: grid;
  /* min(100%) avoids overflow when narrow */
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--card-min-width)), 1fr));
  gap: var(--space-4);
}
</style>
