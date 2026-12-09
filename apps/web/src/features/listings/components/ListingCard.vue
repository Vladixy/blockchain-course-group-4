<script setup lang="ts">
import { RouterLink } from "vue-router";
import type { ListingDto } from "@group4/shared";
import { UiPanel } from "@/shared/ui";
import ListingCover from "./ListingCover.vue";
import LicenceModePrices from "./LicenceModePrices.vue";

defineProps<{ listing: ListingDto }>();
</script>

<template>
  <UiPanel interactive class="card" data-testid="listing-card">
    <RouterLink :to="{ name: 'listing', params: { id: listing.id } }" tabindex="-1" aria-hidden="true">
      <ListingCover :listing="listing" />
    </RouterLink>
    <h2 class="card__title">
      <RouterLink :to="{ name: 'listing', params: { id: listing.id } }" data-testid="listing-card-link">{{
        listing.title
      }}</RouterLink>
    </h2>
    <p class="card__seller muted">
      by
      <RouterLink
        :to="{ name: 'profile', params: { address: listing.creatorWallet } }"
        data-testid="listing-card-seller"
        >{{ listing.creatorName }}</RouterLink
      >
    </p>
    <p class="card__text">{{ listing.description }}</p>
    <LicenceModePrices :listing="listing" />
  </UiPanel>
</template>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.card__title {
  font-size: var(--text-heading);
  font-weight: var(--weight-medium);
  line-height: var(--leading-heading);
  margin: 0;
}

.card__title a {
  color: var(--color-text-strong);
}

.card__seller {
  margin: 0;
}

.card__text {
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
