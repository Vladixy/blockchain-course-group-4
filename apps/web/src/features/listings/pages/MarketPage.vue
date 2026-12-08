<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { LICENCE_MODE_LABELS, LICENCE_MODES } from "@group4/shared";
import type { LicenceMode, ListingDto } from "@group4/shared";
import { errorMessage } from "@/shared/api/client";
import { useTypedSearch } from "@/shared/composables";
import {
  ActionRow,
  AppButton,
  CardGrid,
  EmptyState,
  FormStack,
  HashValue,
  LoadingCursor,
  NoticeBox,
  PageLayout,
  SelectField,
  TextField,
} from "@/shared/ui";
import { session } from "@/features/auth";
import { listingsApi } from "../api/listings-api";
import type { ListingFilter } from "../api/listings-api";
import ListingCard from "../components/ListingCard.vue";

const route = useRoute();
const router = useRouter();

function queryValue(name: string): string {
  const value = route.query[name];
  return typeof value === "string" ? value : "";
}

function asMode(value: string): LicenceMode | undefined {
  return LICENCE_MODES.find((mode) => mode === value);
}

// in the url, shareable and back-button safe
const filter = computed<ListingFilter>(() => {
  const result: ListingFilter = {};
  const q = queryValue("q").trim();
  const mode = asMode(queryValue("mode"));
  const creator = queryValue("creator");
  if (q !== "") result.q = q;
  if (mode !== undefined) result.mode = mode;
  if (creator !== "") result.creator = creator;
  return result;
});

const searchText = ref(queryValue("q"));
const modeChoice = ref(queryValue("mode"));
const modeOptions = [
  { value: "", label: "Any licence mode" },
  ...LICENCE_MODES.map((mode) => ({ value: mode, label: LICENCE_MODE_LABELS[mode] })),
];

const items = shallowRef<ListingDto[]>([]);
const nextCursor = ref<string | null>(null);
const loading = ref(false);
// later searches keep old results meanwhile
const answered = ref(false);
const loadingMore = ref(false);
const error = ref("");
let ticket = 0;

async function load(more: boolean): Promise<void> {
  const mine = ++ticket;
  const cursor = more ? nextCursor.value : null;
  if (more) loadingMore.value = true;
  else loading.value = true;
  error.value = "";
  try {
    const page = await listingsApi.search(
      cursor === null ? filter.value : { ...filter.value, cursor },
    );
    if (mine !== ticket) return;
    items.value = more ? [...items.value, ...page.items] : page.items;
    nextCursor.value = page.nextCursor;
  } catch (caught) {
    if (mine === ticket) error.value = errorMessage(caught);
  } finally {
    if (mine === ticket) {
      answered.value = true;
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

// as text, reload only on real change
watch(
  () => JSON.stringify(filter.value),
  () => {
    if (route.name !== "market") return;
    // never rewrite while typing
    if (searchText.value.trim() !== queryValue("q").trim()) searchText.value = queryValue("q");
    modeChoice.value = queryValue("mode");
    void load(false);
  },
  { immediate: true },
);

async function search(): Promise<void> {
  const query: Record<string, string> = {};
  if (searchText.value.trim() !== "") query["q"] = searchText.value.trim();
  if (modeChoice.value !== "") query["mode"] = modeChoice.value;
  if (filter.value.creator !== undefined) query["creator"] = filter.value.creator;
  await router.replace({ name: "market", query });
}

// text on pause, mode and enter at once
const typed = useTypedSearch(searchText, () => void search());
watch(modeChoice, typed.now);

async function clearCreator(): Promise<void> {
  const query = { ...route.query };
  delete query["creator"];
  await router.replace({ name: "market", query });
}

const isFiltered = computed(() => Object.keys(filter.value).length > 0);
const canSell = computed(
  () =>
    session.value !== null && !session.value.user.isArbitrator && !session.value.user.isTreasury,
);
</script>

<template>
  <PageLayout
    title="Commissions"
    hint="Creators offer work to order. Send a creator a private brief and they answer with a final quote. The prices shown are indicative."
  >
    <template #actions>
      <AppButton
        v-if="canSell"
        kind="text"
        :to="{ name: 'my-listings' }"
        data-testid="market-my-listings"
        >my listings</AppButton
      >
    </template>

    <FormStack class="filters" @submit="typed.now">
      <div class="filters__row">
        <TextField
          v-model="searchText"
          label="Search"
          type="search"
          placeholder="Type to search titles and descriptions"
          :maxlength="100"
          data-testid="market-search"
        />
        <SelectField
          v-model="modeChoice"
          label="Licence mode"
          :options="modeOptions"
          data-testid="market-mode"
        />
      </div>
    </FormStack>

    <NoticeBox v-if="filter.creator" title="One creator">
      <p>Showing listings by <HashValue :value="filter.creator" />.</p>
      <AppButton kind="text" data-testid="market-clear-creator" @click="clearCreator"
        >show all creators</AppButton
      >
    </NoticeBox>

    <NoticeBox v-if="error" tone="danger" title="Could not load listings"
      ><p>{{ error }}</p></NoticeBox
    >

    <LoadingCursor v-if="!answered" label="Loading listings" />
    <template v-else-if="!error">
      <Transition name="appear">
        <EmptyState v-if="items.length === 0" data-testid="market-empty">{{
          isFiltered ? "No listings match this search" : "No listings yet"
        }}</EmptyState>
        <CardGrid v-else data-testid="market-listings">
          <ListingCard v-for="listing in items" :key="listing.id" :listing="listing" />
        </CardGrid>
      </Transition>
      <ActionRow v-if="nextCursor !== null">
        <AppButton
          :disabled="loadingMore"
          reason="Loading"
          data-testid="market-more"
          @click="load(true)"
          >Show more</AppButton
        >
      </ActionRow>
    </template>
  </PageLayout>
</template>

<style scoped>
.filters__row {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: var(--space-4);
}

@media (max-width: 720px) {
  .filters__row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
