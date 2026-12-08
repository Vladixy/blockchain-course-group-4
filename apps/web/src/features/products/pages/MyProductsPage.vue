<script setup lang="ts">
import type { Column } from "@/shared/ui";
import type { ProductDto } from "@group4/shared";
import { useLoader } from "@/shared/composables";
import { formatTime } from "@/shared/format";
import {
  AppButton,
  DataTable,
  EmptyState,
  EthAmount,
  LoadingCursor,
  NoticeBox,
  PageLayout,
  StateTag,
} from "@/shared/ui";
import { productsApi } from "../api/products-api";
import { productState, SOURCE_LABELS } from "../model/product-view";

const loader = useLoader(() => productsApi.mine());

const COLUMNS: Column[] = [
  { key: "title", label: "Product" },
  { key: "kind", label: "Kind" },
  { key: "state", label: "State" },
  { key: "published", label: "Published" },
  { key: "price", label: "Price", numeric: true },
  { key: "manage", label: "" },
];
const rowKey = (row: ProductDto) => row.id;
</script>

<template>
  <PageLayout
    title="My products"
    hint="Drafts you are preparing and products you have published. A published product's file and licence never change; you can change its price and whether it is for sale."
  >
    <template #actions>
      <AppButton kind="primary" :to="{ name: 'product-new' }" data-testid="new-product"
        >New product</AppButton
      >
    </template>

    <NoticeBox v-if="loader.error.value" tone="danger" title="Your products could not be loaded"
      ><p>{{ loader.error.value }}</p></NoticeBox
    >
    <LoadingCursor v-else-if="!loader.data.value" label="Loading your products" />
    <EmptyState v-else-if="loader.data.value.items.length === 0">No products yet</EmptyState>
    <DataTable
      v-else
      :columns="COLUMNS"
      :rows="loader.data.value.items"
      :row-key="rowKey"
      caption="My products"
      data-testid="my-products"
    >
      <template #cell-title="{ row }">
        <RouterLink
          :to="{ name: 'my-product', params: { id: row.id } }"
          :data-testid="`my-product-${row.id}`"
          >{{ row.title }}</RouterLink
        >
      </template>
      <template #cell-kind="{ row }">{{ SOURCE_LABELS[row.sourceType] }}</template>
      <template #cell-state="{ row }"><StateTag :state="productState(row)" /></template>
      <template #cell-published="{ row }">{{
        row.publishedAt === null ? "Not yet" : formatTime(row.publishedAt)
      }}</template>
      <template #cell-price="{ row }"><EthAmount :wei="row.priceWei" /></template>
      <template #cell-manage="{ row }">
        <AppButton kind="text" size="table" :to="{ name: 'my-product', params: { id: row.id } }"
          >Manage</AppButton
        >
      </template>
    </DataTable>
  </PageLayout>
</template>
