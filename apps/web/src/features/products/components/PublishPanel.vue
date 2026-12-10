<script setup lang="ts">
import { computed, ref } from "vue";
import { ZERO_HASH } from "@group4/shared";
import type { FinalizeProductDto, ProductDto } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { errorMessage } from "@/shared/api/client";
import { useTransaction } from "@/shared/chain";
import { useRunning, useSubmit, waitForIndexed } from "@/shared/composables";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { formatPercentBps } from "@/shared/format";
import {
  ActionRow,
  AppButton,
  EthAmount,
  HashValue,
  InfoTip,
  KeyValueList,
  NoticeBox,
  TransactionProgress,
} from "@/shared/ui";
import { productsApi } from "../api/products-api";
import { publishProductCall } from "../chain/product-chain";
import { checkFinalizedTerms, sameHash } from "../model/product-view";

const props = defineProps<{ product: ProductDto; blockedReason: string }>();
const emit = defineEmits<{ published: [product: ProductDto] }>();

const finalized = ref<FinalizeProductDto | null>(null);
const notice = ref("");
const { error, submit } = useSubmit();
const tx = useTransaction();
const { running, run } = useRunning<"FINALIZE" | "PUBLISH">();
const config = runtimeConfig;

const problems = computed(() => {
  const terms = finalized.value;
  const deploymentId = config.value?.deploymentId;
  if (terms === null || deploymentId === undefined || currentWallet.value === null) return [];
  const found = checkFinalizedTerms(terms, deploymentId, currentWallet.value);
  if (
    props.product.finalFile !== null &&
    !sameHash(terms.terms.contentHash, props.product.finalFile.sha256)
  ) {
    found.push("The content hash in the terms is not the hash of the uploaded file.");
  }
  if (terms.terms.priceWei !== props.product.priceWei)
    found.push("The price in the terms is not the draft's price. Finalize again.");
  return found;
});

// earlier results are cleared when the new one arrives, not on press
function finalize(): void {
  void run("FINALIZE", async () => {
    const result = await submit((key) => productsApi.finalize(props.product.id, key));
    tx.reset();
    notice.value = "";
    finalized.value = result;
  });
}

function publish(): void {
  const terms = finalized.value;
  if (terms === null || problems.value.length > 0) return;
  void run("PUBLISH", async () => {
    notice.value = await publishTerms(terms);
  });
}

// the notice to show, empty if none
async function publishTerms(terms: FinalizeProductDto): Promise<string> {
  const label = terms.sourceOrderKey === null ? "Publish the product" : "Publish the commissioned product";
  const mined = await tx.run({
    label,
    expectedWallet: currentWallet.value,
    ...publishProductCall(terms),
  });
  if (mined === null) return "";
  try {
    const indexed = await waitForIndexed(mined.blockNumber, () => productsApi.get(props.product.id));
    if (indexed !== null && indexed.status === "PUBLISHED") {
      emit("published", indexed);
      return "";
    }
    return "The product is published on-chain, but the server has not recorded it yet. Reload this page in a moment.";
  } catch (caught) {
    return errorMessage(caught);
  }
}
</script>

<template>
  <div class="publish">
    <template v-if="finalized === null">
      <NoticeBox v-if="error" tone="danger" title="Not finalized"
        ><p>{{ error }}</p></NoticeBox
      >
      <ActionRow>
        <AppButton
          :busy="running === 'FINALIZE'"
          :disabled="blockedReason !== ''"
          :reason="blockedReason"
          data-testid="finalize-product"
          @click="finalize"
        >
          Finalize draft
        </AppButton>
        <InfoTip
          label="About finalizing"
          text="Finalizing stores an immutable snapshot of the title, description, file, and preview. Once published, only the price and whether the product is for sale can change. If you edit the draft after finalizing, finalize again."
        />
      </ActionRow>
    </template>

    <template v-else>
      <p>Exactly what your wallet sends to the contract:</p>
      <KeyValueList data-testid="publish-summary">
        <dt>Creator</dt>
        <dd><HashValue :value="finalized.terms.creator" /></dd>
        <dt>Price</dt>
        <dd><EthAmount :wei="finalized.terms.priceWei" strong /></dd>
        <dt>Platform fee</dt>
        <dd>{{ formatPercentBps(config?.feeBps ?? 0) }} of each sale, deducted from your share</dd>
        <dt>Licence</dt>
        <dd>
          Non-exclusive, version {{ config?.licenceTemplates.nonExclusive.version ?? 1 }} ·
          <HashValue :value="finalized.terms.licenceTemplateHash" />
        </dd>
        <dt>File SHA-256</dt>
        <dd><HashValue :value="finalized.terms.contentHash" /></dd>
        <dt>Preview hash</dt>
        <dd>
          <HashValue
            v-if="finalized.terms.previewHash !== ZERO_HASH"
            :value="finalized.terms.previewHash"
          /><span v-else>No preview</span>
        </dd>
        <dt>Manifest hash</dt>
        <dd><HashValue :value="finalized.terms.manifestHash" /></dd>
        <dt>Metadata hash</dt>
        <dd><HashValue :value="finalized.terms.metadataHash" /></dd>
        <dt>
          Source order
          <InfoTip
            v-if="finalized.sourceOrderKey"
            label="Resale rule"
            text="The contract accepts this only from the order's seller, for a settled resale-permitted order with a licence granted, with exactly the delivered file, and only once per order."
          />
        </dt>
        <dd>
          <HashValue v-if="finalized.sourceOrderKey" :value="finalized.sourceOrderKey" /><span v-else
            >None: ready-made work</span
          >
        </dd>
        <dt>Product key</dt>
        <dd><HashValue :value="finalized.productKey" /></dd>
      </KeyValueList>
      <NoticeBox
        v-if="problems.length > 0"
        tone="danger"
        title="These terms do not check out"
        data-testid="publish-problems"
      >
        <ul>
          <li v-for="problem in problems" :key="problem">{{ problem }}</li>
        </ul>
      </NoticeBox>
      <NoticeBox v-else tone="ok" title="Checked in this browser">
        <p>Hashes, product key, creator, and licence template were recomputed here and match.</p>
      </NoticeBox>

      <ActionRow>
        <AppButton
          kind="primary"
          :busy="running === 'PUBLISH'"
          :disabled="running !== null || problems.length > 0 || blockedReason !== ''"
          :reason="problems.length > 0 ? 'The terms did not check out' : blockedReason"
          data-testid="publish-product"
          @click="publish"
        >
          Publish on-chain
        </AppButton>
        <AppButton
          kind="text"
          :busy="running === 'FINALIZE'"
          :disabled="running !== null"
          data-testid="refinalize-product"
          @click="finalize"
          >Finalize again</AppButton
        >
      </ActionRow>
    </template>

    <TransactionProgress :state="tx.state.value" :busy="running === 'PUBLISH'" />
    <NoticeBox v-if="notice" tone="warn" title="Not confirmed yet"
      ><p>{{ notice }}</p></NoticeBox
    >
  </div>
</template>

<style scoped>
.publish {
  display: grid;
  gap: var(--space-4);
}

.publish p {
  margin: 0;
  max-width: var(--measure);
}

ul {
  margin: 0;
  padding-left: var(--space-6);
}
</style>
