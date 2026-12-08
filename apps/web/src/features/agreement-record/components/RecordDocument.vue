<script setup lang="ts">
import { computed } from "vue";
import { APP_NAME, LICENCE_MODE_LABELS, OUTCOME_LABELS } from "@group4/shared";
import type { AgreementRecordDto, PartyRecordDto } from "@group4/shared";
import { formatDuration, formatEth, formatPercentBps } from "@/shared/format";

const props = defineProps<{ record: AgreementRecordDto }>();

const utc = (seconds: number | null) =>
  seconds === null || seconds === 0
    ? "-"
    : `${new Date(seconds * 1000).toISOString().replace(".000Z", "Z")} (UTC)`;
const ownRole = computed(() => props.record.reader);
const termRows = computed(() =>
  Object.entries(props.record.typedData.message).map(([name, value]) => ({
    name,
    value: String(value),
  })),
);

function detailsOf(party: PartyRecordDto): { label: string; value: string }[] {
  if (party.details === null) return [];
  return [
    { label: "Legal name", value: party.details.legalName },
    { label: "Country", value: party.details.country },
    { label: "Contact email", value: party.details.contactEmail },
  ];
}

const parties = computed(() => [
  { role: "Buyer", key: "BUYER", party: props.record.buyer },
  { role: "Seller", key: "SELLER", party: props.record.seller },
]);
</script>

