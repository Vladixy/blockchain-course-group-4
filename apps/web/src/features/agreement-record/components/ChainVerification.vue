<script setup lang="ts">
import { computed, ref } from "vue";
import type { AgreementRecordDto } from "@group4/shared";
import { errorMessage } from "@/shared/api/client";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { AppButton, DataTable, NoticeBox, UiPanel } from "@/shared/ui";
import type { Column } from "@/shared/ui";
import { readChainRecord } from "../chain/read-chain-record";
import { verifyRecord } from "../model/verify-record";
import type { VerificationRow } from "../model/verify-record";

const props = defineProps<{ record: AgreementRecordDto }>();

const rows = ref<VerificationRow[] | null>(null);
const block = ref<number | null>(null);
const busy = ref(false);
const error = ref("");

const columns: Column[] = [
  { key: "label", label: "Value" },
  { key: "printed", label: "Printed" },
  { key: "found", label: "Found" },
  { key: "status", label: "Result" },
];
const mismatches = computed(
  () => rows.value?.filter((entry) => entry.status === "mismatch").length ?? 0,
);
const WORDS = { match: "MATCH", mismatch: "MISMATCH", absent: "NOT YET" } as const;

async function verify(): Promise<void> {
  busy.value = true;
  error.value = "";
  try {
    const chain = await readChainRecord(
      props.record.orderKey,
      props.record.typedData.message,
      props.record.transactions.map((tx) => tx.txHash),
    );
    block.value = chain.block;
    rows.value = verifyRecord(props.record, chain, runtimeConfig.value);
  } catch (caught) {
    error.value = `The chain could not be read: ${errorMessage(caught)}`;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <UiPanel
    label="Verify against the chain"
    hint="Reads the order straight from the contract through your browser's connection to the node, asks the contract for the digest of the printed terms, recovers both signers, and recomputes the printed hashes here."
    data-testid="verify-chain"
  >
    <AppButton
      kind="secondary"
      :disabled="busy"
      reason="Reading the chain"
      data-testid="verify-chain-run"
      @click="verify"
    >
      {{ rows === null ? "Verify now" : "Verify again" }}
    </AppButton>
    <NoticeBox v-if="error" tone="danger" title="Not verified"
      ><p>{{ error }}</p></NoticeBox
    >

    <template v-if="rows">
      <NoticeBox
        v-if="mismatches === 0"
        tone="ok"
        title="[ MATCH ] Every printed value agrees"
        data-testid="verify-summary"
        data-result="match"
      >
        <p>Checked at block {{ block }}.</p>
      </NoticeBox>
      <NoticeBox
        v-else
        tone="danger"
        :title="`[ MISMATCH ] ${mismatches} printed ${mismatches === 1 ? 'value differs' : 'values differ'}`"
        data-testid="verify-summary"
        data-result="mismatch"
      >
        <p>
          Checked at block {{ block }}; the record reflects block {{ record.reflectsBlock.number }}.
          A later delivery or settlement also shows as a mismatch: reload the record and verify
          again.
        </p>
      </NoticeBox>
      <DataTable
        :columns="columns"
        :rows="rows"
        :row-key="(entry) => `${entry.label}:${entry.printed}`"
        caption="Printed values compared with the chain"
      >
        <template #cell-label="{ row }">
          {{ row.label }}
          <span class="muted">· {{ row.source === "contract" ? "contract" : "recomputed" }}</span>
        </template>
        <template #cell-printed="{ row }"
          ><code class="value">{{ row.printed }}</code></template
        >
        <template #cell-found="{ row }"
          ><code class="value">{{ row.found }}</code></template
        >
        <template #cell-status="{ row }">
          <span
            class="status"
            :class="`status--${row.status}`"
            data-testid="verify-row"
            :data-status="row.status"
            >[ {{ WORDS[row.status] }} ]</span
          >
        </template>
      </DataTable>
    </template>
  </UiPanel>
</template>

<style scoped>
.value {
  font-size: var(--text-small);
  overflow-wrap: anywhere;
}

.status {
  white-space: nowrap;
}

.status--match {
  color: var(--color-ok);
}

.status--mismatch {
  color: var(--color-danger);
}

.status--absent {
  color: var(--color-text-muted);
}
</style>
