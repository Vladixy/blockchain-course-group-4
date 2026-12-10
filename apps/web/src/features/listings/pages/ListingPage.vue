<script setup lang="ts">
import { computed, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { REQUEST_EXPIRY_SECONDS } from "@group4/shared";
import { useLoader } from "@/shared/composables";
import { formatDuration } from "@/shared/format";
import {
  AppButton,
  EmptyState,
  HashValue,
  InfoTip,
  KeyValueList,
  LoadingCursor,
  NoticeBox,
  PageLayout,
  StateTag,
  UiPanel,
} from "@/shared/ui";
import { session } from "@/features/auth";
import { ReportButton } from "@/features/moderation";
import { listingsApi } from "../api/listings-api";
import LicenceModeExplainer from "../components/LicenceModeExplainer.vue";
import ListingGallery from "../components/ListingGallery.vue";
import LicenceModePrices from "../components/LicenceModePrices.vue";
import { offeredModes } from "../model/listing-modes";

const route = useRoute();
const id = computed(() => (typeof route.params["id"] === "string" ? route.params["id"] : ""));

const listing = useLoader(() => listingsApi.get(id.value), false);
// optional, listing works without it
const seller = useLoader(async () => {
  const wallet = listing.data.value?.creatorWallet;
  return wallet === undefined ? null : listingsApi.sellerProfile(wallet);
}, false);

watch(
  id,
  async (value) => {
    if (value === "" || route.name !== "listing") return;
    const loaded = await listing.reload();
    if (loaded !== null) await seller.reload();
  },
  { immediate: true }
);

// the default cover says nothing on the detail page, so no media means no gallery panel
const hasMedia = computed(
  () =>
    listing.data.value !== null && (listing.data.value.cover !== null || listing.data.value.media.length > 0)
);
const modes = computed(() => (listing.data.value === null ? [] : offeredModes(listing.data.value)));
const isOwner = computed(
  () => listing.data.value !== null && session.value?.user.wallet === listing.data.value.creatorWallet
);
const isReserved = computed(
  () => session.value !== null && (session.value.user.isArbitrator || session.value.user.isTreasury)
);
const available = computed(() => listing.data.value?.status === "ACTIVE" && !listing.data.value.hidden);

const reviewLine = computed(() => {
  const summary = seller.data.value?.reviewSummary;
  if (summary === undefined) return "";
  if (summary.count === 0 || summary.averageRating === null) return "No reviews yet";
  return `${summary.averageRating.toFixed(1)} of 5 from ${summary.count} ${summary.count === 1 ? "review" : "reviews"}`;
});
</script>

<template>
  <PageLayout :title="listing.data.value?.title ?? 'Listing'">
    <LoadingCursor v-if="listing.loading.value && listing.data.value === null" label="Loading listing" />
    <NoticeBox v-else-if="listing.error.value" tone="danger" title="Listing not available">
      <p>{{ listing.error.value }}</p>
      <AppButton kind="text" :to="{ name: 'market' }">back to the market</AppButton>
    </NoticeBox>

    <template v-else-if="listing.data.value">
      <NoticeBox v-if="isOwner && !available" tone="warn" title="Only you can see this listing">
        <p>
          It is
          <StateTag :state="listing.data.value.hidden ? 'HIDDEN' : listing.data.value.status" /> and does not
          appear in the market.
          <template v-if="listing.data.value.hidden"> A moderator hid it.</template>
        </p>
      </NoticeBox>

      <UiPanel v-if="hasMedia">
        <ListingGallery :listing="listing.data.value" />
      </UiPanel>

      <UiPanel label="Description">
        <p class="description" data-testid="listing-description">
          {{ listing.data.value.description }}
        </p>
      </UiPanel>

      <UiPanel
        label="Licence modes"
        hint="You choose one mode in the request. It is fixed in the signed terms and decides who may use the delivered work. The creator keeps the copyright in both modes."
      >
        <div class="modes">
          <LicenceModeExplainer v-for="entry in modes" :key="entry.mode" :mode="entry.mode" />
        </div>
        <EmptyState v-if="modes.length === 0">This listing offers no licence mode</EmptyState>
      </UiPanel>
    </template>

    <template v-if="listing.data.value" #side>
      <UiPanel label="Indicative prices" hint="The creator quotes the final price in the offer.">
        <LicenceModePrices :listing="listing.data.value" />
      </UiPanel>

      <UiPanel label="Creator">
        <p class="seller">
          <RouterLink
            :to="{ name: 'profile', params: { address: listing.data.value.creatorWallet } }"
            data-testid="listing-seller"
            >{{ listing.data.value.creatorName }}</RouterLink
          >
        </p>
        <KeyValueList>
          <dt>Wallet</dt>
          <dd><HashValue :value="listing.data.value.creatorWallet" /></dd>
          <template v-if="reviewLine">
            <dt>Reviews</dt>
            <dd data-testid="listing-seller-reviews">{{ reviewLine }}</dd>
          </template>
        </KeyValueList>
      </UiPanel>

      <UiPanel>
        <template v-if="isOwner">
          <AppButton
            kind="primary"
            :to="{ name: 'listing-edit', params: { id: listing.data.value.id } }"
            data-testid="listing-edit"
            >Edit listing</AppButton
          >
        </template>
        <template v-else-if="isReserved">
          <AppButton
            kind="primary"
            disabled
            reason="Arbitrator and treasury accounts cannot trade"
            data-testid="listing-request"
            >Send a private request</AppButton
          >
        </template>
        <template v-else>
          <AppButton
            kind="primary"
            :to="{ name: 'listing-request', params: { id: listing.data.value.id } }"
            data-testid="listing-request"
            >Send a private request</AppButton
          >
          <p class="muted note">
            {{ session === null ? "Log in first. " : "" }}Free and non-binding.
            <InfoTip label="How a request works">
              <ol>
                <li>You send a private brief, a licence mode, and the arbitrators you accept.</li>
                <li>
                  The creator answers with one offer or rejects. An unanswered request expires after
                  {{ formatDuration(REQUEST_EXPIRY_SECONDS) }}.
                </li>
                <li>Both of you sign the same terms. Nothing is paid until you fund the signed order.</li>
              </ol>
            </InfoTip>
          </p>
        </template>
      </UiPanel>

      <ReportButton
        v-if="listing.data.value.status === 'ACTIVE'"
        target-type="LISTING"
        :target-id="listing.data.value.id"
        :owner-wallet="listing.data.value.creatorWallet"
      />
    </template>
  </PageLayout>
</template>

<style scoped>
.description {
  margin: 0;
  max-width: var(--measure);
  white-space: pre-wrap;
}

.modes {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.seller {
  margin: 0 0 var(--space-3);
  font-weight: var(--weight-medium);
}

.seller a {
  color: var(--color-text-strong);
}

.note {
  margin: var(--space-3) 0 0;
}
</style>
