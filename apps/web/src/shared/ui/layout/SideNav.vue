<script setup lang="ts">
import { onBeforeUnmount, onMounted, onUpdated, provide, readonly, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import type { RouteLocationRaw } from "vue-router";
import { AppIcon } from "../icon";
import { LogoMark } from "../logo";
import { HashValue } from "../status";
import { sideNavKey, tokenTime, tokenValue } from "./side-nav";
import type { SideNavSide } from "./side-nav";

withDefaults(
  defineProps<{
    // everything mirrors from this
    side?: SideNavSide;
    home: RouteLocationRaw;
    role: string | null;
    address: string | null;
    network: string;
    deploymentId: string;
    // non-empty on wallet/chain mismatch
    warning: string;
    devWallet: boolean;
  }>(),
  { side: "start" },
);

const route = useRoute();
const panel = ref<HTMLElement | null>(null);
const toggle = ref<HTMLButtonElement | null>(null);
const open = ref(false);
const compact = ref(false);
let leaveTimer: number | undefined;
let pointer = "mouse";
let phone: MediaQueryList | undefined;

function expand(): void {
  window.clearTimeout(leaveTimer);
  open.value = true;
}

function collapse(): void {
  window.clearTimeout(leaveTimer);
  open.value = false;
}

provide(sideNavKey, { open: readonly(open), compact: readonly(compact), expand });

function onPointerEnter(event: PointerEvent): void {
  if (!compact.value && event.pointerType === "mouse") expand();
}

function onPointerLeave(event: PointerEvent): void {
  if (compact.value || event.pointerType !== "mouse") return;
  // grace so brushing the edge doesn't close it
  window.clearTimeout(leaveTimer);
  leaveTimer = window.setTimeout(collapse, tokenTime("--sidebar-leave-delay"));
}

function onFocusIn(event: FocusEvent): void {
  // keyboard only, clicks must not pin it open
  if (
    !compact.value &&
    event.target instanceof HTMLElement &&
    event.target.matches(":focus-visible")
  )
    expand();
}

function onFocusOut(event: FocusEvent): void {
  if (compact.value) return;
  const next = event.relatedTarget;
  if (next instanceof Node && panel.value?.contains(next)) return;
  if (panel.value?.matches(":hover")) return;
  collapse();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || !open.value) return;
  const focused = document.activeElement;
  const inside = focused instanceof HTMLElement && panel.value?.contains(focused) === true;
  collapse();
  if (!inside) return;
  if (compact.value) toggle.value?.focus();
  else focused.blur();
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!open.value || (event.pointerType === "mouse" && !compact.value)) return;
  const target = event.target;
  if (target instanceof Node && (panel.value?.contains(target) || toggle.value?.contains(target)))
    return;
  collapse();
}

function onPhoneChange(): void {
  compact.value = phone?.matches ?? false;
  collapse();
}

// row index for staggered labels
function numberRows(): void {
  panel.value?.querySelectorAll<HTMLElement>("[data-sidenav-row]").forEach((row, index) => {
    row.style.setProperty("--i", String(index));
  });
}

// no hover to close it after a choice
watch(
  () => route.fullPath,
  () => {
    if (compact.value || pointer !== "mouse") collapse();
  },
);

onMounted(() => {
  phone = window.matchMedia(`(max-width: ${tokenValue("--stack-breakpoint")})`);
  compact.value = phone.matches;
  phone.addEventListener("change", onPhoneChange);
  document.addEventListener("keydown", onKeydown);
  document.addEventListener("pointerdown", onDocumentPointerDown);
  numberRows();
});
onUpdated(numberRows);
onBeforeUnmount(() => {
  window.clearTimeout(leaveTimer);
  phone?.removeEventListener("change", onPhoneChange);
  document.removeEventListener("keydown", onKeydown);
  document.removeEventListener("pointerdown", onDocumentPointerDown);
});
</script>

