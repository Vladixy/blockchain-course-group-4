<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import type { RouteLocationRaw } from "vue-router";
import CornerFrame from "./CornerFrame.vue";

const props = withDefaults(
  defineProps<{
    kind?: "primary" | "secondary" | "text" | "danger";
    size?: "default" | "table";
    type?: "button" | "submit";
    disabled?: boolean;
    // why disabled, shown beside it
    reason?: string;
    // not pressable while running
    busy?: boolean;
    // router link
    to?: RouteLocationRaw;
    // plain link
    href?: string;
    // new tab, shows an arrow
    external?: boolean;
    download?: string;
  }>(),
  {
    kind: "secondary",
    size: "default",
    type: "button",
    disabled: false,
    reason: "",
    busy: false,
    external: false,
  },
);

defineEmits<{ click: [event: MouseEvent] }>();

const blocked = computed(() => props.disabled || props.busy);

const tag = computed(() => {
  if (blocked.value) return "button";
  if (props.to !== undefined) return RouterLink;
  if (props.href !== undefined) return "a";
  return "button";
});

const attributes = computed(() => {
  if (tag.value === "button") return { type: props.type, disabled: blocked.value };
  if (tag.value === "a") {
    return {
      href: props.href,
      download: props.download,
      ...(props.external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
    };
  }
  return { to: props.to };
});
</script>

<template>
  <span class="wrap">
    <component
      :is="tag"
      v-bind="attributes"
      class="button"
      :class="[
        `button--${kind}`,
        `button--${size}`,
        { 'button--disabled': blocked, 'button--busy': busy },
      ]"
      :aria-busy="busy || undefined"
      @click="$emit('click', $event)"
    >
      <template v-if="kind === 'text'">
        <span class="bracket" aria-hidden="true">[</span><span class="label"><slot /></span
        ><span class="bracket" aria-hidden="true">]</span>
        <span v-if="external" class="arrow" aria-hidden="true">↗</span>
      </template>
      <CornerFrame
        v-else
        :marks="kind === 'primary' ? 'four' : 'two'"
        :tone="kind === 'primary' ? 'strong' : kind === 'danger' ? 'danger' : 'line'"
      >
        <span class="label label--framed"><slot /></span>
      </CornerFrame>
      <span v-if="busy" class="busy" aria-hidden="true"></span>
    </component>
    <span v-if="blocked && reason" class="reason">{{ reason }}</span>
  </span>
</template>

<style scoped>
.wrap {
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

/* states go to CornerFrame as custom properties, size never changes */
.button {
  --frame-shift: 0px;
  --frame-fill: transparent;
  --frame-grow: 1;

  position: relative;
  display: inline-flex;
  align-items: center;
  height: var(--control-height);
  padding: 0;
  border: 0;
  border-radius: var(--control-radius-small);
  background: none;
  /* transparent at rest so focus ring eases in */
  outline: var(--focus-width) solid transparent;
  outline-offset: 0;
  color: var(--color-text);
  font-weight: var(--weight-medium);
  cursor: pointer;
  white-space: nowrap;
  -webkit-tap-highlight-color: transparent;
  transition:
    color var(--duration-control) var(--ease-control),
    outline-color var(--duration-control) var(--ease-control),
    outline-offset var(--duration-control) var(--ease-control),
    transform var(--duration-control) var(--ease-settle);
}

.button:focus-visible {
  outline-color: var(--color-text-strong);
  outline-offset: calc(var(--focus-offset) + var(--corner-shift));
}

.button--table {
  height: var(--control-height-table);
  font-size: var(--text-small);
}

.label {
  transition: color var(--duration-control) var(--ease-control);
}

.label--framed {
  padding: 0 var(--space-4);
}

.button--primary {
  color: var(--color-text-strong);
}

.button--danger {
  color: var(--color-danger);
}

@media (hover: hover) {
  .button--primary:hover {
    --frame-shift: var(--corner-shift);
    --frame-fill: var(--button-fill);
  }

  .button--secondary:hover {
    --frame-mark: var(--color-text);
    --frame-fill: var(--control-fill-hover);
    --frame-grow: 1.5;

    color: var(--color-text-strong);
  }

  .button--danger:hover {
    --frame-fill: var(--button-fill-danger);
    --frame-grow: 1.5;
  }
}

/* pressed: marks close in, button gives */
.button:not(.button--text):active {
  --frame-shift: calc(var(--corner-shift) * -0.5);
  --frame-grow: 1;

  transform: scale(var(--button-press-scale));
  transition-duration:
    var(--duration-control), var(--duration-control), var(--duration-control), var(--duration-press);
}

.button--primary:active {
  --frame-fill: var(--button-fill);
}

.button--text {
  height: auto;
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
}

.button--text:focus-visible {
  outline-offset: var(--focus-offset);
}

.bracket,
.arrow {
  display: inline-block;
  transition:
    transform var(--duration-control) var(--ease-settle),
    color var(--duration-control) var(--ease-control);
}

.bracket {
  color: var(--color-text-muted);
}

.arrow {
  margin-left: var(--space-1);
}

@media (hover: hover) {
  .button--text:not(.button--disabled):hover {
    color: var(--color-text-strong);
  }

  .button--text:not(.button--disabled):hover .bracket {
    color: var(--color-text);
  }

  .button--text:not(.button--disabled):hover .bracket:first-child {
    transform: translateX(calc(var(--bracket-shift) * -1));
  }

  .button--text:not(.button--disabled):hover .label + .bracket {
    transform: translateX(var(--bracket-shift));
  }

  .button--text:not(.button--disabled):hover .arrow {
    transform: translate(calc(var(--bracket-shift) * 0.67), calc(var(--bracket-shift) * -0.67));
  }
}

.button--text:not(.button--disabled):active {
  color: var(--color-text-strong);
}

.button--text:not(.button--disabled):active .bracket:first-child {
  transform: translateX(calc(var(--bracket-shift) * 0.34));
  transition-duration: var(--duration-press);
}

.button--text:not(.button--disabled):active .label + .bracket {
  transform: translateX(calc(var(--bracket-shift) * -0.34));
  transition-duration: var(--duration-press);
}

/* must follow the states above to override them */
.button.button--disabled {
  --frame-shift: 0px;
  --frame-fill: transparent;
  --frame-grow: 1;
  --frame-mark: var(--control-line-filled);

  cursor: not-allowed;
  color: var(--color-text-muted);
  transform: none;
}

.button--disabled .bracket,
.button--disabled .arrow {
  color: var(--control-line-filled);
  transform: none;
}

.button.button--busy {
  cursor: progress;
}

/* hairline runs along the foot */
.busy {
  position: absolute;
  inset: auto 0 0;
  height: var(--border-width);
  overflow: hidden;
  pointer-events: none;
}

.busy::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(to right, transparent, var(--color-text), transparent);
  transform: translateX(-100%);
  animation: busy-run var(--duration-busy) var(--ease-control) infinite;
}

@keyframes busy-run {
  to {
    transform: translateX(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  /* steady mark instead */
  .busy::after {
    transform: none;
    animation: none;
  }
}

.reason {
  color: var(--color-text-muted);
  font-size: var(--text-small);
}
</style>
