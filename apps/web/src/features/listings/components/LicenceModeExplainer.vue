<script setup lang="ts">
import { computed } from "vue";
import { LICENCE_MODE_LABELS } from "@group4/shared";
import type { LicenceMode } from "@group4/shared";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { InfoTip } from "@/shared/ui";
import { LICENCE_EXPLANATIONS } from "../model/listing-modes";

const props = withDefaults(defineProps<{ mode: LicenceMode; showTemplate?: boolean }>(), {
  showTemplate: true,
});

const explanation = computed(() => LICENCE_EXPLANATIONS[props.mode]);
const template = computed(() => {
  const templates = runtimeConfig.value?.licenceTemplates;
  if (templates === undefined) return null;
  return props.mode === "EXCLUSIVE" ? templates.exclusive : templates.nonExclusive;
});
</script>

<template>
  <div class="mode">
    <h3 class="mode__title">
      {{ LICENCE_MODE_LABELS[mode] }}
      <InfoTip :label="`What ${LICENCE_MODE_LABELS[mode]} means`">
        <ul>
          <li>{{ explanation.buyer }}</li>
          <li>{{ explanation.creator }}</li>
        </ul>
      </InfoTip>
    </h3>
    <details v-if="showTemplate && template" class="mode__template">
      <summary>Licence text, version {{ template.version }}</summary>
      <pre class="mode__text">{{ template.text }}</pre>
    </details>
  </div>
</template>

<style scoped>
.mode__title {
  font-size: var(--text-heading);
  font-weight: var(--weight-medium);
  color: var(--color-text-strong);
  margin: 0 0 var(--space-2);
}

.mode__template {
  margin-top: var(--space-3);
}

.mode__template summary {
  cursor: pointer;
  color: var(--color-text-muted);
  font-size: var(--text-small);
}

.mode__text {
  margin: var(--space-3) 0 0;
  max-width: var(--measure);
  white-space: pre-wrap;
  font-size: var(--text-small);
  line-height: var(--leading-text);
}
</style>