<template>
  <div class="frame" :class="[`frame--${side}`, { 'frame--open': open }]">
    <div v-if="$slots['session']" class="session"><slot name="session" /></div>

    <div class="strip">
      <button
        ref="toggle"
        type="button"
        class="strip__toggle"
        aria-controls="side-nav"
        :aria-expanded="open"
        :aria-label="open ? 'Close menu' : 'Open menu'"
        data-testid="nav-toggle"
        @click="open ? collapse() : expand()"
      >
        <AppIcon :name="open ? 'close' : 'menu'" />
      </button>
      <RouterLink class="strip__logo" :to="home" aria-label="Group#4 marketplace home">
        <span class="mark"><LogoMark size="medium" /></span>
      </RouterLink>
    </div>
    <div class="scrim" aria-hidden="true" />

    <aside
      id="side-nav"
      ref="panel"
      class="bar"
      :class="{ 'bar--open': open, 'bar--warning': warning }"
      :inert="compact && !open"
      data-testid="side-nav"
      @pointerenter="onPointerEnter"
      @pointerleave="onPointerLeave"
      @pointerdown.capture="pointer = $event.pointerType"
      @focusin="onFocusIn"
      @focusout="onFocusOut"
    >
      <div class="bar__inner">
        <RouterLink class="bar__home" :to="home" aria-label="Group#4 marketplace home">
          <!-- rail shows only #4, word fades in on open -->
          <span class="mark bar__logo"><LogoMark size="medium" /></span>
        </RouterLink>

        <nav class="bar__nav" aria-label="Main"><slot /></nav>

        <div class="bar__foot">
          <div class="account" :class="{ 'account--in': address, 'account--warning': warning }">
            <div class="account__row">
              <span class="account__icon">
                <AppIcon name="account" />
                <span class="account__dot" aria-hidden="true" />
              </span>
              <span class="account__label">
                <span v-if="role" data-testid="bar-role">{{ role }}</span>
                <span v-else>not logged in</span>
              </span>
            </div>
            <div class="account__more">
              <dl class="account__facts">
                <div v-if="devWallet" class="fact">
                  <dt class="visually-hidden">Wallet type</dt>
                  <dd class="fact__dev">[ DEV WALLET ]</dd>
                </div>
                <div v-if="address" class="fact">
                  <dt>wallet</dt>
                  <dd><HashValue :value="address" /></dd>
                </div>
                <div v-if="network" class="fact">
                  <dt>network</dt>
                  <dd>{{ network }}</dd>
                </div>
                <div v-if="deploymentId" class="fact">
                  <dt>deployment</dt>
                  <dd><HashValue :value="deploymentId" /></dd>
                </div>
                <div v-if="warning" class="fact">
                  <dt class="visually-hidden">Warning</dt>
                  <dd class="fact__warning">[ WALLET MISMATCH ]</dd>
                </div>
              </dl>
            </div>
          </div>
          <slot name="foot" />
        </div>
      </div>
    </aside>
  </div>
</template>

<style scoped>
/* end side flips direction, these follow */
.frame {
  --side-sign: 1;
  --side-text-align: left;
  --side-chevron: 0deg;
}

.frame--end {
  --side-sign: -1;
  --side-text-align: right;
  --side-chevron: 180deg;
}

/* bar */

.bar {
  position: fixed;
  inset-block: 0;
  inset-inline-start: 0;
  z-index: var(--z-sidebar);
  width: var(--sidebar-rail-width);
  overflow: clip;
  background: var(--sidebar-surface);
  border-inline-end: var(--border-width) solid var(--sidebar-line);
  backdrop-filter: var(--sidebar-blur);
  transition:
    width var(--sidebar-duration) var(--sidebar-ease),
    background-color var(--sidebar-duration) var(--sidebar-ease);
}

.frame--end .bar {
  /* physical: rtl below flips inline start */
  right: 0;
  left: auto;
  /* insides are logical, so this mirrors all */
  direction: rtl;
}

