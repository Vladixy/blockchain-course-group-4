<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { OUTCOME_LABELS } from "@group4/shared";
import type { DisputeDto } from "@group4/shared";
import { errorMessage } from "@/shared/api/client";
import { useChainClock } from "@/shared/chain";
import { useLoader } from "@/shared/composables";
import { formatTime } from "@/shared/format";
import {
  AppButton,
  DataTable,
  DeadlineCountdown,
  EmptyState,
  EthAmount,
  HashValue,
  LoadingCursor,
  NoticeBox,
  PageLayout,
  SelectField,
  StateTag,
  UiPanel,
} from "@/shared/ui";
import type { Column } from "@/shared/ui";
import { disputesApi } from "../api/disputes-api";
import { disputeStep, disputeWaiting, noteDisputes } from "../model/dispute-attention";

const clock = useChainClock();
const filter = ref("");
const FILTERS = [
  { value: "", label: "All cases" },
  { value: "active", label: "Active" },
  { value: "terminal", label: "Ended" },
];
const status = computed(() =>
  filter.value === "active" || filter.value === "terminal" ? filter.value : undefined,
);

const items = ref<DisputeDto[]>([]);
const nextCursor = ref<string | null>(null);
const moreError = ref("");
const loadingMore = ref(false);

const loader = useLoader(async () => {
  const page = await disputesApi.list(status.value);
  items.value = page.items;
  nextCursor.value = page.nextCursor;
  return page;
});
watch(filter, () => void loader.reload());
// nav count follows this list
watch(items, (list) => noteDisputes(list));

const stepOf = (dispute: DisputeDto) => disputeStep(dispute, clock.value.time);
const waitingOf = (dispute: DisputeDto) => disputeWaiting(dispute, clock.value.time);
const waiting = computed(() => items.value.filter((dispute) => stepOf(dispute) !== null).length);

async function loadMore(): Promise<void> {
  if (nextCursor.value === null) return;
  loadingMore.value = true;
  moreError.value = "";
  try {
    const page = await disputesApi.list(status.value, nextCursor.value);
    items.value = [...items.value, ...page.items];
    nextCursor.value = page.nextCursor;
  } catch (error) {
    moreError.value = errorMessage(error);
  } finally {
    loadingMore.value = false;
  }
}

const COLUMNS: Column[] = [
  { key: "case", label: "Case" },
  { key: "role", label: "Your role" },
  { key: "state", label: "State" },
  { key: "deadline", label: "Arbitration deadline" },
  { key: "price", label: "Escrow", numeric: true },
  { key: "deposit", label: "Deposit", numeric: true },
];
const ROLE_WORDS: Record<DisputeDto["role"], string> = {
  BUYER: "Buyer",
  SELLER: "Seller",
  ARBITRATOR: "Arbitrator",
};
</script>

<template>
  <PageLayout
    title="Disputes"
    hint="Cases where you are the buyer, the seller, or the arbitrator named in the signed terms."
  >
    <template v-if="waiting > 0" #lead>
      <p data-testid="disputes-waiting">
        {{ waiting }} {{ waiting === 1 ? "case needs" : "cases need" }} your action.
      </p>
    </template>
    <UiPanel>
      <div class="filter">
        <SelectField
          v-model="filter"
          label="Show"
          :options="FILTERS"
          data-testid="disputes-filter"
        />
      </div>
      <LoadingCursor v-if="loader.loading.value && items.length === 0" label="Loading cases" />
      <NoticeBox v-else-if="loader.error.value" tone="danger" title="Not loaded"
        ><p>{{ loader.error.value }}</p></NoticeBox
      >
      <EmptyState v-else-if="items.length === 0">No disputes</EmptyState>
      <DataTable
        v-else
        :columns="COLUMNS"
        :rows="items"
        :row-key="(row) => row.id"
        caption="Your disputes"
        data-testid="disputes-table"
      >
        <template #cell-case="{ row }">
          <AppButton
            kind="text"
            size="table"
            :to="{ name: 'dispute', params: { id: row.id } }"
            :data-testid="`dispute-row-${row.id}`"
          >
            case {{ row.id.slice(0, 8) }}
          </AppButton>
          <span class="sub">order <HashValue :value="row.orderKey" /></span>
        </template>
        <template #cell-role="{ row }">{{ ROLE_WORDS[row.role] }}</template>
        <template #cell-state="{ row }">
          <StateTag :state="row.status" />
          <span v-if="row.outcome" class="sub">{{ OUTCOME_LABELS[row.outcome.outcome] }}</span>
          <span v-if="stepOf(row)" class="step" data-testid="dispute-next-step">{{
            stepOf(row)
          }}</span>
          <span v-else-if="waitingOf(row)" class="sub" data-testid="dispute-waiting-on">{{
            waitingOf(row)
          }}</span>
        </template>
        <template #cell-deadline="{ row }">
          <DeadlineCountdown
            v-if="row.status === 'ACTIVE' && row.arbitrationDeadline !== null"
            :deadline="row.arbitrationDeadline"
          />
          <span v-else-if="row.outcome" class="muted"
            >settled {{ formatTime(row.outcome.settledAt) }}</span
          >
          <span v-else class="muted">-</span>
        </template>
        <template #cell-price="{ row }"><EthAmount :wei="row.priceWei" /></template>
        <template #cell-deposit="{ row }"><EthAmount :wei="row.depositWei" /></template>
      </DataTable>
      <div v-if="nextCursor !== null" class="more">
        <AppButton
          kind="secondary"
          :busy="loadingMore"
          data-testid="disputes-more"
          @click="loadMore"
          >Show more</AppButton
        >
      </div>
      <NoticeBox v-if="moreError" tone="danger"
        ><p>{{ moreError }}</p></NoticeBox
      >
    </UiPanel>
  </PageLayout>
</template>

<style scoped>
.filter {
  max-width: var(--side-width);
  margin-bottom: var(--space-4);
}

.sub {
  display: block;
  font-size: var(--text-small);
  color: var(--color-text-muted);
}

.step {
  display: block;
  color: var(--color-warn);
  font-weight: var(--weight-medium);
}

.more {
  margin-top: var(--space-4);
}
</style>
