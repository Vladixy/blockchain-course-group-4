<script setup lang="ts">
import { computed, ref } from "vue";
import { RouterLink } from "vue-router";
import type { ListingDto, ListingStatus } from "@group4/shared";
import { errorMessage } from "@/shared/api/client";
import { useLoader } from "@/shared/composables";
import { formatTime } from "@/shared/format";
import type { Column } from "@/shared/ui";
import {
  ActionRow,
  AppButton,
  DataTable,
  EmptyState,
  LoadingCursor,
  NoticeBox,
  PageLayout,
  StateTag,
  UiDialog,
} from "@/shared/ui";
import { session } from "@/features/auth";
import { listingsApi } from "../api/listings-api";
import LicenceModePrices from "../components/LicenceModePrices.vue";
import { withStatus } from "../model/listing-modes";

const listings = useLoader(async () => (await listingsApi.mine()).items);

// status, changed and actions change in place on publish and deactivate; widths fit their widest state
const columns: Column[] = [
  { key: "title", label: "Listing" },
  { key: "status", label: "Status", width: "96px" },
  { key: "prices", label: "Indicative prices" },
  { key: "updated", label: "Changed", width: "152px" },
  { key: "actions", label: "Actions", width: "288px" },
];

const isReserved = computed(
  () =>
    session.value !== null && (session.value.user.isArbitrator || session.value.user.isTreasury),
);
// stays set until the list has reloaded, so the row changes once
const pending = ref<{ id: string; kind: "status" | "delete" } | null>(null);
const actionError = ref("");
const deleting = ref<ListingDto | null>(null);

const savingStatus = (listing: ListingDto) =>
  pending.value?.kind === "status" && pending.value.id === listing.id;

async function setStatus(listing: ListingDto, status: ListingStatus): Promise<void> {
  if (pending.value !== null) return;
  pending.value = { id: listing.id, kind: "status" };
  actionError.value = "";
  try {
    await listingsApi.update(listing.id, withStatus(listing, status), listing.version);
  } catch (caught) {
    actionError.value = errorMessage(caught);
  } finally {
    await listings.reload();
    pending.value = null;
  }
}

async function confirmDelete(): Promise<void> {
  const listing = deleting.value;
  if (listing === null || pending.value !== null) return;
  pending.value = { id: listing.id, kind: "delete" };
  actionError.value = "";
  try {
    await listingsApi.remove(listing.id);
  } catch (caught) {
    actionError.value = errorMessage(caught);
  } finally {
    await listings.reload();
    deleting.value = null;
    pending.value = null;
  }
}
</script>

<template>
  <PageLayout
    title="My listings"
    hint="Changes apply to future requests only; a request already sent keeps the listing as it was."
  >
    <template #actions>
      <AppButton
        kind="primary"
        :to="{ name: 'listing-new' }"
        :disabled="isReserved"
        reason="Arbitrator and treasury accounts cannot trade"
        data-testid="listing-create"
        >New listing</AppButton
      >
    </template>

    <NoticeBox v-if="actionError" tone="danger" title="The change was not saved"
      ><p>{{ actionError }}</p></NoticeBox
    >
    <NoticeBox v-if="listings.error.value" tone="danger" title="Could not load your listings"
      ><p>{{ listings.error.value }}</p></NoticeBox
    >

    <LoadingCursor
      v-if="listings.loading.value && listings.data.value === null"
      label="Loading your listings"
    />
    <template v-else-if="listings.data.value">
      <EmptyState v-if="listings.data.value.length === 0" data-testid="my-listings-empty"
        >No listings yet</EmptyState
      >
      <DataTable
        v-else
        :columns="columns"
        :rows="listings.data.value"
        :row-key="(row) => row.id"
        caption="Your commission listings"
        data-testid="my-listings"
      >
        <template #cell-title="{ row }">
          <RouterLink
            :to="{ name: 'listing', params: { id: row.id } }"
            :data-testid="`my-listing-${row.id}`"
            >{{ row.title }}</RouterLink
          >
        </template>
        <template #cell-status="{ row }">
          <span class="tags" :data-testid="`my-listing-status-${row.id}`">
            <StateTag :state="row.status" />
            <StateTag v-if="row.hidden" state="HIDDEN" />
          </span>
        </template>
        <template #cell-prices="{ row }">
          <LicenceModePrices :listing="row" />
        </template>
        <template #cell-updated="{ row }">
          <span class="muted">{{ formatTime(row.updatedAt) }}</span>
        </template>
        <template #cell-actions="{ row }">
          <ActionRow>
            <AppButton
              size="table"
              :to="{ name: 'listing-edit', params: { id: row.id } }"
              :data-testid="`listing-edit-${row.id}`"
              >Edit</AppButton
            >
            <AppButton
              v-if="row.status !== 'ACTIVE'"
              size="table"
              :busy="savingStatus(row)"
              :disabled="pending !== null || isReserved"
              :reason="isReserved ? 'Reserved accounts cannot trade' : ''"
              :data-testid="`listing-activate-${row.id}`"
              @click="setStatus(row, 'ACTIVE')"
              >Publish</AppButton
            >
            <AppButton
              v-else
              size="table"
              :busy="savingStatus(row)"
              :disabled="pending !== null"
              :data-testid="`listing-deactivate-${row.id}`"
              @click="setStatus(row, 'INACTIVE')"
              >Deactivate</AppButton
            >
            <AppButton
              v-if="row.status === 'DRAFT'"
              kind="danger"
              size="table"
              :disabled="pending !== null"
              :data-testid="`listing-delete-${row.id}`"
              @click="deleting = row"
              >Delete</AppButton
            >
          </ActionRow>
        </template>
      </DataTable>
      <p v-if="listings.data.value.length > 0" class="muted">
        A published listing cannot be deleted or made a draft again. Deactivate it to stop new
        requests.
      </p>
    </template>

    <UiDialog :open="deleting !== null" title="Delete this draft?" @close="deleting = null">
      <p>The draft “{{ deleting?.title }}” will be removed.</p>
      <template #actions>
        <AppButton @click="deleting = null">Keep it</AppButton>
        <AppButton
          kind="danger"
          :busy="pending?.kind === 'delete'"
          data-testid="listing-delete-confirm"
          @click="confirmDelete"
          >Delete draft</AppButton
        >
      </template>
    </UiDialog>
  </PageLayout>
</template>

<style scoped>
.tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