<template>
  <article class="record" data-testid="record">
    <header class="head">
      <p class="brand">{{ APP_NAME }} · commission agreement record</p>
      <p class="meta">
        Generated {{ record.generatedAt }} for the {{ ownRole === "BUYER" ? "buyer" : "seller" }}.
        Reflects block {{ record.reflectsBlock.number }} ({{
          utc(record.reflectsBlock.timestamp)
        }}), block hash <code>{{ record.reflectsBlock.hash }}</code>.
      </p>
    </header>

    <section>
      <h2>1. Deployment and order</h2>
      <dl>
        <dt>Deployment ID</dt>
        <dd>
          <code>{{ record.deployment.deploymentId }}</code>
        </dd>
        <dt>Chain ID</dt>
        <dd>
          <code>{{ record.deployment.chainId }}</code>
        </dd>
        <dt>Contract address</dt>
        <dd>
          <code>{{ record.deployment.contractAddress }}</code>
        </dd>
        <dt>Order key</dt>
        <dd>
          <code>{{ record.orderKey }}</code>
        </dd>
        <dt>Request ID</dt>
        <dd>
          <code>{{ record.requestId }}</code>
        </dd>
        <dt>Order reference</dt>
        <dd>
          <code>{{ record.orderId }}</code>
        </dd>
      </dl>
    </section>

    <section>
      <h2>2. Parties</h2>
      <div v-for="entry in parties" :key="entry.key" class="party">
        <h3>{{ entry.role }}<template v-if="entry.key === ownRole"> (you)</template></h3>
        <dl>
          <dt>Wallet</dt>
          <dd>
            <code>{{ entry.party.wallet }}</code>
          </dd>
          <template v-for="line in detailsOf(entry.party)" :key="line.label">
            <dt>{{ line.label }}</dt>
            <dd>{{ line.value }}</dd>
          </template>
          <dt>Details hash</dt>
          <dd>
            <code>{{ entry.party.detailsHash }}</code>
          </dd>
        </dl>
        <p v-if="entry.party.details === null" class="note">
          Sealed. The details are released to the other party only if a dispute is opened on this
          order, or by the platform on a reasoned request to
          {{ record.contactEmail }}. The hash above is what both parties signed.
        </p>
      </div>
      <dl>
        <dt>Party details hash</dt>
        <dd>
          <code>{{ record.partyDetailsHash }}</code>
        </dd>
      </dl>
      <p class="note">Identities are self-declared and were not verified by the platform.</p>
    </section>

    <section>
      <h2>3. Brief</h2>
      <p class="brief">{{ record.brief.text }}</p>
      <dl>
        <dt>Brief hash</dt>
        <dd>
          <code>{{ record.brief.hash }}</code>
        </dd>
        <dt>Canonical brief document</dt>
        <dd>
          <code class="block">{{ record.brief.canonical }}</code>
        </dd>
      </dl>
    </section>

    <section>
      <h2>4. Price, fee, and deposit</h2>
      <dl>
        <dt>Price</dt>
        <dd>
          {{ formatEth(record.price.priceWei) }} (<code>{{ record.price.priceWei }}</code> wei)
        </dd>
        <dt>Platform fee</dt>
        <dd>
          {{ formatPercentBps(record.price.feeBps) }} of the seller's share:
          {{ formatEth(record.price.feeWei) }} on full payment, none on a full refund
        </dd>
        <dt>Dispute deposit</dt>
        <dd>
          {{ formatPercentBps(record.price.disputeDepositBps) }} of the price:
          {{ formatEth(record.price.disputeDepositWei) }}, paid by the buyer only to open a dispute
        </dd>
        <dt>Arbitration timeout</dt>
        <dd>{{ record.timeoutFallback }}</dd>
      </dl>
    </section>

    <section>
      <h2>5. Licence</h2>
      <dl>
        <dt>Mode</dt>
        <dd>{{ LICENCE_MODE_LABELS[record.licence.mode] }}</dd>
        <dt>Template version</dt>
        <dd>{{ record.licence.templateVersion }}</dd>
        <dt>Template hash</dt>
        <dd>
          <code>{{ record.licence.templateHash }}</code>
        </dd>
      </dl>
      <pre class="licence">{{ record.licence.templateText }}</pre>
    </section>

    <section>
      <h2>6. Durations and deadlines</h2>
      <dl>
        <dt>Offer made</dt>
        <dd>{{ utc(record.offer.createdAt) }}</dd>
        <dt>Funding expiry</dt>
        <dd>{{ utc(record.offer.fundingExpiry) }}</dd>
        <dt>Delivery time</dt>
        <dd>
          {{ formatDuration(record.durations.deliverySeconds) }} ({{
            record.durations.deliverySeconds
          }}
          s) from funding
        </dd>
        <dt>Review window</dt>
        <dd>
          {{ formatDuration(record.durations.reviewSeconds) }} ({{ record.durations.reviewSeconds }}
          s) from delivery
        </dd>
        <dt>Arbitration window</dt>
        <dd>
          {{ formatDuration(record.durations.arbitrationSeconds) }} ({{
            record.durations.arbitrationSeconds
          }}
          s) from a dispute
        </dd>
        <dt>Funded</dt>
        <dd>{{ utc(record.chain.fundedAt) }}</dd>
        <dt>Delivery deadline</dt>
        <dd>{{ utc(record.chain.deliveryDeadline) }}</dd>
        <dt>Review deadline</dt>
        <dd>{{ utc(record.chain.reviewDeadline) }}</dd>
        <dt>Arbitration deadline</dt>
        <dd>{{ utc(record.chain.arbitrationDeadline) }}</dd>
      </dl>
    </section>

    <section>
      <h2>7. Arbitrator</h2>
      <dl>
        <dt>Name</dt>
        <dd>{{ record.arbitrator.displayName }}</dd>
        <dt>Wallet</dt>
        <dd>
          <code>{{ record.arbitrator.wallet }}</code>
        </dd>
      </dl>
    </section>

    <section>
      <h2>8. Signed terms and signatures</h2>
      <dl>
        <dt>Domain</dt>
        <dd>
          {{ record.typedData.domain.name }} version {{ record.typedData.domain.version }}, chain
          {{ record.typedData.domain.chainId }}, contract
          <code>{{ record.typedData.domain.verifyingContract }}</code>
        </dd>
        <template v-for="term in termRows" :key="term.name">
          <dt>
            <code>{{ term.name }}</code>
          </dt>
          <dd>
            <code>{{ term.value }}</code>
          </dd>
        </template>
        <dt>EIP-712 digest</dt>
        <dd>
          <code>{{ record.typedData.digest }}</code>
        </dd>
        <dt>Buyer signature</dt>
        <dd>
          <code>{{ record.signatures.buyer }}</code>
        </dd>
        <dt>Seller signature</dt>
        <dd>
          <code>{{ record.signatures.seller }}</code>
        </dd>
      </dl>
      <p class="note">
        Each wallet signature is the party's simple electronic signature on these terms.
      </p>
    </section>

    <section>
      <h2>9. On-chain record</h2>
      <dl>
        <dt>State</dt>
        <dd>{{ record.chain.state }}</dd>
        <dt>Delivered content hash</dt>
        <dd>
          <code>{{ record.chain.contentHash ?? "-" }}</code>
        </dd>
        <dt>Delivered manifest hash</dt>
        <dd>
          <code>{{ record.chain.manifestHash ?? "-" }}</code>
        </dd>
        <dt>Dispute reason hash</dt>
        <dd>
          <code>{{ record.chain.reasonHash ?? "-" }}</code>
        </dd>
        <dt>Resolution hash</dt>
        <dd>
          <code>{{ record.chain.resolutionHash ?? "-" }}</code>
        </dd>
        <dt>Outcome</dt>
        <dd>
          {{ record.chain.outcome === null ? "Not settled" : OUTCOME_LABELS[record.chain.outcome] }}
        </dd>
        <dt>Buyer refund</dt>
        <dd>
          {{
            record.chain.buyerRefundWei === null
              ? "-"
              : `${formatEth(record.chain.buyerRefundWei)} (${record.chain.buyerRefundWei} wei)`
          }}
        </dd>
        <dt>Licence granted</dt>
        <dd>{{ record.chain.licenceGranted ? "Yes" : "No" }}</dd>
      </dl>
      <table v-if="record.transactions.length > 0" class="txs">
        <caption>
          Transactions
        </caption>
        <thead>
          <tr>
            <th scope="col">Event</th>
            <th scope="col">Block</th>
            <th scope="col">Block time</th>
            <th scope="col">Transaction hash</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="tx in record.transactions" :key="`${tx.txHash}:${tx.event}`">
            <td>{{ tx.event }}</td>
            <td>{{ tx.blockNumber }}</td>
            <td>{{ utc(tx.blockTime) }}</td>
            <td>
              <code>{{ tx.txHash }}</code>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="note">No transaction for this order has been mined yet.</p>
    </section>

    <section>
      <h2>10. How to check this record</h2>
      <ol class="steps">
        <li v-for="step in record.verification" :key="step">{{ step }}</li>
      </ol>
      <p class="note">
        Limits: identities are self-declared and unverified; a wallet signature is a simple
        electronic signature; the prototype uses test ETH and the licence wording is a course draft
        that needs a lawyer's review before real use. Contact: {{ record.contactEmail }}.
      </p>
    </section>
  </article>
