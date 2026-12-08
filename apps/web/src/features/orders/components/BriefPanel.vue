<script setup lang="ts">
import type { OrderDto } from "@group4/shared";
import { HashValue, KeyValueList, NoticeBox, UiPanel } from "@/shared/ui";
import { arbitratorName } from "../model/arbitrators";

defineProps<{ order: OrderDto; showShortlist: boolean }>();
</script>

<template>
  <UiPanel label="Brief">
    <p v-if="order.brief !== null" class="brief" data-testid="order-brief">{{ order.brief }}</p>
    <NoticeBox v-else tone="warn" title="Brief not available">
      <p>This order was funded outside the application. Only the hash of its brief is on record.</p>
    </NoticeBox>
    <KeyValueList>
      <template v-if="order.briefHash">
        <dt>Brief hash</dt>
        <dd><HashValue :value="order.briefHash" /></dd>
      </template>
      <template v-if="order.listing">
        <dt>Listing</dt>
        <dd>
          <RouterLink :to="{ name: 'listing', params: { id: order.listing.id } }">{{
            order.listing.title
          }}</RouterLink>
          <span class="muted"> · version {{ order.listing.version }}</span>
        </dd>
      </template>
      <template v-if="showShortlist">
        <dt>Accepted arbitrators</dt>
        <dd>
          <ul class="shortlist" data-testid="order-shortlist">
            <li v-for="address in order.acceptedArbitrators" :key="address">
              {{ arbitratorName(address) }} <HashValue :value="address" />
            </li>
          </ul>
        </dd>
      </template>
    </KeyValueList>
  </UiPanel>
</template>

<style scoped>
.brief {
  white-space: pre-wrap;
  margin-bottom: var(--space-4);
}

.shortlist {
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
