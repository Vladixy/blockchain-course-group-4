<script setup lang="ts">
import { computed, inject, onBeforeUnmount, watchEffect } from "vue";
import { RouterLink, useRoute } from "vue-router";
import type { RouteLocationRaw } from "vue-router";
import { AppIcon } from "../icon";
import type { IconName } from "../icon";
import { sideNavGroupKey, sideNavKey } from "./side-nav";

const props = withDefaults(
  defineProps<{
    icon: IconName;
    label: string;
    // link if set, else a button
    to?: RouteLocationRaw;
    // route names, detail pages included
    match?: readonly string[];
    // open things, marked on the icon
    count?: number;
    countLabel?: string;
    // number in a circle, countLabel read out instead
    countBadge?: boolean;
    // group head: chevron and open state
    head?: boolean;
    expanded?: boolean;
    // head only: a child is current
    current?: boolean;
  }>(),
  {
    match: () => [],
    count: 0,
    countLabel: "",
    countBadge: false,
    head: false,
    expanded: false,
    current: false,
  },
);
const emit = defineEmits<{ click: [event: MouseEvent] }>();

const route = useRoute();
const nav = inject(sideNavKey, undefined);
const group = inject(sideNavGroupKey, undefined);
const id = Symbol("side-nav-item");

const nested = computed(() => group !== undefined && !props.head);
const active = computed(() => typeof route.name === "string" && props.match.includes(route.name));
const revealed = computed(() => nav === undefined || nav.open.value || nav.compact.value);

watchEffect(() => {
  if (nested.value) group?.report(id, active.value);
});
onBeforeUnmount(() => {
  if (nested.value) group?.report(id, false);
});
</script>

<template>
  <component
    :is="to === undefined ? 'button' : RouterLink"
    v-bind="to === undefined ? { type: 'button' } : { to }"
    class="item"
    :class="{
      'item--active': active,
      'item--current': current,
      'item--child': nested,
      'item--revealed': revealed,
      'item--expanded': head && expanded,
      'item--badged': countBadge && count > 0 && !head,
    }"
    :aria-current="active ? 'page' : undefined"
    :aria-expanded="head ? expanded : undefined"
    :data-sidenav-row="nested || head ? undefined : ''"
    @click="emit('click', $event)"
  >
    <span class="item__shift">
      <span class="item__arc">
        <span class="item__icon">
          <span class="item__glyph">
            <AppIcon :name="icon" :size="nested ? 'small' : 'default'" />
            <span v-if="count > 0" class="item__mark" aria-hidden="true" />
          </span>
        </span>
        <span class="item__label">{{ label }}</span>
        <template v-if="count > 0 && countBadge && !head">
          <span class="item__tail item__badge" aria-hidden="true">{{
            count > 99 ? "99+" : count
          }}</span>
          <span v-if="countLabel" class="visually-hidden">{{ `, ${countLabel}` }}</span>
        </template>
        <span v-else-if="count > 0 && countLabel" class="item__tail item__tail--count">{{
          countLabel
        }}</span>
        <span v-if="head" class="item__tail item__tail--chevron"
          ><AppIcon name="chevron" size="small"
        /></span>
      </span>
    </span>
  </component>
</template>

<style scoped>
.item {
  position: relative;
  display: block;
  width: 100%;
  height: var(--sidebar-item-height);
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-text-muted);
  font-size: var(--text-small);
  line-height: var(--leading-heading);
  text-align: start;
  cursor: pointer;
  outline-offset: calc(-1 * var(--focus-width));
  transition: color var(--duration-fast);
  -webkit-tap-highlight-color: transparent;
}

.item--child {
  height: var(--sidebar-child-height);
}

/* hover fill */
.item::before {
  content: "";
  position: absolute;
  inset: var(--space-1) var(--space-2);
  border-radius: var(--radius-control);
  background: var(--sidebar-item-fill);
  opacity: 0;
  transition: opacity var(--duration-slow);
}

/* current page mark, visible on the rail */
.item::after {
  content: "";
  position: absolute;
  inset-block: var(--space-2);
  inset-inline-start: 0;
  width: var(--focus-width);
  background: var(--sidebar-item-hover);
  scale: 1 0;
  transition: scale var(--sidebar-group-duration) var(--sidebar-ease-spring);
}

.item--active,
.item--current {
  color: var(--color-text-strong);
}

.item--active::after {
  scale: 1 1;
}

