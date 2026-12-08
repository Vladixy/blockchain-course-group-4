<script setup lang="ts">
import { computed } from "vue";
import type { ListingDto } from "@group4/shared";
import { EthAmount, KeyValueList } from "@/shared/ui";
import { offeredModes } from "../model/listing-modes";

const props = defineProps<{
  listing: Pick<
    ListingDto,
    "offersExclusive" | "offersResale" | "exclusivePriceWei" | "resalePriceWei"
  >;
}>();
const modes = computed(() => offeredModes(props.listing));
</script>

<template>
  <KeyValueList>
    <template v-for="entry in modes" :key="entry.mode">
      <dt>{{ entry.label }}</dt>
      <dd :data-testid="`listing-price-${entry.mode.toLowerCase()}`">
        <EthAmount :wei="entry.priceWei" strong />
      </dd>
    </template>
  </KeyValueList>
</template>
