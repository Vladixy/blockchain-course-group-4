<script setup lang="ts">
import { EXCLUSIVE_TEMPLATE, NON_EXCLUSIVE_TEMPLATE } from "@group4/shared";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { AppButton, HashValue, KeyValueList, PageLayout, UiPanel } from "@/shared/ui";

const config = runtimeConfig;
</script>

<template>
  <PageLayout title="About and credits">
    <UiPanel label="The project">
      <p>
        A freelance marketplace prototype with on-chain escrow, deadlines, arbitration, and recorded
        licences. It runs on a local Hardhat test chain; nothing here has monetary value.
      </p>
      <p>
        Contact: <span class="strong">{{ config?.contactEmail }}</span>
      </p>
    </UiPanel>

    <UiPanel label="Release of a party's details on request">
      <p>
        The other party sees your legal name, country, and contact email only if a dispute is
        opened. For an order settled without a dispute, write to the contact address with the order
        key and the reason. The admin answers by email; the answer can be checked against the
        details hash in the agreement record.
      </p>
    </UiPanel>

    <UiPanel v-if="config" label="This deployment">
      <KeyValueList>
        <dt>Mode</dt>
        <dd>{{ config.mode }}</dd>
        <dt>Chain ID</dt>
        <dd>{{ config.chainId }}</dd>
        <dt>Contract</dt>
        <dd><HashValue :value="config.contractAddress" full /></dd>
        <dt>Deployment ID</dt>
        <dd><HashValue :value="config.deploymentId" full /></dd>
        <dt>Treasury</dt>
        <dd><HashValue :value="config.treasury" full /></dd>
        <dt>Approved arbitrators</dt>
        <dd>
          <div v-for="arbitrator in config.arbitrators" :key="arbitrator.address">
            {{ arbitrator.displayName }} <HashValue :value="arbitrator.address" />
            <span v-if="arbitrator.isTreasury" class="muted"> (also the platform treasury)</span>
          </div>
        </dd>
        <dt>Malware scanner</dt>
        <dd>{{ config.malwareScanner }}</dd>
      </KeyValueList>
    </UiPanel>

    <UiPanel
      label="Licence templates"
      hint="Every agreement binds the hash of one of these two texts. They cannot change within a deployment."
    >
      <h3 class="template__title">Exclusive, version {{ EXCLUSIVE_TEMPLATE.version }}</h3>
      <p><HashValue :value="EXCLUSIVE_TEMPLATE.hash" full /></p>
      <pre class="template">{{ EXCLUSIVE_TEMPLATE.text }}</pre>
      <h3 class="template__title">
        Resale permitted (non-exclusive), version {{ NON_EXCLUSIVE_TEMPLATE.version }}
      </h3>
      <p><HashValue :value="NON_EXCLUSIVE_TEMPLATE.hash" full /></p>
      <pre class="template">{{ NON_EXCLUSIVE_TEMPLATE.text }}</pre>
    </UiPanel>

    <UiPanel label="Credits">
      <ul class="credits">
        <li>
          Backdrop figure: “Ethereum 3D logo” by Akimovcg, from Sketchfab, licensed under
          <AppButton kind="text" href="https://creativecommons.org/licenses/by/4.0/" external
            >CC BY 4.0</AppButton
          >. The model was modified: its material and texture were removed and replaced.
          <AppButton
            kind="text"
            href="https://sketchfab.com/3d-models/ethereum-3d-logo-de0c154b6f1c46639864a01360dd6aa0"
            external
            >source</AppButton
          >
        </li>
        <li>Stone surface: “Rock051” surface maps from ambientCG, CC0 1.0.</li>
        <li>Font: Montserrat, under the SIL Open Font License 1.1, served from this site.</li>
      </ul>
    </UiPanel>
  </PageLayout>
</template>

<style scoped>
.template {
  margin: 0 0 var(--space-6);
  padding: var(--space-4);
  background: var(--surface-inset);
  border: var(--border-width) solid var(--color-line);
  border-radius: var(--radius-panel);
  white-space: pre-wrap;
  max-width: var(--measure);
}

.template__title {
  margin: var(--space-4) 0 var(--space-2);
}

.credits {
  margin: 0;
  padding-left: var(--space-6);
  max-width: var(--measure);
}

.credits li + li {
  margin-top: var(--space-2);
}
</style>
