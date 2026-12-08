<script setup lang="ts">
import { RouterLink } from "vue-router";
import type { ListingDto } from "@group4/shared";
import { StateTag, UiPanel } from "@/shared/ui";
import LicenceModePrices from "./LicenceModePrices.vue";

withDefaults(defineProps<{ listing: ListingDto; label?: string }>(), { label: "Listing" });
</script>

<template>
  <UiPanel :label="label" data-testid="listing-summary">
    <p class="summary__title">
      <RouterLink :to="{ name: 'listing', params: { id: listing.id } }">{{
        listing.title
      }}</RouterLink>
      <StateTag v-if="listing.status !== 'ACTIVE'" :state="listing.status" />
      <StateTag v-if="listing.hidden" state="HIDDEN" />
    </p>
    <p class="muted summary__seller">
      by
      <RouterLink :to="{ name: 'profile', params: { address: listing.creatorWallet } }">{{
        listing.creatorName
      }}</RouterLink>
    </p>
    <LicenceModePrices :listing="listing" />
  </UiPanel>
</template>

<style scoped>
.summary__title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2);
  margin: 0;
  font-weight: var(--weight-medium);
}

.summary__title a {
  color: var(--color-text-strong);
}

.summary__seller {
  margin: var(--space-1) 0 var(--space-3);
}
</style>
