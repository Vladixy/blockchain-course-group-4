<script setup lang="ts">
defineEmits<{ submit: [] }>();
</script>

<template>
  <form class="form" novalidate @submit.prevent="$emit('submit')">
    <slot />
    <div v-if="$slots['actions']" class="form__actions"><slot name="actions" /></div>
  </form>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  max-width: var(--measure);
}

.form__actions {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  flex-wrap: wrap;
  margin-top: var(--space-2);
}
</style>