.bar--open {
  width: var(--sidebar-width);
  background: var(--sidebar-surface-open);
}

.bar--warning {
  border-inline-end-color: var(--color-danger);
}

/* full width, widening only uncovers it */
.bar__inner {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  display: flex;
  flex-direction: column;
  width: var(--sidebar-width);
}

.bar__home {
  flex: none;
  display: flex;
  align-items: center;
  height: calc(var(--sidebar-item-height) + var(--space-6));
  padding-inline-start: calc((var(--sidebar-rail-width) - var(--sidebar-logo-mark)) / 2);
  outline-offset: calc(-1 * var(--focus-width));
}

/* closed shows #4 only, clips left edge, keeps glow */
.mark {
  position: relative;
  display: block;
  width: var(--sidebar-logo-mark);
  height: var(--sidebar-item-height);
  clip-path: inset(
    calc(-1 * var(--sidebar-logo-bleed)) calc(-1 * var(--sidebar-logo-bleed))
      calc(-1 * var(--sidebar-logo-bleed)) 0
  );
}

.bar__logo {
  transition: width var(--sidebar-duration) var(--sidebar-ease);
}

.bar--open .bar__logo {
  width: var(--sidebar-logo-full);
}

.mark :deep(.logo__word) {
  opacity: 0;
  transition: opacity var(--sidebar-duration) var(--sidebar-ease);
}

.bar--open .bar__logo :deep(.logo__word) {
  opacity: 1;
}

.mark :deep(.logo) {
  position: absolute;
  inset-block-start: 50%;
  right: 0;
  translate: 0 -50%;
  direction: ltr;
}

.bar__nav {
  flex: 1;
  min-height: 0;
  padding-block: var(--space-2);
  overflow: hidden auto;
  scrollbar-width: none;
}

.bar__foot {
  flex: none;
  padding-block: var(--space-2);
  border-block-start: var(--border-width) solid var(--sidebar-line);
}

/* account */

.account {
  color: var(--color-text-muted);
  font-size: var(--text-small);
}

.account__row {
  display: flex;
  align-items: center;
  min-height: var(--sidebar-item-height);
}

.account__icon {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: var(--sidebar-rail-width);
}

.account--in .account__icon {
  color: var(--color-text-strong);
}

/* login state visible on the rail */
.account__dot {
  position: absolute;
  inset-block-end: calc(-1 * var(--space-1));
  inset-inline-end: calc(50% - var(--icon-size) / 2 - var(--space-1));
  width: var(--space-2);
  height: var(--space-2);
  border-radius: 50%;
  border: var(--border-width) solid var(--color-text-muted);
  transition:
    background-color var(--duration-slow),
    border-color var(--duration-slow);
}

.account--in .account__dot {
  background: var(--color-ok);
  border-color: var(--color-ok);
}

.account--warning .account__dot {
  background: var(--color-danger);
  border-color: var(--color-danger);
}

.account__label {
  flex: 1;
  min-width: 0;
  /* several roles wrap, not cut off */
  padding-block: var(--space-2);
  padding-inline-end: var(--space-4);
  direction: ltr;
  text-align: var(--side-text-align);
  opacity: 0;
  translate: calc(-1 * var(--sidebar-reveal-shift) * var(--side-sign)) 0;
  transition:
    opacity var(--duration-slow),
    translate var(--sidebar-duration) var(--sidebar-ease);
}

.account--in .account__label {
  color: var(--color-text-strong);
}

.bar--open .account__label {
  opacity: 1;
  translate: 0 0;
}

/* height only while open, foot grows upward */
.account__more {
  display: grid;
  grid-template-rows: 0fr;
  visibility: hidden;
  opacity: 0;
  transition:
    grid-template-rows var(--sidebar-group-duration) var(--sidebar-ease),
    opacity var(--duration-slow),
    visibility 0s var(--sidebar-group-duration);
}

