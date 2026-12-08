<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";

const props = withDefaults(
  defineProps<{
    options: { value: string; label: string; disabled?: boolean }[];
    // for <label for>
    id?: string;
    // aria name without visible label
    label?: string;
    // when no option matches
    placeholder?: string;
    disabled?: boolean;
    invalid?: boolean;
    size?: "default" | "compact";
  }>(),
  {
    id: undefined,
    label: undefined,
    placeholder: "",
    disabled: false,
    invalid: false,
    size: "default",
  },
);
const model = defineModel<string>({ required: true });
const emit = defineEmits<{ change: [value: string] }>();

// avoids flashing lists when crossing a form
const HOVER_OPEN_MS = 70;
// stays shut if it just appears under a resting pointer
const HOVER_TRAVEL_PX = 3;
// grace for slips outside, diagonal moves included
const HOVER_CLOSE_MS = 320;
const TYPE_AHEAD_RESET_MS = 600;
// px from window edge
const EDGE_GAP = 8;

const uid = useId();
const triggerId = computed(() => props.id ?? `${uid}-trigger`);
const listId = `${uid}-list`;
const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
const list = ref<HTMLElement | null>(null);
const box = ref<HTMLElement | null>(null);

// `shown` outlasts the closing motion
const open = ref(false);
const shown = ref(false);
const revealed = ref(false);
const upward = ref(false);
const placement = ref<Record<string, string>>({});
const active = ref(-1);
// one highlight glides between rows
const highlight = ref<{ top: number; height: number } | null>(null);
// off for the first placement, so it does not fly in
const gliding = ref(false);
// click/key opened, ignores pointer leave
let pinned = false;
let run = 0;
let openTimer: number | undefined;
let entered: { x: number; y: number } | null = null;
let closeTimer: number | undefined;
let typed = "";
let typedTimer: number | undefined;

const selectedIndex = computed(() =>
  props.options.findIndex((option) => option.value === model.value),
);
const selectedLabel = computed(() => props.options[selectedIndex.value]?.label ?? "");
const activeId = computed(() =>
  open.value && active.value >= 0 ? `${listId}-${active.value}` : undefined,
);

function usable(index: number): boolean {
  const option = props.options[index];
  return option !== undefined && option.disabled !== true;
}

// -1 when none
function seek(from: number, step: 1 | -1): number {
  for (let index = from; index >= 0 && index < props.options.length; index += step) {
    if (usable(index)) return index;
  }
  return -1;
}

function clearTimers(): void {
  window.clearTimeout(openTimer);
  openTimer = undefined;
  window.clearTimeout(closeTimer);
}

function place(decide: boolean): void {
  const field = root.value?.getBoundingClientRect();
  if (field === undefined) return;
  const viewport = document.documentElement.clientHeight;
  const below = viewport - field.bottom - EDGE_GAP;
  const above = field.top - EDGE_GAP;
  if (decide) {
    // once per opening, flipping on scroll confuses
    const wanted = box.value?.scrollHeight ?? 0;
    upward.value = wanted > below && above > below;
  }
  placement.value = {
    left: `${field.left}px`,
    width: `${field.width}px`,
    "--available": `${Math.max(upward.value ? above : below, 0)}px`,
    ...(upward.value ? { bottom: `${viewport - field.top}px` } : { top: `${field.bottom}px` }),
  };
}

function reposition(): void {
  place(false);
}

function pressedOutside(event: PointerEvent): void {
  if (event.target instanceof Node && root.value?.contains(event.target) !== true) hide();
}

function listen(on: boolean): void {
  const change = on ? window.addEventListener : window.removeEventListener;
  // capture: scroll does not bubble
  change("scroll", reposition, true);
  change("resize", reposition);
  if (on) document.addEventListener("pointerdown", pressedOutside, true);
  else document.removeEventListener("pointerdown", pressedOutside, true);
}

function popover(element: HTMLElement, on: boolean): void {
  // no popover api: still a fixed layer
  if (typeof element.showPopover !== "function") return;
  const isOpen = element.matches(":popover-open");
  if (on && !isOpen) element.showPopover();
  if (!on && isOpen) element.hidePopover();
}

function scrollToActive(): void {
  const option = document.getElementById(`${listId}-${active.value}`);
  option?.scrollIntoView({ block: "nearest" });
}

// offsets within the scrolling list, so it scrolls along
function placeHighlight(): void {
  const option = active.value >= 0 ? document.getElementById(`${listId}-${active.value}`) : null;
  highlight.value = option === null ? null : { top: option.offsetTop, height: option.offsetHeight };
}

watch(
  active,
  () => {
    if (shown.value) placeHighlight();
  },
  { flush: "post" },
);