</template>

<style scoped>
.record {
  max-width: 100%;
  line-height: var(--leading-text);
}

.head {
  margin-bottom: var(--space-6);
}

.brand {
  color: var(--color-text-strong);
  font-weight: var(--weight-medium);
  font-size: var(--text-body);
}

.meta,
.note {
  color: var(--color-text-muted);
  font-size: var(--text-small);
}

section {
  margin-bottom: var(--space-8);
}

h2 {
  font-size: var(--text-heading);
  margin-bottom: var(--space-3);
}

h3 {
  font-size: var(--text-body);
  margin: var(--space-4) 0 var(--space-2);
}

dl {
  display: grid;
  grid-template-columns: minmax(8rem, 14rem) minmax(0, 1fr);
  gap: var(--space-1) var(--space-4);
  margin: 0 0 var(--space-3);
}

dt {
  color: var(--color-text-muted);
}

dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

code {
  font-size: var(--text-small);
  overflow-wrap: anywhere;
}

.block {
  display: block;
  white-space: pre-wrap;
}

.brief,
.licence {
  max-width: var(--measure);
  white-space: pre-wrap;
  font-size: var(--text-body);
}

.txs {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-small);
}

.txs caption {
  text-align: left;
  color: var(--color-text-muted);
  padding-bottom: var(--space-2);
}

.txs th,
.txs td {
  text-align: left;
  padding: var(--space-1) var(--space-2);
  border-bottom: var(--border-width) solid var(--color-line);
  vertical-align: top;
}

.steps {
  max-width: var(--measure);
  padding-left: var(--space-6);
}

@media (max-width: 720px) {
  dl {
    grid-template-columns: 1fr;
  }

  dd {
    margin-bottom: var(--space-2);
  }
}

@media print {
  .record,
  .record * {
    color: var(--color-print-text);
    background: none;
  }

  .txs th,
  .txs td {
    border-bottom-color: var(--color-print-text);
  }

  h2,
  h3 {
    break-after: avoid;
  }
}
</style>
