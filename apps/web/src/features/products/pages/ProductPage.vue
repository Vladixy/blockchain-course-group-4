<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import type { ProductDto } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { ReportButton } from "@/features/moderation";
import { fileUrl } from "@/shared/api/client";
import { useLoader } from "@/shared/composables";

import { formatBytes, formatTime } from "@/shared/format";
import {
  AdvisoryChecks,
  AppButton,
  EthAmount,
  HashValue,
  InfoTip,
  KeyValueList,
  LoadingCursor,
  NoticeBox,
  PageLayout,
  StateTag,
  UiPanel,
} from "@/shared/ui";
import { productsApi } from "../api/products-api";
import { readHasLicence, readLiveProduct } from "../chain/product-chain";
import FileHashCheck from "../components/FileHashCheck.vue";
import ProductCheckout from "../components/ProductCheckout.vue";
import ProductLicence from "../components/ProductLicence.vue";
import ProductPreview from "../components/ProductPreview.vue";
import { productState, SOURCE_LABELS } from "../model/product-view";

const route = useRoute();
const id = computed(() => String(route.params["id"]));
const purchaseHash = ref<string | null>(null);

const loader = useLoader(() => productsApi.get(id.value));
const product = computed(() => loader.data.value);

// read live, not from a stale projection
const chain = useLoader(async () => {
  const key = product.value?.productKey ?? null;
  if (key === null || product.value?.status !== "PUBLISHED") return null;
  const wallet = currentWallet.value;
  const [live, licensed] = await Promise.all([
    readLiveProduct(key),
    wallet === null ? Promise.resolve(false) : readHasLicence(key, wallet),
  ]);
  return { live, licensed };
}, false);

watch(product, () => void chain.reload());
watch(id, () => {
  purchaseHash.value = null;
  void loader.reload();
});

function reloadAll(): void {
  void loader.reload();
}

function onPurchased(updated: ProductDto, hash: string): void {
  purchaseHash.value = hash;
  loader.data.value = updated;
}
</script>

