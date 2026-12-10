<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { RouterLink } from "vue-router";
import type { RouteLocationRaw } from "vue-router";
import { TipBody, useTip } from "../tip";
import CornerFrame from "./CornerFrame.vue";

const props = withDefaults(
  defineProps<{
    kind?: "primary" | "secondary" | "text" | "danger";
    size?: "default" | "table";
    type?: "button" | "submit";
    disabled?: boolean;
    // why disabled, shown as a tip on hover, focus or press; never while busy
    reason?: string;
    // running: animates, not pressable, overrides disabled; outcome is shown by the caller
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
  }
);

const emit = defineEmits<{ click: [event: MouseEvent] }>();

const blocked = computed(() => props.disabled || props.busy);
// busy looks working, not disabled
const dimmed = computed(() => props.disabled && !props.busy);
// stays focusable so the reason can be reached without a pointer
const explained = computed(() => dimmed.value && props.reason !== "");
const tipId = useId();
const wrap = ref<HTMLElement | null>(null);
const tipPart = ref<InstanceType<typeof TipBody> | null>(null);
const tipBody = computed<HTMLElement | null>(() => (tipPart.value?.$el as HTMLElement | undefined) ?? null);
const tip = useTip(wrap, tipBody);
watch(explained, (now) => {
  if (!now) tip.hide();
});

const tag = computed(() => {
  if (blocked.value) return "button";
  if (props.to !== undefined) return RouterLink;
  if (props.href !== undefined) return "a";
  return "button";
});

// busy keeps focus: aria-disabled, not the attribute, and clicks swallowed here
const attributes = computed(() => {
  if (tag.value === "button")
    return {
      type: props.type,
      disabled: dimmed.value && !explained.value,
      "aria-disabled": props.busy || explained.value || undefined,
      "aria-describedby": explained.value ? tipId : undefined,
    };
  if (tag.value === "a") {
    return {
      href: props.href,
      download: props.download,
      ...(props.external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
    };
  }
  return { to: props.to };
});

function onClick(event: MouseEvent): void {
  // also stops implicit form submit
  if (props.busy) {
    event.preventDefault();
    return;
  }
  if (explained.value) {
    event.preventDefault();
    tip.press();
    return;
  }
  emit("click", event);
}
</script>

<template>
  <span
    ref="wrap"
    class="wrap"
    :class="{ 'wrap--busy': busy }"
    @pointerenter="explained && tip.enter($event)"
    @pointerleave="explained && tip.leave()"
    @focusin="explained && tip.focus(($event.target as Element).matches(':focus-visible'))"
    @focusout="explained && tip.blur()"
  >
    <component
      :is="tag"
      v-bind="attributes"
      class="button"
      :class="[`button--${kind}`, `button--${size}`, { 'button--disabled': dimmed, 'button--busy': busy }]"
      :aria-busy="busy || undefined"
      @click="onClick"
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
    </component>
    <TipBody v-if="explained" :id="tipId" ref="tipPart" :open="tip.open.value" :above="tip.above.value">{{
      reason
    }}</TipBody>
  </span>
</template>

<style scoped>
.wrap {
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  /* --busy eases in and back; paused wave holds its phase, so stopping never snaps */
  transition: --busy var(--duration-busy-ease) var(--ease-busy);
  animation: busy-wave var(--duration-busy) ease-in-out infinite paused;
}

.wrap--busy {
  --busy: 1;

  animation-play-state: running;
}

@keyframes busy-wave {
  0%,
  100% {
    --busy-wave: 0;
  }

  50% {
    --busy-wave: 1;
  }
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

/* busy, text kind: brackets breathe apart; framed kinds move their marks in CornerFrame */
.button--text .bracket:first-child {
  translate: calc(var(--bracket-shift) * -1.5 * var(--busy) * (0.5 + 0.5 * var(--busy-wave))) 0;
}

.button--text .label + .bracket {
  translate: calc(var(--bracket-shift) * 1.5 * var(--busy) * (0.5 + 0.5 * var(--busy-wave))) 0;
}

@media (prefers-reduced-motion: reduce) {
  /* no motion: busy shows as the pressed fill */
  .button--busy {
    --frame-fill: var(--button-fill);
  }

  .button--danger.button--busy {
    --frame-fill: var(--button-fill-danger);
  }
}
</style>
