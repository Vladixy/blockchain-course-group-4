<script setup lang="ts">
import { computed } from "vue";
import { NON_EXCLUSIVE_TEMPLATE } from "@group4/shared";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { HashValue, InfoTip, KeyValueList, NoticeBox } from "@/shared/ui";
import { sameHash } from "../model/product-view";

const props = defineProps<{ templateHash: string }>();
const template = computed(
  () => runtimeConfig.value?.licenceTemplates.nonExclusive ?? NON_EXCLUSIVE_TEMPLATE,
);
const matches = computed(() => sameHash(props.templateHash, template.value.hash));
</script>

<template>
  <div class="licence" data-testid="product-licence">
    <KeyValueList>
      <dt>Template</dt>
      <dd>
        Non-exclusive licence, version {{ template.version }}
        <InfoTip
          label="What the licence allows"
          text="Personal and commercial use, including display and modification. You may not redistribute or resell the source file. Copyright stays with the creator, who may sell the same work to others."
        />
      </dd>
      <dt>Template hash</dt>
      <dd><HashValue :value="templateHash" /></dd>
    </KeyValueList>
    <NoticeBox v-if="!matches" tone="danger" title="Unknown template">
      <p>
        This product names a licence template that is not this deployment's non-exclusive template.
      </p>
    </NoticeBox>
    <details class="licence__text">
      <summary>Read the full licence</summary>
      <pre>{{ template.text }}</pre>
    </details>
  </div>
</template>

<style scoped>
.licence {
  display: grid;
  gap: var(--space-3);
}

.licence p {
  margin: 0;
  max-width: var(--measure);
}

.licence__text summary {
  cursor: pointer;
  color: var(--color-text-strong);
}

.licence__text pre {
  margin: var(--space-3) 0 0;
  max-width: var(--measure);
  white-space: pre-wrap;
  font-size: var(--text-body);
}
</style>