.item--current::after {
  background: var(--color-text);
  scale: 1 0.4;
}

/* only the fixed row takes hover; boxes draw an arc */
.item__shift,
.item__arc {
  display: flex;
  align-items: center;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.item__shift {
  position: relative;
  transition: translate var(--sidebar-hover-duration) var(--sidebar-ease-spring);
}

/* overshoot curve on the way in only */
.item__arc {
  transition: translate var(--sidebar-arc-duration) var(--sidebar-ease);
}

.item--child .item__shift {
  padding-inline-start: var(--sidebar-indent);
}

/* icon counter-moves, same curves, less travel */
.item__icon {
  flex: none;
  width: var(--sidebar-rail-width);
  transition: translate var(--sidebar-hover-duration) var(--sidebar-ease-spring);
}

.item__glyph {
  position: relative;
  display: grid;
  place-items: center;
  transition: translate var(--sidebar-arc-duration) var(--sidebar-ease);
}

.item__mark {
  position: absolute;
  inset-block-start: calc(-1 * var(--space-1));
  inset-inline-end: calc(50% - var(--icon-size) / 2 - var(--space-1));
  width: var(--space-2);
  height: var(--space-2);
  border-radius: 50%;
  background: var(--color-warn);
  transition: opacity var(--duration-slow);
}

/* circle by the label takes over from the dot */
.item--badged.item--revealed .item__mark {
  opacity: 0;
}

/* staggered labels from the icon side */
.item__label,
.item__tail {
  opacity: 0;
  translate: calc(-1 * var(--sidebar-reveal-shift) * var(--side-sign, 1)) 0;
  transition:
    opacity var(--duration-slow),
    translate var(--sidebar-duration) var(--sidebar-ease);
}

.item--revealed .item__label,
.item--revealed .item__tail {
  opacity: 1;
  translate: 0 0;
  transition-delay: calc(var(--i, 0) * var(--sidebar-stagger));
}

.item__label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  /* text stays ltr in a mirrored bar */
  direction: ltr;
  text-align: var(--side-text-align, left);
}

.item__tail {
  flex: none;
  margin-inline: var(--space-2) var(--space-4);
  direction: ltr;
}

.item__tail--count {
  color: var(--color-warn);
}

.item__badge {
  display: inline-grid;
  place-items: center;
  min-width: calc(var(--space-4) + var(--space-1));
  height: calc(var(--space-4) + var(--space-1));
  padding-inline: var(--space-1);
  border-radius: calc(var(--space-4) + var(--space-1));
  background: var(--color-warn);
  color: var(--color-bg);
  font-size: var(--text-small);
  font-weight: var(--weight-medium);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

@media (forced-colors: active) {
  .item__badge {
    border: var(--border-width) solid CanvasText;
  }
}

.item__tail--chevron {
  color: var(--color-text-muted);
}

.item__tail--chevron :deep(svg) {
  rotate: var(--side-chevron, 0deg);
  transition: rotate var(--sidebar-hover-duration) var(--sidebar-ease-spring);
}

.item--expanded .item__tail--chevron :deep(svg) {
  rotate: 90deg;
}

.item:focus-visible {
  color: var(--sidebar-item-hover);
}

.item:focus-visible::before {
  opacity: 1;
}

/* avoids stuck hover after a tap */
@media (hover: hover) {
  .item:hover {
    color: var(--sidebar-item-hover);
  }

  .item:hover::before {
    opacity: 1;
  }

  .item:hover .item__shift {
    translate: calc(var(--sidebar-hover-shift) * var(--side-sign, 1)) 0;
  }

  .item:hover .item__arc {
    translate: 0 calc(-1 * var(--sidebar-hover-lift));
    transition-timing-function: var(--sidebar-ease-arc);
  }

  .item:hover .item__icon {
    translate: calc(
        -1 * (1 - var(--sidebar-icon-motion)) * var(--sidebar-hover-shift) * var(--side-sign, 1)
      )
      0;
  }

  .item:hover .item__glyph {
    translate: 0 calc((1 - var(--sidebar-icon-motion)) * var(--sidebar-hover-lift));
    transition-timing-function: var(--sidebar-ease-arc);
  }
}

@media (prefers-reduced-motion: reduce) {
  .item::after,
  .item__shift,
  .item__arc,
  .item__icon,
  .item__glyph,
  .item__label,
  .item__tail,
  .item__tail--chevron :deep(svg) {
    transition: none;
  }
}
</style>
