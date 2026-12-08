<script setup lang="ts">
import { computed, ref } from "vue";
import type { ProductDto } from "@group4/shared";
import { currentWallet, session } from "@/features/auth";
import { errorMessage } from "@/shared/api/client";
import { useTransaction } from "@/shared/chain";
import { useRunning, waitForIndexed } from "@/shared/composables";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { formatEth, formatPercentBps } from "@/shared/format";
import {
  ActionRow,
  AppButton,
  EthAmount,
  HashValue,
  KeyValueList,
  NoticeBox,
  TransactionProgress,
  UiPanel,
} from "@/shared/ui";
import { productsApi } from "../api/products-api";
import { buyProductCall } from "../chain/product-chain";
import type { LiveProduct } from "../chain/product-chain";

const props = defineProps<{ product: ProductDto; live: LiveProduct; licensedOnChain: boolean }>();
const emit = defineEmits<{ purchased: [product: ProductDto, txHash: string]; changed: [] }>();

const tx = useTransaction();
const { running, run } = useRunning<"BUY">();
const open = ref(false);
const notice = ref("");
const fee = computed(() => formatPercentBps(runtimeConfig.value?.feeBps ?? 0));

// empty when buying is allowed
const blocked = computed(() => {
  const user = session.value?.user;
  if (user === undefined) return "Log in to buy this product.";
  if (props.product.isCreator || props.live.creator === user.wallet)
    return "You cannot buy your own product.";
  if (user.isArbitrator || user.isTreasury) return "Arbitrator and treasury accounts cannot buy products.";
  if (props.product.owned || props.licensedOnChain) return "You already hold a licence for this product.";
  if (!props.live.active) return "The creator has paused sales of this product.";
  if (!props.product.fileAvailable)
    return "The server does not hold this product's file, so it is not sold here.";
  return "";
});

function buy(): void {
  const productKey = props.product.productKey;
  if (productKey === null) return;
  // replaced only when this attempt ends, so a retry does not collapse and reopen it
  void run("BUY", async () => {
    notice.value = await purchase(productKey);
  });
}

// the notice to show, empty if none
async function purchase(productKey: string): Promise<string> {
  // stale price fails simulation before wallet opens
  const mined = await tx.run({
    label: "Buy the product",
    expectedWallet: currentWallet.value,
    ...buyProductCall(productKey, props.live.priceWei),
  });
  if (mined === null) {
    if (tx.state.value.stage === "reverted") emit("changed");
    return "";
  }
  try {
    const indexed = await waitForIndexed(mined.blockNumber, () => productsApi.get(props.product.id));
    if (indexed !== null && indexed.owned) {
      emit("purchased", indexed, mined.hash);
      return "";
    }
    return "The purchase is mined, but the server has not recorded it yet. Reload this page in a moment.";
  } catch (caught) {
    return errorMessage(caught);
  }
}
</script>

<template>
  <UiPanel label="Buy" data-testid="checkout">
    <template v-if="blocked">
      <AppButton
        v-if="!session"
        kind="primary"
        :to="{ name: 'login', query: { next: `/products/${product.id}` } }"
        data-testid="login-to-buy"
        >Log in to buy</AppButton
      >
      <AppButton v-else kind="primary" disabled :reason="blocked" data-testid="buy-product"
        >Buy for {{ formatEth(live.priceWei) }}</AppButton
      >
    </template>

    <AppButton v-else-if="!open" kind="primary" data-testid="buy-product" @click="open = true"
      >Buy for {{ formatEth(live.priceWei) }}</AppButton
    >

    <div v-else class="summary" data-testid="checkout-summary">
      <p>Nothing is sent until your wallet asks you to confirm.</p>
      <KeyValueList>
        <dt>Seller</dt>
        <dd>{{ product.creatorName }} · <HashValue :value="product.creatorWallet" /></dd>
        <dt>You pay</dt>
        <dd><EthAmount :wei="live.priceWei" strong data-testid="checkout-price" /> plus network gas</dd>
        <dt>Platform fee</dt>
        <dd>{{ fee }}, taken from the creator's share, not added to your price</dd>
        <dt>Licence</dt>
        <dd>Non-exclusive use, personal and commercial; no redistribution or resale of the file</dd>
        <dt>You get</dt>
        <dd>The licence recorded on-chain for your wallet, and the clean file to download from this page</dd>
        <dt>File SHA-256</dt>
        <dd><HashValue v-if="product.contentHash" :value="product.contentHash" /><span v-else>-</span></dd>
        <dt>Refund</dt>
        <dd>None. A product purchase settles at once and has no dispute process.</dd>
      </KeyValueList>
      <ActionRow>
        <AppButton kind="primary" :busy="running !== null" data-testid="confirm-purchase" @click="buy">
          Pay {{ formatEth(live.priceWei) }}
        </AppButton>
        <AppButton
          kind="text"
          :disabled="running !== null"
          data-testid="cancel-purchase"
          @click="open = false"
          >Cancel</AppButton
        >
      </ActionRow>
    </div>

    <TransactionProgress :state="tx.state.value" :busy="running !== null" />
    <NoticeBox v-if="notice" tone="warn" title="Not confirmed yet" data-testid="checkout-notice"
      ><p>{{ notice }}</p></NoticeBox
    >
  </UiPanel>
</template>

<style scoped>
.summary {
  display: grid;
  gap: var(--space-4);
}

.summary p {
  margin: 0;
}
</style>
