<script setup lang="ts">
import { computed } from "vue";
import { LICENCE_MODE_LABELS } from "@group4/shared";
import type { OrderDto } from "@group4/shared";
import { EthAmount, HashValue, KeyValueList, StateTag } from "@/shared/ui";
import { arbitratorName, arbitratorOf } from "../model/arbitrators";
import { priceOf, titleOf } from "../model/order-actions";

const props = defineProps<{ order: OrderDto }>();
const arbitrator = computed(() => arbitratorOf(props.order));
const price = computed(() => priceOf(props.order));
</script>

<template>
  <KeyValueList data-testid="order-summary">
    <dt>Order</dt>
    <dd>
      <RouterLink :to="{ name: 'order', params: { id: order.id } }">{{
        titleOf(order)
      }}</RouterLink>
    </dd>
    <dt>State</dt>
    <dd><StateTag :state="order.displayState" /></dd>
    <dt>Buyer</dt>
    <dd>{{ order.buyerName }} <HashValue :value="order.buyerWallet" /></dd>
    <dt>Seller</dt>
    <dd>{{ order.sellerName }} <HashValue :value="order.sellerWallet" /></dd>
    <dt>Licence</dt>
    <dd>{{ LICENCE_MODE_LABELS[order.licenceMode] }}</dd>
    <dt>Price</dt>
    <dd><EthAmount :wei="price" strong /></dd>
    <template v-if="arbitrator">
      <dt>Arbitrator</dt>
      <dd>{{ arbitratorName(arbitrator) }} <HashValue :value="arbitrator" /></dd>
    </template>
    <dt>Order key</dt>
    <dd><HashValue :value="order.orderKey" /></dd>
  </KeyValueList>
</template>
