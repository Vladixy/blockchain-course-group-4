<script setup lang="ts">
import type { ArbitratorDto } from "@group4/shared";
import { formatPercentBps, shortHash } from "@/shared/format";
import { CheckboxField, InfoTip } from "@/shared/ui";

const props = defineProps<{
  arbitrators: ArbitratorDto[];
  feeBps: number;
  error?: string;
  disabled?: boolean;
}>();
const model = defineModel<string[]>({ required: true });

function isTicked(address: string): boolean {
  return model.value.includes(address);
}

function toggle(address: string, ticked: boolean): void {
  const rest = model.value.filter((entry) => entry !== address);
  // keep configured order, stable output
  model.value = ticked
    ? props.arbitrators
        .map((entry) => entry.address)
        .filter((entry) => entry === address || rest.includes(entry))
    : rest;
}

function helpFor(arbitrator: ArbitratorDto): string {
  const wallet = shortHash(arbitrator.address);
  if (!arbitrator.isTreasury) return `Wallet ${wallet}.`;
  return `Wallet ${wallet}. Also the platform treasury, which receives the ${formatPercentBps(props.feeBps)} platform fee on every settled order.`;
}
</script>

<template>
  <fieldset class="shortlist" :disabled="disabled">
    <legend class="shortlist__legend">
      Arbitrators you accept (at least one)
      <InfoTip
        label="About arbitrators"
        text="If you dispute the delivery, one arbitrator decides how the escrow is split. The creator picks one of your ticks for the offer. The list is fixed once the request is sent."
      />
    </legend>
    <CheckboxField
      v-for="arbitrator in arbitrators"
      :key="arbitrator.address"
      :model-value="isTicked(arbitrator.address)"
      :label="arbitrator.displayName"
      :help="helpFor(arbitrator)"
      :disabled="disabled"
      :data-testid="`request-arbitrator-${arbitrator.address}`"
      @update:model-value="toggle(arbitrator.address, $event)"
    />
    <p v-if="error" class="shortlist__error" role="alert">{{ error }}</p>
  </fieldset>
</template>

<style scoped>
.shortlist {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.shortlist__legend {
  padding: 0;
  margin-bottom: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-small);
}

.shortlist__error {
  margin: 0;
  color: var(--color-danger);
  font-size: var(--text-small);
}
</style>
