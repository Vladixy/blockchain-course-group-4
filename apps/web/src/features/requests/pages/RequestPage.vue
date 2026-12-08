<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { createOrderSchema, LICENCE_MODES, REQUEST_EXPIRY_SECONDS, TEXT_LIMITS } from "@group4/shared";
import type { LicenceMode } from "@group4/shared";
import { ApiError } from "@/shared/api/client";
import { useLoader, useRunning, useSubmit } from "@/shared/composables";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { formatDuration } from "@/shared/format";
import {
  AppButton,
  EthAmount,
  FormStack,
  KeyValueList,
  LoadingCursor,
  NoticeBox,
  PageLayout,
  SelectField,
  TextAreaField,
  UiPanel,
} from "@/shared/ui";
import { refreshSession, session } from "@/features/auth";
import { fetchListing, LicenceModeExplainer, ListingSummary, offeredModes } from "@/features/listings";
import { requestsApi } from "../api/requests-api";
import ArbitratorShortlist from "../components/ArbitratorShortlist.vue";

const route = useRoute();
const router = useRouter();
const listingId = computed(() => (typeof route.params["id"] === "string" ? route.params["id"] : ""));

const listing = useLoader(() => fetchListing(listingId.value), false);
const modes = computed(() => (listing.data.value === null ? [] : offeredModes(listing.data.value)));

const mode = ref("");
const brief = ref("");
const accepted = ref<string[]>([]);
const errors = ref<Record<string, string>>({});
// session flag may be stale
const identityRefused = ref(false);
const listingChanged = ref(false);

async function loadListing(): Promise<void> {
  listingChanged.value = false;
  const loaded = await listing.reload();
  if (loaded === null) return;
  const offered = offeredModes(loaded);
  if (!offered.some((entry) => entry.mode === mode.value))
    mode.value = offered.length === 1 ? (offered[0]?.mode ?? "") : "";
}

watch(listingId, (id) => void (id !== "" && route.name === "listing-request" && loadListing()), {
  immediate: true,
});

onMounted(() => {
  // identity may have changed in another tab
  refreshSession().catch(() => undefined);
});

const arbitrators = computed(() => runtimeConfig.value?.arbitrators ?? []);
const feeBps = computed(() => runtimeConfig.value?.feeBps ?? 0);
const isOwner = computed(
  () => listing.data.value !== null && listing.data.value.creatorWallet === session.value?.user.wallet
);
const isReserved = computed(
  () => session.value !== null && (session.value.user.isArbitrator || session.value.user.isTreasury)
);
const identityMissing = computed(
  () => identityRefused.value || session.value?.user.hasLegalIdentity === false
);

const modeOptions = computed(() => [
  ...(modes.value.length > 1 ? [{ value: "", label: "Choose a licence mode" }] : []),
  ...modes.value.map((entry) => ({ value: entry.mode, label: entry.label })),
]);
const chosenMode = computed<LicenceMode | undefined>(() =>
  LICENCE_MODES.find((entry) => entry === mode.value)
);
const chosenPrice = computed(
  () => modes.value.find((entry) => entry.mode === chosenMode.value)?.priceWei ?? null
);

function validate() {
  const result = createOrderSchema.safeParse({
    listingId: listingId.value,
    listingVersion: listing.data.value?.version ?? 0,
    licenceMode: mode.value,
    brief: brief.value,
    acceptedArbitrators: accepted.value,
  });
  const found: Record<string, string> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = typeof issue.path[0] === "string" ? issue.path[0] : "form";
      found[key] ??= issue.message;
    }
    if (found["licenceMode"] !== undefined)
      found["licenceMode"] = "Choose one of the licence modes this listing offers";
    if (found["brief"] !== undefined && brief.value.trim() === "")
      found["brief"] = "Describe the work you want";
  }
  errors.value = found;
  return result.success ? result.data : null;
}

const { error, submit } = useSubmit();
// busy through the navigation, the result
const { running, run } = useRunning<"SEND">();

function send(): void {
  const input = validate();
  if (input === null) return;
  void run("SEND", async () => {
    const order = await submit(async (key) => {
      try {
        return await requestsApi.create(input, key);
      } catch (caught) {
        if (caught instanceof ApiError && caught.code === "LEGAL_IDENTITY_REQUIRED")
          identityRefused.value = true;
        if (caught instanceof ApiError && caught.code === "VERSION_CONFLICT") listingChanged.value = true;
        throw caught;
      }
    });
    if (order !== null) await router.push({ name: "order", params: { id: order.id } });
  });
}

