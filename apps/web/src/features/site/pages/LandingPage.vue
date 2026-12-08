<script setup lang="ts">
import { session, sessionReady } from "@/features/auth";
import { AppButton, ActionRow, LogoMark } from "@/shared/ui";
</script>

<template>
  <main class="landing">
    <div class="landing__heading">
      <LogoMark size="large" />
      <h1 class="landing__title">Decentralized Freelance Platform</h1>
    </div>

    <ActionRow>
      <AppButton kind="primary" :to="{ name: 'market' }">Browse the marketplace</AppButton>
      <AppButton :to="{ name: 'products' }">Ready-made products</AppButton>
      <!-- wait for cookie restore so it doesn't flash for logged-in users -->
      <AppButton v-if="sessionReady && session === null" kind="text" :to="{ name: 'login' }">
        log in
      </AppButton>
    </ActionRow>
  </main>
</template>

<style scoped>
/* shell gives full height between band and footer */
.landing {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--space-8);
  min-width: 0;
  /* sits slightly above middle */
  padding: var(--space-8) var(--page-gutter) 16vh;
}

.landing__heading {
  display: flex;
  align-items: center;
  gap: var(--space-4) var(--space-6);
  flex-wrap: wrap;
}

.landing__title {
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
