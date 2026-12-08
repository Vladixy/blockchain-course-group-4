<script setup lang="ts">
import { formatEth } from "@/shared/format";

// `strong`: the value being decided on
withDefaults(defineProps<{ wei: bigint | string | null | undefined; strong?: boolean }>(), {
  strong: false,
});
</script>

<template>
  <span class="amount" :class="{ 'amount--strong': strong }">{{
    wei === null || wei === undefined ? "-" : formatEth(wei)
  }}</span>
</template>

<style scoped>
.amount {
  white-space: nowrap;
}

.amount--strong {
  color: var(--color-text-strong);
}
</style>
