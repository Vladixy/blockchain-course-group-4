<template>
  <dl class="list"><slot /></dl>
</template>

<style scoped>
.list {
  display: grid;
  /* label column at most 45% */
  grid-template-columns: fit-content(45%) minmax(0, 1fr);
  gap: var(--space-2) var(--space-4);
  margin: 0;
}

.list :deep(dt) {
  color: var(--color-text-muted);
  font-size: var(--text-small);
}

.list :deep(dd) {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

@media (max-width: 720px) {
  .list {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .list :deep(dd) {
    margin-bottom: var(--space-3);
  }
}
</style>
