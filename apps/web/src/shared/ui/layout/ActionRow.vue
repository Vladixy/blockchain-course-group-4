<template>
  <div class="row"><slot /></div>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: var(--space-4) var(--space-6);
  flex-wrap: wrap;
}
</style>