<template>
  <LoadingCursor v-if="!product && loader.loading.value" label="Loading product" />
  <PageLayout v-else-if="!product" title="Product">
    <NoticeBox tone="danger" title="Product not found"
      ><p>{{ loader.error.value || "This product does not exist or is not public." }}</p></NoticeBox
    >
  </PageLayout>

  <PageLayout v-else :title="product.title">
    <template #lead>
      <p>
        by
        <RouterLink
          :to="{ name: 'profile', params: { address: product.creatorWallet } }"
          data-testid="product-creator"
          >{{ product.creatorName }}</RouterLink
        >
        · {{ SOURCE_LABELS[product.sourceType] }}
        <InfoTip
          v-if="product.sourceType === 'COMMISSION'"
          label="About commissioned work"
          text="First made as a commission. Its buyer agreed that the creator may resell it, and the contract checked that this product carries exactly the file delivered in that order."
        />
      </p>
    </template>
    <template #actions>
      <AppButton
        v-if="product.isCreator"
        kind="text"
        :to="{ name: 'my-product', params: { id: product.id } }"
        data-testid="manage-product"
        >Manage this product</AppButton
      >
      <ReportButton
        v-if="product.status === 'PUBLISHED'"
        target-type="PRODUCT"
        :target-id="product.id"
        :owner-wallet="product.creatorWallet"
      />
      <AppButton kind="text" :to="{ name: 'products' }">All products</AppButton>
    </template>

    <div class="stack">
      <NoticeBox v-if="product.status === 'DRAFT'" tone="neutral" title="Draft">
        <p>Not published. Only you can see it.</p>
      </NoticeBox>
      <NoticeBox
        v-if="product.hidden"
        tone="danger"
        title="Hidden from the catalogue"
        data-testid="product-hidden"
      >
        <p>
          Hidden from public listings: its file matched a delivery of an exclusive commission, or a
          moderator hid it after a report. Licences already bought stay valid.
        </p>
      </NoticeBox>
      <NoticeBox
        v-if="product.status === 'PUBLISHED' && !product.active"
        tone="warn"
        title="Not for sale right now"
      >
        <p>The creator stopped sales. Existing licences are unaffected.</p>
      </NoticeBox>
      <NoticeBox v-if="!product.metadataAvailable" tone="warn" title="Metadata unavailable">
        <p>
          The product exists on-chain, but this server has no matching metadata. Title and
          description may be missing.
        </p>
      </NoticeBox>
      <NoticeBox
        v-if="purchaseHash"
        tone="ok"
        title="Purchase confirmed"
        data-testid="purchase-confirmed"
      >
        <p>
          Your licence is recorded on-chain in transaction <HashValue :value="purchaseHash" />. You
          can download the file below.
        </p>
      </NoticeBox>

      <UiPanel
        label="Preview"
        hint="A reduced, watermarked copy made by the server from an image the creator chose. For a PDF or ZIP it need not show what is inside. The file checks are advisory: they do not block a sale."
      >
        <AdvisoryChecks :checks="product.checks" data-testid="product-checks" />
        <ProductPreview :file-id="product.previewFileId" />
        <p class="note">Watermarked preview, not the file you buy.</p>
      </UiPanel>

      <UiPanel label="Description">
        <p class="description" data-testid="product-description">{{ product.description }}</p>
      </UiPanel>

      <UiPanel label="Licence">
        <ProductLicence :template-hash="product.licenceTemplateHash" />
      </UiPanel>

      <UiPanel
        v-if="product.owned || product.isCreator"
        label="Your file"
        data-testid="product-download-panel"
      >
        <template v-if="product.finalFile && product.fileAvailable">
          <p>
            {{ product.finalFile.name }} · {{ product.finalFile.mime }} ·
            {{ formatBytes(product.finalFile.sizeBytes) }}
          </p>
          <AppButton
            :href="fileUrl('download', product.finalFile.id)"
            :download="product.finalFile.name"
            data-testid="download-product"
            >Download file</AppButton
          >
          <FileHashCheck
            v-if="product.contentHash"
            :expected-hash="product.contentHash"
            class="verify"
          />
        </template>
        <NoticeBox v-else tone="warn" title="File unavailable"
          ><p>The server does not hold this product's file right now.</p></NoticeBox
        >
      </UiPanel>
    </div>

    <template #side>
      <UiPanel label="Product">
        <KeyValueList>
          <dt>State</dt>
          <dd data-testid="product-state">
            <span class="tags">
              <StateTag :state="productState(product)" />
              <StateTag v-if="product.owned" state="OWNED" />
            </span>
          </dd>
          <dt>Price</dt>
          <dd>
            <EthAmount
              :wei="chain.data.value?.live?.priceWei ?? product.priceWei"
              strong
              data-testid="product-price"
            />
          </dd>
          <dt>Creator</dt>
          <dd><HashValue :value="product.creatorWallet" /></dd>
          <dt>Published</dt>
          <dd>{{ formatTime(product.publishedAt) }}</dd>
          <dt>File SHA-256</dt>
          <dd>
            <HashValue
              v-if="product.contentHash"
              :value="product.contentHash"
              data-testid="product-content-hash"
            /><span v-else>-</span>
          </dd>
          <dt>Product key</dt>
          <dd>
            <HashValue v-if="product.productKey" :value="product.productKey" /><span v-else>-</span>
          </dd>
        </KeyValueList>
      </UiPanel>

      <template v-if="product.status === 'PUBLISHED'">
        <LoadingCursor
          v-if="chain.loading.value && !chain.data.value"
          label="Reading the contract"
        />
        <NoticeBox
          v-else-if="chain.error.value"
          tone="danger"
          title="The contract could not be read"
          ><p>{{ chain.error.value }}</p></NoticeBox
        >
        <NoticeBox
          v-else-if="chain.data.value && chain.data.value.live === null"
          tone="danger"
          title="Not on-chain"
        >
          <p>The contract has no record of this product.</p>
        </NoticeBox>
        <ProductCheckout
          v-else-if="chain.data.value?.live"
          :product="product"
          :live="chain.data.value.live"
          :licensed-on-chain="chain.data.value.licensed"
          @purchased="onPurchased"
          @changed="reloadAll"
        />
      </template>
    </template>
  </PageLayout>
</template>

<style scoped>
/* vue drops the line break between tags */
.tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.stack {
  display: grid;
  gap: var(--space-6);
}

.note {
  margin: var(--space-3) 0 0;
  max-width: var(--measure);
  font-size: var(--text-small);
  color: var(--color-text-muted);
}

.description {
  margin: 0;
  max-width: var(--measure);
  white-space: pre-wrap;
}

.verify {
  margin-top: var(--space-4);
}
</style>
