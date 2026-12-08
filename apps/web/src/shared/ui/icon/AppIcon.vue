<script setup lang="ts">
import type { IconName } from "./icon-names";

withDefaults(defineProps<{ name: IconName; size?: "default" | "small" }>(), { size: "default" });
</script>

<template>
  <svg
    class="icon"
    :class="`icon--${size}`"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <template v-if="name === 'market'">
      <path d="M4 9.5 5.5 4h13L20 9.5" />
      <path d="M4 9.5a2.67 2.67 0 0 0 5.33 0 2.67 2.67 0 0 0 5.34 0 2.67 2.67 0 0 0 5.33 0" />
      <path d="M5.5 12.5V20h13v-7.5" />
      <path d="M10 20v-4.5h4V20" />
    </template>
    <template v-else-if="name === 'commission'">
      <path d="M4 20l1.2-4.6L16.4 4.2a1.7 1.7 0 0 1 2.4 0l1 1a1.7 1.7 0 0 1 0 2.4L8.6 18.8z" />
      <path d="M14.5 6.1l3.4 3.4" />
    </template>
    <template v-else-if="name === 'product'">
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
      <path d="M4 7.5l8 4.5 8-4.5" />
      <path d="M12 12v9" />
    </template>
    <template v-else-if="name === 'buying'">
      <path d="M5.5 8h13l1 12.5h-15z" />
      <path d="M9 10.5V6.5a3 3 0 0 1 6 0v4" />
    </template>
    <template v-else-if="name === 'orders'">
      <path d="M9 5H5.5v15.5h13V5H15" />
      <path d="M9 3.5h6v3H9z" />
      <path d="M9 13.5l2.2 2.2 4-4.4" />
    </template>
    <template v-else-if="name === 'purchases'">
      <path d="M6 3.5h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z" />
      <path d="M9 8.5h6" />
      <path d="M9 12.5h6" />
    </template>
    <template v-else-if="name === 'selling'">
      <path d="M12.2 3.5H4.5a1 1 0 0 0-1 1v7.7l8.8 8.8 8.7-8.7z" />
      <path d="M8 8h.01" />
    </template>
    <template v-else-if="name === 'listings'">
      <path d="M9 6.5h10.5" />
      <path d="M9 12h10.5" />
      <path d="M9 17.5h10.5" />
      <path d="M4.5 6.5h.01" />
      <path d="M4.5 12h.01" />
      <path d="M4.5 17.5h.01" />
    </template>
    <template v-else-if="name === 'stack'">
      <path d="M12 4l8 4-8 4-8-4z" />
      <path d="M4 12l8 4 8-4" />
      <path d="M4 16l8 4 8-4" />
    </template>
    <template v-else-if="name === 'disputes'">
      <path d="M12 4v16" />
      <path d="M7.5 20h9" />
      <path d="M5.5 7h13" />
      <path d="M5.5 7L3 13a2.7 2.7 0 0 0 5 0z" />
      <path d="M18.5 7L16 13a2.7 2.7 0 0 0 5 0z" />
    </template>
    <template v-else-if="name === 'balance'">
      <path
        d="M17.5 5h-12A1.5 1.5 0 0 0 4 6.5v11A1.5 1.5 0 0 0 5.5 19h13a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18.5 8H5.5A1.5 1.5 0 0 1 4 6.5"
      />
      <path d="M16 13.5h.01" />
    </template>
    <template v-else-if="name === 'reports'">
      <path d="M5.5 21V4" />
      <path d="M5.5 4.5h12.5l-2.5 4 2.5 4H5.5" />
    </template>
    <template v-else-if="name === 'profile'">
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </template>
    <template v-else-if="name === 'about'">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5" />
      <path d="M12 7.75h.01" />
    </template>
    <template v-else-if="name === 'account'">
      <path d="M12 2.5L5.5 12l6.5 3.5 6.5-3.5z" />
      <path d="M5.5 15l6.5 6.5 6.5-6.5-6.5 3.5z" />
    </template>
    <template v-else-if="name === 'login'">
      <path d="M14 4.5h4.5v15H14" />
      <path d="M4 12h10.5" />
      <path d="M10.5 8l4 4-4 4" />
    </template>
    <template v-else-if="name === 'logout'">
      <path d="M10 4.5H5.5v15H10" />
      <path d="M9.5 12H20" />
      <path d="M16 8l4 4-4 4" />
    </template>
    <template v-else-if="name === 'menu'">
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </template>
    <template v-else-if="name === 'close'">
      <path d="M6 6l12 12" />
      <path d="M18 6L6 18" />
    </template>
    <template v-else-if="name === 'chevron'">
      <path d="M9.5 6l6 6-6 6" />
    </template>
  </svg>
</template>

<style scoped>
.icon {
  display: block;
  flex: none;
  width: var(--icon-size);
  height: var(--icon-size);
  stroke-width: var(--icon-stroke);
}

.icon--small {
  width: var(--icon-size-small);
  height: var(--icon-size-small);
}
</style>
