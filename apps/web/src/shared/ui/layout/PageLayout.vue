<script setup lang="ts">
import { InfoTip } from "../tip";

// with `columns`, a `span-all` block keeps the whole row
defineProps<{ title: string; hint?: string; columns?: boolean }>();
</script>

<template>
  <main class="page">
    <header class="page__head">
      <div class="page__intro">
        <div class="page__heading">
          <h1 class="page__title">{{ title }}</h1>
          <InfoTip v-if="$slots['hint']" :label="`About ${title}`"><slot name="hint" /></InfoTip>
          <InfoTip v-else-if="hint" :text="hint" :label="`About ${title}`" />
        </div>
        <div v-if="$slots['lead']" class="page__lead"><slot name="lead" /></div>
      </div>
      <div v-if="$slots['actions']" class="page__actions"><slot name="actions" /></div>
    </header>
    <div class="page__body" :class="{ 'page__body--split': $slots['side'] }">
      <div class="page__main" :class="{ 'page__main--columns': columns }"><slot /></div>
      <aside v-if="$slots['side']" class="page__side"><slot name="side" /></aside>
    </div>
  </main>
</template>

<style scoped>
.page {
  /* lets it shrink in a flex/grid shell */
  width: 100%;
  min-width: 0;
  padding: var(--space-8) var(--page-gutter) 0;
}

.page__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4) var(--space-6);
  flex-wrap: wrap;
  margin-bottom: var(--space-6);
}

.page__intro {
  min-width: 0;
}

.page__heading {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
}

.page__title {
  min-width: 0;
  overflow-wrap: anywhere;
}

.page__lead {
  margin-top: var(--space-2);
  max-width: var(--measure);
}

.page__actions {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  flex-wrap: wrap;
}

.page__body--split {
  display: grid;
  /* main column takes the extra width */
  grid-template-columns: minmax(0, 1fr) var(--page-side-width);
  gap: var(--page-column-gap);
  align-items: start;
}

.page__main,
.page__side {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  min-width: 0;
}

.page__main--columns {
  display: grid;
  /* auto-fill: a lone panel does not stretch */
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--page-block-min-width)), 1fr));
}

/* long values shrink, not widen the page */
.page__main--columns > :deep(*) {
  min-width: 0;
}

@media (max-width: 960px) {
  .page__body--split {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media print {
  .page {
    padding: 0;
  }
}
</style>
