<script setup lang="ts">
import { computed, ref } from "vue";
import type { ProductDto } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { errorMessage } from "@/shared/api/client";
import { useTransaction } from "@/shared/chain";
import type { MinedTransaction, TransactionRequest } from "@/shared/chain";
import { useLoader, waitForIndexed } from "@/shared/composables";
import { formatEth } from "@/shared/format";
import {
  ActionRow,
  AppButton,
  EthAmount,
  EthField,
  KeyValueList,
  LoadingCursor,
  NoticeBox,
  TransactionProgress,
} from "@/shared/ui";
import { productsApi } from "../api/products-api";
import { readLiveProduct, setActiveCall, setPriceCall } from "../chain/product-chain";

const props = defineProps<{ product: ProductDto; productKey: string }>();
const emit = defineEmits<{ changed: [product: ProductDto] }>();

const live = useLoader(() => readLiveProduct(props.productKey));
const tx = useTransaction();
const newPrice = ref<string | null>(null);
const waiting = ref(false);
const notice = ref("");

const priceReason = computed(() => {
  if (newPrice.value === null) return "Enter the new price";
  if (live.data.value !== null && BigInt(newPrice.value) === live.data.value.priceWei)
    return "That is the current price";
  return "";
});

async function apply(request: Omit<TransactionRequest, "expectedWallet">): Promise<void> {
  notice.value = "";
  const mined: MinedTransaction | null = await tx.run({
    ...request,
    expectedWallet: currentWallet.value,
  });
  if (mined === null) return;
  waiting.value = true;
  try {
    await live.reload();
    const indexed = await waitForIndexed(mined.blockNumber, () =>
      productsApi.get(props.product.id),
    );
    if (indexed !== null) emit("changed", indexed);
    if (indexed === null || indexed.indexedBlock < mined.blockNumber)
      notice.value = "Done on-chain; the server has not caught up yet. Reload in a moment.";
  } catch (caught) {
    notice.value = errorMessage(caught);
  } finally {
    waiting.value = false;
  }
}

function changePrice(): void {
  if (newPrice.value === null) return;
  void apply({
    label: "Change the price",
    ...setPriceCall(props.productKey, BigInt(newPrice.value)),
  });
}

function setActive(active: boolean): void {
  void apply({
    label: active ? "Resume sales" : "Stop sales",
    ...setActiveCall(props.productKey, active),
  });
}
</script>

<template>
  <div class="controls">
    <LoadingCursor v-if="live.loading.value && !live.data.value" label="Reading the contract" />
    <NoticeBox v-else-if="live.error.value" tone="danger" title="The contract could not be read"
      ><p>{{ live.error.value }}</p></NoticeBox
    >
    <NoticeBox v-else-if="!live.data.value" tone="danger" title="Not on-chain"
      ><p>The contract has no record of this product.</p></NoticeBox
    >
    <template v-else>
      <KeyValueList>
        <dt>Price now</dt>
        <dd><EthAmount :wei="live.data.value.priceWei" strong data-testid="live-price" /></dd>
        <dt>Sales</dt>
        <dd data-testid="live-active">
          {{ live.data.value.active ? "Open: anyone can buy it" : "Stopped: no one can buy it" }}
        </dd>
      </KeyValueList>

      <div class="price">
        <EthField v-model="newPrice" label="New price" data-testid="new-price" />
        <ActionRow>
          <AppButton
            :disabled="tx.busy.value || waiting || priceReason !== ''"
            :reason="tx.busy.value || waiting ? 'Waiting for the transaction' : priceReason"
            data-testid="change-price"
            @click="changePrice"
          >
            Change price{{ newPrice ? ` to ${formatEth(newPrice)}` : "" }}
          </AppButton>
        </ActionRow>
      </div>

      <ActionRow>
        <AppButton
          v-if="live.data.value.active"
          kind="danger"
          :disabled="tx.busy.value || waiting"
          reason="Waiting for the transaction"
          data-testid="deactivate-product"
          @click="setActive(false)"
        >
          Stop sales
        </AppButton>
        <AppButton
          v-else
          :disabled="tx.busy.value || waiting"
          reason="Waiting for the transaction"
          data-testid="activate-product"
          @click="setActive(true)"
          >Resume sales</AppButton
        >
      </ActionRow>
    </template>

    <TransactionProgress :state="tx.state.value" />
    <p v-if="waiting" class="muted">Waiting for the server to record the change…</p>
    <NoticeBox v-if="notice" tone="warn" title="Not confirmed yet"
      ><p>{{ notice }}</p></NoticeBox
    >
  </div>
</template>

<style scoped>
.controls,
.price {
  display: grid;
  gap: var(--space-4);
}
</style>
