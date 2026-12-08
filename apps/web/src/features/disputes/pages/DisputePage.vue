<script setup lang="ts">
import { computed, watch } from "vue";
import { useRoute } from "vue-router";
import type {
  AgreementRecordDto,
  DeliveryDto,
  DisputeDto,
  OrderAction,
  OrderActionState,
  OrderDto,
} from "@group4/shared";
import { errorMessage } from "@/shared/api/client";
import { useChainClock } from "@/shared/chain";
import { useLoader } from "@/shared/composables";
import { formatTime } from "@/shared/format";
import {
  AppButton,
  DeadlineCountdown,
  EmptyState,
  EthAmount,
  HashValue,
  KeyValueList,
  LoadingCursor,
  NoticeBox,
  PageLayout,
  StateTag,
  UiPanel,
} from "@/shared/ui";
import { disputesApi } from "../api/disputes-api";
import CaseDeliveryPanel from "../components/CaseDeliveryPanel.vue";
import CaseTermsPanel from "../components/CaseTermsPanel.vue";
import ClaimTimeoutAction from "../components/ClaimTimeoutAction.vue";
import EvidencePanel from "../components/EvidencePanel.vue";
import OutcomePanel from "../components/OutcomePanel.vue";
import PartyDetailsPanel from "../components/PartyDetailsPanel.vue";
import ResolutionForm from "../components/ResolutionForm.vue";
import { noteDisputes } from "../model/dispute-attention";
import { findAction, liveActionStates } from "../model/live-actions";

interface CaseView {
  dispute: DisputeDto;
  // null for arbitrator once settled
  order: OrderDto | null;
  delivery: DeliveryDto | null;
  record: AgreementRecordDto | null;
  recordProblem: string;
}

const route = useRoute();
const id = computed(() => String(route.params["id"] ?? ""));
const clock = useChainClock();

function settledValue<T>(result: PromiseSettledResult<T | null>): T | null {
  return result.status === "fulfilled" ? result.value : null;
}

// others get 404
async function load(): Promise<CaseView | null> {
  const dispute = await disputesApi.get(id.value);
  if (dispute === null) return null;
  const isParty = dispute.role !== "ARBITRATOR";
  const [order, delivery, record] = await Promise.allSettled([
    disputesApi.order(dispute.orderId),
    disputesApi.delivery(dispute.orderId),
    isParty ? disputesApi.agreementRecord(dispute.orderId) : Promise.resolve(null),
  ]);
  return {
    dispute,
    order: settledValue(order),
    delivery: settledValue(delivery),
    record: settledValue(record),
    recordProblem: record.status === "rejected" ? errorMessage(record.reason) : "",
  };
}

const loader = useLoader(load);
watch(id, () => void loader.reload());
// nav count updates right after a decision or claim
watch(
  () => loader.data.value?.dispute,
  (dispute) => {
    if (dispute) noteDisputes([dispute]);
  },
);

const view = computed(() => loader.data.value);
const notFound = computed(
  () => !loader.loading.value && loader.error.value === "" && view.value === null,
);

const ROLE_TEXT: Record<DisputeDto["role"], string> = {
  BUYER: "You are the buyer in this case.",
  SELLER: "You are the seller in this case.",
  ARBITRATOR: "You are the arbitrator named in this order's signed terms.",
};

const timeoutAction = computed(() => {
  const order = view.value?.order;
  if (
    order === null ||
    order === undefined ||
    order.chain?.state !== "DISPUTED" ||
    order.role === "ARBITRATOR"
  )
    return null;
  return findAction(liveActionStates(order, clock.value.time), "CLAIM_ARBITRATION_TIMEOUT");
});

const canResolve = computed(() => {
  const dispute = view.value?.dispute;
  if (
    dispute === undefined ||
    dispute.role !== "ARBITRATOR" ||
    dispute.status !== "ACTIVE" ||
    dispute.outcome !== null
  )
    return false;
  if (dispute.arbitrationDeadline === null) return false;
  // shared rule on live chain time
  return orderAction("RESOLVE_DISPUTE")?.enabled ?? true;
});

function orderAction(action: OrderAction): OrderActionState | null {
  const order = view.value?.order;
  if (order === null || order === undefined) return null;
  return findAction(liveActionStates(order, clock.value.time), action);
}

