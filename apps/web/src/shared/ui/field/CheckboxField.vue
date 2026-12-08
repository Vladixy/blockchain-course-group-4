<script setup lang="ts">
import { useId } from "vue";
import InfoTip from "../tip/InfoTip.vue";

defineProps<{ label: string; help?: string; disabled?: boolean }>();
const model = defineModel<boolean>({ required: true });
const id = useId();
</script>

<template>
  <div class="check" :class="{ 'check--disabled': disabled }">
    <input :id="id" v-model="model" class="check__box" type="checkbox" :disabled="disabled" />
    <label class="check__label" :for="id">{{ label }}</label>
    <InfoTip v-if="help" :text="help" :label="`About ${label}`" />
  </div>
</template>

<style scoped>
.check {
  --line: var(--control-line-filled);
  --fill: var(--control-fill);

  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
}

.check__box {
  appearance: none;
  position: relative;
  flex: none;
  width: var(--control-check);
  height: var(--control-check);
  /* centres on the label's first line */
  margin: calc((1em * var(--leading-text) - var(--control-check)) / 2) 0 0;
  background: var(--fill);
  border: var(--border-width) solid var(--line);
  border-radius: var(--control-radius-small);
  outline: var(--focus-width) solid transparent;
  outline-offset: 0;
  cursor: pointer;
  transition:
    border-color var(--duration-control) var(--ease-control),
    background-color var(--duration-control) var(--ease-control),
    box-shadow var(--duration-control) var(--ease-control);
}

/* tick: two hairlines growing in */
.check__box::after {
  content: "";
  position: absolute;
  left: 32%;
  top: 10%;
  width: 30%;
  height: 58%;
  border: solid var(--color-text-strong);
  border-width: 0 calc(var(--border-width) * 1.5) calc(var(--border-width) * 1.5) 0;
  opacity: 0;
  transform: rotate(45deg) scale(0.4);
  transition:
    opacity var(--duration-control) var(--ease-control),
    transform var(--duration-control) var(--ease-settle);
}

.check__box:checked {
  --line: var(--control-line-focus);
  --fill: var(--control-fill-checked);
}

.check__box:checked::after {
  opacity: 1;
  transform: rotate(45deg) scale(1);
}

@media (hover: hover) {
  .check:hover:not(.check--disabled) .check__box {
    --line: var(--control-line-hover);
    --fill: var(--control-fill-hover);
  }

  .check:hover:not(.check--disabled) .check__box:checked {
    --line: var(--control-line-focus);
    --fill: var(--control-fill-checked);
  }
}

.check__box:focus-visible {
  --line: var(--control-line-focus);

  outline-color: transparent;
  box-shadow: var(--control-glow);
}

.check__label {
  color: var(--color-text);
  cursor: pointer;
  transition: color var(--duration-control) var(--ease-control);
}

.check__box:checked + .check__label {
  color: var(--color-text-strong);
}

.check--disabled .check__box,
.check--disabled .check__label {
  cursor: not-allowed;
  opacity: var(--control-disabled-opacity);
}
</style>