watch(open, async (on) => {
  const mine = ++run;
  if (on) {
    shown.value = true;
    await nextTick();
    const element = list.value;
    if (element === null || mine !== run) return;
    popover(element, true);
    place(!revealed.value);
    listen(true);
    gliding.value = false;
    placeHighlight();
    // paint closed state so the transition runs
    void element.offsetHeight;
    revealed.value = true;
    await nextTick();
    scrollToActive();
    if (mine === run) gliding.value = true;
    return;
  }
  revealed.value = false;
  await nextTick();
  const element = list.value;
  if (element === null) return;
  void element.offsetHeight;
  // a reversed motion settles as cancelled
  await Promise.allSettled(
    element.getAnimations({ subtree: true }).map((animation) => animation.finished),
  );
  if (mine !== run) return;
  popover(element, false);
  listen(false);
  shown.value = false;
});

function show(pin: boolean, start = selectedIndex.value): void {
  if (props.disabled) return;
  clearTimers();
  pinned = pinned || pin;
  if (open.value) return;
  active.value = usable(start) ? start : seek(0, 1);
  open.value = true;
}

function hide(): void {
  clearTimers();
  // pointer must re-enter to hover-open
  entered = null;
  pinned = false;
  open.value = false;
}

function choose(index: number): void {
  const option = props.options[index];
  if (option === undefined || option.disabled === true) return;
  hide();
  if (option.value === model.value) return;
  model.value = option.value;
  emit("change", option.value);
}

function move(to: number): void {
  if (to < 0) return;
  active.value = to;
  void nextTick(scrollToActive);
}

function typeAhead(key: string, from: number): number {
  window.clearTimeout(typedTimer);
  typedTimer = window.setTimeout(() => (typed = ""), TYPE_AHEAD_RESET_MS);
  typed += key.toLowerCase();
  const count = props.options.length;
  // repeated letter cycles its matches
  const repeated = [...typed].every((letter) => letter === typed[0]);
  const needle = repeated ? (typed[0] ?? "") : typed;
  const offset = repeated || typed.length === 1 ? 1 : 0;
  for (let step = 0; step < count; step += 1) {
    const index = (from + offset + step + count) % count;
    if (usable(index) && props.options[index]?.label.toLowerCase().startsWith(needle) === true)
      return index;
  }
  return -1;
}

function onKeydown(event: KeyboardEvent): void {
  if (props.disabled || event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key;
  const last = props.options.length - 1;
  if (key.length === 1 && key !== " ") {
    const match = typeAhead(key, open.value ? active.value : selectedIndex.value);
    // closed: picks at once, like native select
    if (match >= 0 && open.value) move(match);
    else if (match >= 0) choose(match);
    return;
  }
  if (!open.value) {
    if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " ") show(true);
    else if (key === "Home") show(true, seek(0, 1));
    else if (key === "End") show(true, seek(last, -1));
    else return;
    event.preventDefault();
    return;
  }
  // keys pin a hover-opened list
  pinned = true;
  if (key === "Tab") {
    hide();
    return;
  }
  if (key === "ArrowDown") move(seek(active.value + 1, 1));
  else if (key === "ArrowUp") move(seek(active.value - 1, -1));
  else if (key === "Home") move(seek(0, 1));
  else if (key === "End") move(seek(last, -1));
  else if (key === "Enter" || key === " ") choose(active.value);
  else if (key === "Escape") {
    hide();
    // in a dialog, close only the list
    event.stopPropagation();
  } else return;
  event.preventDefault();
}

function onClick(): void {
  if (!open.value) show(true);
  // don't close a hover-opened list under the hand
  else if (!pinned) pinned = true;
  else hide();
}

function onEnter(event: PointerEvent): void {
  if (event.pointerType !== "mouse" || props.disabled) return;
  window.clearTimeout(closeTimer);
  if (!open.value) entered = { x: event.clientX, y: event.clientY };
}

function onMove(event: PointerEvent): void {
  if (event.pointerType !== "mouse" || entered === null || open.value || openTimer !== undefined)
    return;
  if (Math.abs(event.clientX - entered.x) + Math.abs(event.clientY - entered.y) < HOVER_TRAVEL_PX)
    return;
  openTimer = window.setTimeout(() => show(false), HOVER_OPEN_MS);
}

function onLeave(event: PointerEvent): void {
  if (event.pointerType !== "mouse") return;
  window.clearTimeout(openTimer);
  openTimer = undefined;
  entered = null;
  if (!open.value || pinned) return;
  window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(hide, HOVER_CLOSE_MS);
}

function onFocusOut(event: FocusEvent): void {
  if (event.relatedTarget instanceof Node && root.value?.contains(event.relatedTarget) === true)
    return;
  hide();
}

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) hide();
  },
);

onBeforeUnmount(() => {
  clearTimers();
  window.clearTimeout(typedTimer);
  listen(false);
});
</script>

