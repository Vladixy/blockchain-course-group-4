<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import type { ListingDto, ProductDto, ProfileDto, ReviewDto } from "@group4/shared";
import { currentWallet } from "@/features/auth";
import { ReportButton } from "@/features/moderation";
import { ReviewList, reviewsApi } from "@/features/reviews";
import { errorMessage } from "@/shared/api/client";
import { useLoader } from "@/shared/composables";
import { runtimeConfig } from "@/shared/config/runtime-config";
import {
  AppButton,
  EmptyState,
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
import { profilesApi } from "../api/profiles-api";

interface ProfileView {
  profile: ProfileDto;
  reviews: ReviewDto[];
  reviewsCursor: string | null;
  listings: ListingDto[];
  products: ProductDto[];
}

const route = useRoute();
const address = computed(() => String(route.params["address"] ?? "").toLowerCase());

async function load(): Promise<ProfileView | null> {
  if (!/^0x[0-9a-f]{40}$/.test(address.value)) return null;
  const profile = await profilesApi.profile(address.value);
  if (profile === null) return null;
  const [reviews, listings, products] = await Promise.all([
    reviewsApi.ofSeller(address.value),
    profilesApi.listingsOf(address.value),
    profilesApi.productsOf(address.value),
  ]);
  return {
    profile,
    reviews: reviews.items,
    reviewsCursor: reviews.nextCursor,
    listings: listings.items,
    products: products.items,
  };
}

const loader = useLoader(load);
watch(address, () => void loader.reload());
const view = computed(() => loader.data.value);
const notFound = computed(
  () => !loader.loading.value && loader.error.value === "" && view.value === null,
);
const isOwn = computed(() => currentWallet.value === address.value);

const roles = computed(() => {
  const config = runtimeConfig.value;
  const tags: string[] = [];
  if (
    view.value?.profile.isArbitrator ||
    config?.arbitrators.some((entry) => entry.address.toLowerCase() === address.value)
  )
    tags.push("ARBITRATOR");
  if (config?.treasury.toLowerCase() === address.value) tags.push("TREASURY");
  return tags;
});

const moreLoading = ref(false);
const moreError = ref("");
async function moreReviews(): Promise<void> {
  const current = view.value;
  if (current === null || current.reviewsCursor === null) return;
  moreLoading.value = true;
  moreError.value = "";
  try {
    const page = await reviewsApi.ofSeller(address.value, current.reviewsCursor);
    loader.data.value = {
      ...current,
      reviews: [...current.reviews, ...page.items],
      reviewsCursor: page.nextCursor,
    };
  } catch (error) {
    moreError.value = errorMessage(error);
  } finally {
    moreLoading.value = false;
  }
}

function listingPrice(listing: ListingDto): string | null {
  return listing.exclusivePriceWei ?? listing.resalePriceWei;
}
</script>

<template>
  <PageLayout :title="view?.profile.displayName ?? 'Profile'">
    <template v-if="view" #lead>
      <p class="lead">
        <HashValue :value="view.profile.wallet" />
        <StateTag
          v-for="role in roles"
          :key="role"
          :state="role"
          :data-testid="`profile-role-${role.toLowerCase()}`"
        />
        <InfoTip
          v-if="roles.includes('ARBITRATOR')"
          label="About arbitrators"
          text="An approved arbitrator decides disputes on orders whose signed terms name them. Arbitrators and the treasury cannot buy or sell here."
        />
      </p>
    </template>
    <template v-if="isOwn" #actions>
      <AppButton kind="text" :to="{ name: 'my-profile' }" data-testid="edit-own-profile"
        >edit my profile</AppButton
      >
    </template>

    <LoadingCursor v-if="loader.loading.value && !view" label="Loading the profile" />
    <NoticeBox v-else-if="loader.error.value" tone="danger" title="Not loaded"
      ><p>{{ loader.error.value }}</p></NoticeBox
    >
    <UiPanel v-else-if="notFound" data-testid="profile-not-found"
      ><EmptyState>No member uses this wallet</EmptyState></UiPanel
    >

    <template v-else-if="view">
      <UiPanel label="About" data-testid="profile-about">
        <p v-if="view.profile.bio" class="bio" data-testid="profile-bio">{{ view.profile.bio }}</p>
        <EmptyState v-else>No description</EmptyState>
      </UiPanel>

      <UiPanel label="Reviews received" data-testid="profile-reviews">
        <ReviewList :reviews="view.reviews" />
        <div v-if="view.reviewsCursor !== null" class="more">
          <AppButton
            kind="secondary"
            :disabled="moreLoading"
            reason="Loading"
            data-testid="profile-reviews-more"
            @click="moreReviews"
            >Show more</AppButton
          >
        </div>
        <NoticeBox v-if="moreError" tone="danger"
          ><p>{{ moreError }}</p></NoticeBox
        >
      </UiPanel>

      <UiPanel
        v-if="view.listings.length > 0"
        label="Commission listings"
        data-testid="profile-listings"
      >
        <ul class="items">
          <li v-for="listing in view.listings" :key="listing.id" class="item">
            <AppButton kind="text" :to="{ name: 'listing', params: { id: listing.id } }">{{
              listing.title
            }}</AppButton>
            <span class="muted">from <EthAmount :wei="listingPrice(listing)" /></span>
            <ReportButton
              target-type="LISTING"
              :target-id="listing.id"
              :owner-wallet="listing.creatorWallet"
              :data-testid="`report-listing-${listing.id}`"
            />
          </li>
        </ul>
      </UiPanel>

      <UiPanel v-if="view.products.length > 0" label="Products" data-testid="profile-products">
        <ul class="items">
          <li v-for="product in view.products" :key="product.id" class="item">
            <AppButton kind="text" :to="{ name: 'product', params: { id: product.id } }">{{
              product.title
            }}</AppButton>
            <span class="muted"><EthAmount :wei="product.priceWei" /></span>
            <ReportButton
              target-type="PRODUCT"
              :target-id="product.id"
              :owner-wallet="product.creatorWallet"
              :data-testid="`report-product-${product.id}`"
            />
          </li>
        </ul>
      </UiPanel>
    </template>

    <template v-if="view" #side>
      <UiPanel
        label="Summary"
        hint="Reviews come from buyers of settled commissions, one per order."
      >
        <KeyValueList>
          <dt>Reviews</dt>
          <dd data-testid="profile-review-count">{{ view.profile.reviewSummary.count }}</dd>
          <dt>Average rating</dt>
          <dd data-testid="profile-average-rating">
            {{
              view.profile.reviewSummary.averageRating === null
                ? "-"
                : `${view.profile.reviewSummary.averageRating} / 5`
            }}
          </dd>
        </KeyValueList>
      </UiPanel>
    </template>
  </PageLayout>
</template>

<style scoped>
.lead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  margin: 0;
}

.bio {
  white-space: pre-wrap;
  max-width: var(--measure);
  margin: 0;
}

.items {
  list-style: none;
  margin: 0;
  padding: 0;
}

.item {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2) var(--space-4);
  padding: var(--space-2) 0;
  border-bottom: var(--border-width) solid var(--color-line);
}

.item:last-child {
  border-bottom: none;
}

.more {
  margin-top: var(--space-4);
}
</style>
