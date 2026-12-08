<script setup lang="ts">
import type { AgreementRecordDto, PartyRecordDto } from "@group4/shared";
import { AppButton, HashValue, KeyValueList, NoticeBox, UiPanel } from "@/shared/ui";

// arbitrator never sees these
defineProps<{ orderId: string; record: AgreementRecordDto | null; unavailable: string }>();

const parties = (record: AgreementRecordDto): { label: string; party: PartyRecordDto }[] => [
  { label: "Buyer", party: record.buyer },
  { label: "Seller", party: record.seller },
];
</script>

<template>
  <UiPanel label="Legal details of the parties" data-testid="party-details">
    <template #actions>
      <AppButton kind="text" :to="{ name: 'agreement-record', params: { id: orderId } }"
        >agreement record</AppButton
      >
    </template>
    <NoticeBox v-if="record === null" tone="warn" title="Not available">
      <p>{{ unavailable || "The agreement record could not be read." }}</p>
    </NoticeBox>
    <template v-else>
      <p v-if="record.detailsReleased" class="muted intro" data-testid="details-released">
        Self-declared and unverified. Released to both parties because a dispute was opened; the
        arbitrator does not see them.
      </p>
      <p v-else class="muted intro">
        The other party's details stay sealed until the dispute is opened on-chain. The arbitrator
        never sees them.
      </p>
      <div class="parties">
        <section
          v-for="entry in parties(record)"
          :key="entry.label"
          class="party"
          :data-testid="`party-details-${entry.label.toLowerCase()}`"
        >
          <h3 class="sub">{{ entry.label }}</h3>
          <KeyValueList>
            <dt>Wallet</dt>
            <dd><HashValue :value="entry.party.wallet" /></dd>
            <template v-if="entry.party.details">
              <dt>Legal name</dt>
              <dd class="strong">{{ entry.party.details.legalName }}</dd>
              <dt>Country</dt>
              <dd>{{ entry.party.details.country }}</dd>
              <dt>Contact email</dt>
              <dd>{{ entry.party.details.contactEmail }}</dd>
            </template>
            <template v-else>
              <dt>Details</dt>
              <dd>Sealed. Not released yet.</dd>
            </template>
            <dt>Details hash</dt>
            <dd><HashValue :value="entry.party.detailsHash" /></dd>
          </KeyValueList>
        </section>
      </div>
    </template>
  </UiPanel>
</template>

<style scoped>
.intro {
  margin: 0 0 var(--space-4);
  max-width: var(--measure);
}

.parties {
  display: grid;
  gap: var(--space-6);
}

.sub {
  margin: 0 0 var(--space-2);
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
  color: var(--color-text-muted);
}
</style>