<template>
  <div
    ref="root"
    class="dropdown"
    :class="[
      `dropdown--${size}`,
      {
        'dropdown--attached': shown,
        'dropdown--open': revealed,
        'dropdown--up': upward,
        'dropdown--invalid': invalid,
        'dropdown--disabled': disabled,
      },
    ]"
    data-dropdown
    :data-value="model"
    :data-open="open"
    @pointerenter="onEnter"
    @pointermove="onMove"
    @pointerleave="onLeave"
  >
    <button
      :id="triggerId"
      ref="trigger"
      type="button"
      class="dropdown__field"
      role="combobox"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-activedescendant="activeId"
      :aria-label="label"
      :aria-invalid="invalid || undefined"
      :disabled="disabled"
      @click="onClick"
      @keydown="onKeydown"
      @keyup.space.prevent
      @focusout="onFocusOut"
    >
      <span class="dropdown__value" :class="{ 'dropdown__value--empty': selectedIndex < 0 }">{{
        selectedIndex < 0 ? placeholder : selectedLabel
      }}</span>
      <span class="dropdown__chevron" aria-hidden="true"></span>
    </button>
    <!-- keep focus on the field for the keyboard -->
    <div
      ref="list"
      class="dropdown__list"
      :class="{ 'dropdown__list--shown': shown }"
      popover="manual"
      :style="placement"
      @mousedown.prevent
    >
      <div class="dropdown__clip">
        <ul
          :id="listId"
          ref="box"
          class="dropdown__options"
          role="listbox"
          :aria-label="label"
          tabindex="-1"
        >
          <li
            v-for="(option, index) in options"
            :id="`${listId}-${index}`"
            :key="option.value"
            class="dropdown__option"
            :class="{
              'dropdown__option--active': index === active,
              'dropdown__option--selected': index === selectedIndex,
              'dropdown__option--disabled': option.disabled,
            }"
            role="option"
            :aria-selected="index === selectedIndex"
            :aria-disabled="option.disabled || undefined"
            :data-value="option.value"
            @pointermove="usable(index) && (active = index)"
            @click="choose(index)"
          >
            <span class="dropdown__option-label">{{ option.label }}</span>
            <span class="dropdown__tick" aria-hidden="true"></span>
          </li>
          <li
            v-if="highlight !== null"
            class="dropdown__highlight"
            :class="{ 'dropdown__highlight--gliding': gliding }"
            :style="{
              transform: `translateY(${highlight.top}px)`,
              height: `${highlight.height}px`,
            }"
            role="presentation"
            aria-hidden="true"
          ></li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dropdown {
  --line: var(--control-line-filled);
  --fill: var(--control-fill);

  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
}

.dropdown__field {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: var(--control-height);
  padding: var(--space-2) var(--space-3);
  background: var(--fill);
  border: var(--border-width) solid var(--line);
  border-radius: var(--control-radius);
  /* transparent, survives forced-colours mode */
  outline: var(--focus-width) solid transparent;
  outline-offset: 0;
  color: var(--color-text-strong);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--duration-control) var(--ease-control),
    background-color var(--duration-control) var(--ease-control),
    box-shadow var(--duration-control) var(--ease-control),
    border-radius var(--duration-control) var(--ease-control),
    opacity var(--duration-control) var(--ease-control);
}

.dropdown--compact .dropdown__field {
  min-height: var(--control-height-table);
  padding: 0 var(--space-2);
  gap: var(--space-2);
  font-size: var(--text-small);
}

.dropdown__value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dropdown__value--empty {
  color: var(--color-text-muted);
}

.dropdown__chevron {
  flex: none;
  width: var(--control-chevron);
  height: var(--control-chevron);
  margin: 0 var(--space-1);
  border: solid var(--color-text-muted);
  border-width: 0 var(--border-width) var(--border-width) 0;
  transform: translateY(-25%) rotate(45deg);
  transition:
    transform var(--duration-reveal) var(--ease-control),
    border-color var(--duration-control) var(--ease-control);
}

@media (hover: hover) {
  .dropdown:hover {
    --line: var(--control-line-hover);
    --fill: var(--control-fill-hover);
  }
}

.dropdown__field:focus-visible {
  --line: var(--control-line-focus);
  --fill: var(--control-fill-focus);

  outline-color: transparent;
  box-shadow: var(--control-glow);
}

.dropdown.dropdown--invalid {
  --line: var(--color-danger);
}

.dropdown--invalid .dropdown__field:focus-visible {
  --line: var(--color-danger);

  box-shadow: var(--control-glow-danger);
}

/* open: field and list read as one shape */
.dropdown.dropdown--attached {
  --line: var(--control-line-menu);
  --fill: var(--control-fill-menu);
}

.dropdown--attached .dropdown__field {
  border-bottom-color: var(--control-line-divider);
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
  box-shadow: none;
  backdrop-filter: var(--control-blur-menu);
}

