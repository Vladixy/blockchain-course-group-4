<script setup lang="ts">
import type { ProductDto } from "@group4/shared";
import { AppButton, EthAmount, StateTag, UiPanel } from "@/shared/ui";
import { productState, SOURCE_LABELS } from "../model/product-view";
import ProductPreview from "./ProductPreview.vue";

defineProps<{ product: ProductDto }>();
</script>

<template>
  <UiPanel interactive data-testid="product-card" :data-product-id="product.id">
    <div class="card">
      <ProductPreview :file-id="product.previewFileId" compact />
      <h2 class="card__title">
        <RouterLink
          :to="{ name: 'product', params: { id: product.id } }"
          data-testid="product-card-link"
          >{{ product.title }}</RouterLink
        >
      </h2>
      <p class="card__meta">
        by
        <RouterLink :to="{ name: 'profile', params: { address: product.creatorWallet } }">{{
          product.creatorName
        }}</RouterLink>
        · {{ SOURCE_LABELS[product.sourceType] }}
      </p>
      <div class="card__foot">
        <EthAmount :wei="product.priceWei" strong />
        <StateTag v-if="product.owned" state="OWNED" />
        <StateTag v-else-if="productState(product) !== 'ACTIVE'" :state="productState(product)" />
        <AppButton kind="text" :to="{ name: 'product', params: { id: product.id } }"
          >View</AppButton
        >
      </div>
    </div>
  </UiPanel>
</template>

<style scoped>
.card {
  display: grid;
  gap: var(--space-2);
}

.card__title {
  margin: var(--space-2) 0 0;
  font-size: var(--text-heading);
  font-weight: var(--weight-medium);
  overflow-wrap: anywhere;
}

.card__meta {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-text-muted);
}

.card__foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}
</style>