// empty when allowed
const evidenceBlocked = computed(() => {
  const action = orderAction("ADD_EVIDENCE");
  return action === null || action.enabled ? "" : action.reason;
});

function evidenceAdded(dispute: DisputeDto): void {
  if (view.value !== null) loader.data.value = { ...view.value, dispute };
}
</script>

<template>
  <PageLayout title="Dispute">
    <template #lead>
      <p v-if="view">{{ ROLE_TEXT[view.dispute.role] }}</p>
    </template>
    <template #actions>
      <AppButton kind="text" :to="{ name: 'disputes' }">all disputes</AppButton>
    </template>

    <LoadingCursor v-if="loader.loading.value && !view" label="Loading the case" />
    <NoticeBox v-else-if="loader.error.value" tone="danger" title="The case could not be loaded"
      ><p>{{ loader.error.value }}</p></NoticeBox
    >
    <UiPanel v-else-if="notFound" data-testid="dispute-not-found">
      <EmptyState>No such dispute</EmptyState>
      <p class="muted">It does not exist, or you are not part of it.</p>
    </UiPanel>

    <template v-else-if="view">
      <NoticeBox v-if="view.dispute.status === 'DRAFT'" tone="warn" title="Not open yet">
        <p>
          The dispute opens only once the deposit transaction is mined before the review deadline.
          Send it from the order page.
        </p>
      </NoticeBox>

      <UiPanel label="Reason of the buyer" data-testid="dispute-reason-panel">
        <p v-if="view.dispute.reason !== null" class="reason">{{ view.dispute.reason }}</p>
        <p v-else class="muted">
          Reason not stored: the dispute was opened outside the application.
        </p>
        <KeyValueList class="hashes">
          <dt>Reason hash</dt>
          <dd><HashValue :value="view.dispute.reasonHash" /></dd>
          <dt>Opened</dt>
          <dd>{{ formatTime(view.dispute.openedAt) }}</dd>
        </KeyValueList>
      </UiPanel>

      <OutcomePanel
        v-if="view.dispute.outcome"
        :dispute="view.dispute"
        :outcome="view.dispute.outcome"
      />

      <ResolutionForm
        v-if="canResolve"
        :dispute="view.dispute"
        :licence-mode="view.order?.licenceMode ?? null"
        @resolved="loader.reload()"
      />

      <CaseTermsPanel :dispute="view.dispute" :order="view.order" />
      <CaseDeliveryPanel :delivery="view.delivery" />
      <EvidencePanel
        :dispute="view.dispute"
        :blocked-reason="evidenceBlocked"
        @updated="evidenceAdded"
      />
      <PartyDetailsPanel
        v-if="view.dispute.role !== 'ARBITRATOR'"
        :order-id="view.dispute.orderId"
        :record="view.record"
        :unavailable="view.recordProblem"
      />
      <UiPanel v-else label="Legal details of the parties">
        <p class="muted">Released only to the parties, not to the arbitrator.</p>
      </UiPanel>
    </template>

    <template v-if="view" #side>
      <UiPanel label="Case">
        <p class="state"><StateTag :state="view.dispute.status" data-testid="dispute-status" /></p>
        <KeyValueList>
          <dt>Escrow</dt>
          <dd><EthAmount :wei="view.dispute.priceWei" strong /></dd>
          <dt>Deposit</dt>
          <dd><EthAmount :wei="view.dispute.depositWei" data-testid="dispute-deposit-amount" /></dd>
          <template v-if="view.dispute.arbitrationDeadline !== null">
            <dt>Arbitration deadline</dt>
            <dd>
              <DeadlineCountdown
                :deadline="view.dispute.arbitrationDeadline"
                data-testid="dispute-deadline"
              />
            </dd>
          </template>
        </KeyValueList>
      </UiPanel>
      <UiPanel v-if="view.order && timeoutAction" label="Timeout fallback">
        <ClaimTimeoutAction
          :order-id="view.order.id"
          :order-key="view.order.orderKey"
          :action="timeoutAction"
          @changed="loader.reload()"
        />
      </UiPanel>
    </template>
  </PageLayout>
</template>

<style scoped>
.reason {
  white-space: pre-wrap;
  max-width: var(--measure);
  margin: 0;
}

.hashes {
  margin-top: var(--space-4);
}

.state {
  margin: 0 0 var(--space-4);
}
</style>