.bar--open .account__more {
  grid-template-rows: 1fr;
  visibility: visible;
  opacity: 1;
  transition-delay: 0s;
}

.account__facts {
  min-height: 0;
  margin: 0;
  padding-inline: var(--sidebar-rail-width) var(--space-4);
  overflow: hidden;
  direction: ltr;
  text-align: var(--side-text-align);
}

.frame--end .account__facts {
  padding-inline: var(--space-4) var(--sidebar-rail-width);
}

.fact {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  padding-block-end: var(--space-1);
  white-space: nowrap;
}

.frame--end .fact {
  justify-content: flex-end;
}

.fact:last-child {
  padding-block-end: var(--space-2);
}

.fact dt {
  color: var(--color-text-muted);
}

.fact dd {
  margin: 0;
  color: var(--color-text);
}

.fact .fact__dev {
  color: var(--color-warn);
}

.fact .fact__warning {
  color: var(--color-danger);
}

/* session corner */

/* not fixed: scrolls away with page top */
.session {
  position: absolute;
  inset-block-start: 0;
  inset-inline-end: 0;
  z-index: var(--z-bar);
  display: flex;
  align-items: center;
  gap: var(--space-4);
  height: var(--session-band);
  padding-inline: var(--page-gutter);
}

.frame--end .session {
  inset-inline: 0 auto;
}

/* phone: menu strip, bar as drawer */

.strip,
.scrim {
  display: none;
}

@media (max-width: 720px) {
  .strip {
    position: fixed;
    inset: 0 0 auto;
    z-index: var(--z-sidebar);
    display: flex;
    align-items: center;
    gap: var(--space-2);
    height: var(--bar-height);
    padding-inline: var(--space-2);
    background: var(--sidebar-surface-open);
    border-block-end: var(--border-width) solid var(--sidebar-line);
    backdrop-filter: var(--sidebar-blur);
  }

  .frame--end .strip {
    flex-direction: row-reverse;
  }

  .strip__toggle {
    display: grid;
    place-items: center;
    width: var(--control-height);
    height: var(--control-height);
    padding: 0;
    border: 0;
    border-radius: var(--radius-control);
    background: none;
    color: var(--color-text);
    cursor: pointer;
  }

  .frame--open .strip__toggle {
    color: var(--sidebar-item-hover);
    background: var(--sidebar-item-fill);
  }

  .strip__logo {
    display: block;
  }

  .session {
    position: fixed;
    z-index: calc(var(--z-sidebar) + 1);
    gap: var(--space-3);
    height: var(--bar-height);
    padding-inline: var(--space-3);
  }

  .scrim {
    position: fixed;
    inset: var(--bar-height) 0 0;
    z-index: var(--z-sidebar);
    display: block;
    background: var(--color-scrim);
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--sidebar-duration) var(--sidebar-ease);
  }

  .frame--open .scrim {
    opacity: 1;
    pointer-events: auto;
  }

  .bar {
    inset-block-start: var(--bar-height);
    width: min(var(--sidebar-width), var(--sidebar-drawer-max));
    background: var(--sidebar-surface-open);
    translate: calc(-100% * var(--side-sign)) 0;
    visibility: hidden;
    transition:
      translate var(--sidebar-duration) var(--sidebar-ease),
      visibility 0s var(--sidebar-duration);
  }

  .bar--open {
    translate: 0 0;
    visibility: visible;
    transition-delay: 0s;
  }

  .bar__inner {
    width: 100%;
  }

  /* drawer has no rail, full name */
  .bar__logo {
    width: var(--sidebar-logo-full);
  }

  .bar__logo :deep(.logo__word) {
    opacity: 1;
  }

  .account__label {
    opacity: 1;
    translate: 0 0;
  }

  .account__more {
    grid-template-rows: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .bar,
  .bar__logo,
  .mark :deep(.logo__word),
  .scrim,
  .account__label,
  .account__more {
    transition: none;
  }
}

@media print {
  .frame {
    display: none;
  }
}
</style>