.dropdown--attached.dropdown--up .dropdown__field {
  border-bottom-color: var(--line);
  border-top-color: var(--control-line-divider);
  border-radius: 0 0 var(--control-radius) var(--control-radius);
}

.dropdown--open .dropdown__chevron {
  border-color: var(--color-text-strong);
  transform: translateY(25%) rotate(225deg);
}

.dropdown--disabled .dropdown__field {
  --line: var(--control-line-disabled);
  --fill: transparent;

  color: var(--color-text-muted);
  cursor: not-allowed;
  opacity: var(--control-disabled-opacity);
}

.dropdown__list {
  /* popover reset, positioned by script */
  position: fixed;
  inset: auto;
  z-index: var(--z-menu);
  display: none;
  grid-template-rows: 0fr;
  margin: 0;
  padding: 0;
  overflow: visible;
  background: var(--control-fill-menu);
  backdrop-filter: var(--control-blur-menu);
  border: var(--border-width) solid var(--control-line-menu);
  border-top-width: 0;
  border-radius: 0 0 var(--control-radius) var(--control-radius);
  box-shadow: var(--control-shadow-menu);
  color: var(--color-text);
  pointer-events: none;
  transition: grid-template-rows var(--duration-reveal) var(--ease-control);
}

.dropdown--up .dropdown__list {
  --control-menu-settle-sign: -1;

  border-top-width: var(--border-width);
  border-bottom-width: 0;
  border-radius: var(--control-radius) var(--control-radius) 0 0;
  box-shadow: var(--control-shadow-menu-up);
}

.dropdown__list--shown {
  display: grid;
}

.dropdown--open .dropdown__list {
  grid-template-rows: 1fr;
  pointer-events: auto;
}

.dropdown__clip {
  min-height: 0;
  /* not hidden: scrollIntoView would scroll it closed */
  overflow: clip;
  border-radius: inherit;
  opacity: 0;
  transition: opacity var(--duration-reveal) var(--ease-control);
}

.dropdown--open .dropdown__clip {
  opacity: 1;
}

.dropdown__options {
  /* offset parent for the highlight */
  position: relative;
  max-height: min(var(--control-menu-max-height), var(--available, 100vh));
  margin: 0;
  padding: var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
  scrollbar-width: thin;
  scrollbar-color: var(--control-line-hover) transparent;
  /* drifts in from the field side */
  transform: translateY(calc(var(--control-menu-settle) * -1 * var(--control-menu-settle-sign, 1)));
  transition: transform var(--duration-reveal) var(--ease-control);
}

.dropdown--open .dropdown__options {
  transform: none;
}

/* behind the rows, follows the active one */
.dropdown__highlight {
  position: absolute;
  top: 0;
  inset-inline: var(--space-1);
  z-index: 0;
  border-radius: var(--control-radius-small);
  background: var(--control-fill-option);
  pointer-events: none;
}

.dropdown__highlight--gliding {
  transition:
    transform var(--duration-control) var(--ease-control),
    height var(--duration-control) var(--ease-control);
}

.dropdown__option {
  /* above the highlight */
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--control-height);
  padding: var(--space-2);
  border-radius: var(--control-radius-small);
  color: var(--color-text);
  cursor: pointer;
  transition: color var(--duration-control) var(--ease-control);
}

.dropdown--compact .dropdown__option {
  min-height: var(--control-height-table);
  padding: var(--space-1) var(--space-2);
  gap: var(--space-2);
  font-size: var(--text-small);
}

.dropdown__option-label {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

/* fill comes from the highlight */
.dropdown__option--active {
  color: var(--color-text-strong);
}

.dropdown__option--selected {
  color: var(--color-text-strong);
}

.dropdown__option--disabled {
  color: var(--color-text-muted);
  cursor: not-allowed;
  opacity: var(--control-disabled-opacity);
}

/* tick from two hairlines */
.dropdown__tick {
  flex: none;
  width: calc(var(--control-chevron) * 0.75);
  height: calc(var(--control-chevron) * 1.5);
  margin: 0 var(--space-2) var(--space-1);
  border: solid var(--color-text-strong);
  border-width: 0 var(--border-width) var(--border-width) 0;
  opacity: 0;
  transform: rotate(45deg);
}

.dropdown__option--selected .dropdown__tick {
  opacity: 1;
}

@media (max-width: 720px) {
  /* larger rows for touch */
  .dropdown--compact .dropdown__option {
    min-height: var(--control-height);
  }
}

/* backgrounds are dropped, mark the row instead */
@media (forced-colors: active) {
  .dropdown__option--active {
    outline: var(--border-width) solid Highlight;
    outline-offset: calc(-1 * var(--border-width));
  }
}

@media print {
  .dropdown__chevron,
  .dropdown__list {
    display: none;
  }
}
</style>