const blockedReason = computed(() => {
  if (isOwner.value) return "This is your own listing";
  if (isReserved.value) return "Arbitrator and treasury accounts cannot trade";
  if (identityMissing.value) return "Declare your legal identity first";
  if (arbitrators.value.length === 0) return "No approved arbitrators are configured";
  return "";
});
</script>

<template>
  <PageLayout columns title="Private request">
    <template #hint>
      <p>Only the creator sees this request. Sending it costs nothing.</p>
      <ol>
        <li>The creator answers with one offer and a final price, or rejects the request.</li>
        <li>
          You can cancel until an offer exists. Without an answer the request expires after
          {{ formatDuration(REQUEST_EXPIRY_SECONDS) }}.
        </li>
        <li>You both sign the offer, and then you pay the price into escrow.</li>
      </ol>
    </template>

    <LoadingCursor v-if="listing.loading.value && listing.data.value === null" label="Loading listing" />
    <NoticeBox v-else-if="listing.error.value" tone="danger" title="Listing not available">
      <p>{{ listing.error.value }}</p>
      <AppButton kind="text" :to="{ name: 'market' }">back to the market</AppButton>
    </NoticeBox>

    <template v-else-if="listing.data.value">
      <NoticeBox v-if="isOwner" tone="warn" title="This is your own listing">
        <p>You cannot order from yourself.</p>
        <AppButton kind="text" :to="{ name: 'listing-edit', params: { id: listing.data.value.id } }"
          >edit the listing</AppButton
        >
      </NoticeBox>
      <NoticeBox v-else-if="isReserved" tone="warn" title="This account cannot trade">
        <p>Arbitrator and treasury wallets cannot buy or sell. Log in with a member wallet.</p>
      </NoticeBox>
      <NoticeBox
        v-else-if="identityMissing"
        tone="warn"
        title="Declare your legal identity first"
        data-testid="request-identity-required"
      >
        <p>
          A request needs your legal name, country, and contact email. They never go on-chain; the creator
          sees them only if a dispute is opened.
        </p>
        <AppButton
          :to="{ name: 'my-profile', query: { next: route.fullPath } }"
          data-testid="request-go-profile"
          >Go to my profile</AppButton
        >
      </NoticeBox>

      <UiPanel label="Your request">
        <FormStack @submit="send">
          <SelectField
            v-model="mode"
            label="Licence mode"
            :options="modeOptions"
            :error="errors['licenceMode']"
            data-testid="request-mode"
          />
          <LicenceModeExplainer v-if="chosenMode" :mode="chosenMode" />

          <TextAreaField
            v-model="brief"
            label="Brief"
            :rows="10"
            :maxlength="TEXT_LIMITS.brief"
            :error="errors['brief']"
            :help="`What you need, in which format, and anything the creator must know. ${brief.length} of ${TEXT_LIMITS.brief} characters. The brief is hashed into the signed terms; changing it later needs a new request.`"
            data-testid="request-brief"
          />

          <ArbitratorShortlist
            v-model="accepted"
            :arbitrators="arbitrators"
            :fee-bps="feeBps"
            :error="errors['acceptedArbitrators']"
            data-testid="request-arbitrators"
          />

          <NoticeBox v-if="error && !identityRefused" tone="danger" title="Request not sent">
            <p>{{ error }}</p>
            <AppButton
              v-if="listingChanged"
              kind="text"
              data-testid="request-reload-listing"
              @click="loadListing"
              >reload the listing</AppButton
            >
          </NoticeBox>

          <template #actions>
            <AppButton
              kind="primary"
              type="submit"
              :busy="running !== null"
              :disabled="blockedReason !== ''"
              :reason="blockedReason"
              data-testid="request-send"
              >Send request</AppButton
            >
            <AppButton kind="text" :to="{ name: 'listing', params: { id: listing.data.value.id } }"
              >back to the listing</AppButton
            >
          </template>
        </FormStack>
      </UiPanel>
    </template>

    <template v-if="listing.data.value" #side>
      <ListingSummary :listing="listing.data.value" />

      <UiPanel label="What you are sending">
        <KeyValueList>
          <dt>Licence mode</dt>
          <dd data-testid="request-summary-mode">
            {{ modes.find((entry) => entry.mode === chosenMode)?.label ?? "Not chosen" }}
          </dd>
          <dt>Indicative price</dt>
          <dd><EthAmount :wei="chosenPrice" /></dd>
          <dt>Arbitrators</dt>
          <dd data-testid="request-summary-arbitrators">
            {{ accepted.length === 0 ? "None ticked" : `${accepted.length} of ${arbitrators.length}` }}
          </dd>
        </KeyValueList>
      </UiPanel>
    </template>
  </PageLayout>
</template>
