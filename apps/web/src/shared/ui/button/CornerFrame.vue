<script setup lang="ts">
defineProps<{
  // four for primary, two (top-left, bottom-right) otherwise
  marks: "four" | "two";
  tone: "strong" | "line" | "danger";
}>();
</script>

<template>
  <span class="frame" :class="[`frame--${marks}`, `frame--${tone}`]">
    <span class="frame__inner"><slot /></span>
  </span>
</template>

<style scoped>
.frame,
.frame__inner {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}

/* --frame-* set by the button, negative shift is inward */
.frame {
  --tone: var(--control-line-hover);
  --mark: var(--corner-mark);
  --shift: var(--frame-shift, 0px);
  --back: calc(var(--shift) * -1);

  border-radius: var(--radius-control);
  background: var(--frame-fill, transparent);
  transition: background-color var(--duration-control) var(--ease-control);
}

.frame--strong {
  --tone: var(--color-text-strong);
  /* primary gets a little little bit longer marks */
  --mark: calc(var(--corner-mark) * 1.1);
}

.frame--danger {
  --tone: var(--color-danger);
}

.frame::before,
.frame::after,
.frame--four > .frame__inner::before,
.frame--four > .frame__inner::after {
  content: "";
  position: absolute;
  width: var(--mark);
  height: var(--mark);
  border: 0 solid var(--frame-mark, var(--tone));
  /* busy (from AppButton): marks reach along the edges and breathe; four marks meet at full stretch */
  /* own property, not transform, so it composes with the hover state and skips its transition */
  scale: calc(1 + var(--busy) * (0.35 + 0.45 * var(--busy-wave)));
  transition:
    transform var(--duration-control) var(--ease-settle),
    border-color var(--duration-control) var(--ease-control);
  pointer-events: none;
}

.frame::before {
  top: 0;
  left: 0;
  border-top-width: var(--border-width);
  border-left-width: var(--border-width);
  transform-origin: top left;
  transform: translate(var(--back), var(--back)) scale(var(--frame-grow, 1));
}

.frame::after {
  right: 0;
  bottom: 0;
  border-right-width: var(--border-width);
  border-bottom-width: var(--border-width);
  transform-origin: bottom right;
  transform: translate(var(--shift), var(--shift)) scale(var(--frame-grow, 1));
}

.frame--four > .frame__inner::before {
  top: 0;
  right: 0;
  border-top-width: var(--border-width);
  border-right-width: var(--border-width);
  transform-origin: top right;
  transform: translate(var(--shift), var(--back)) scale(var(--frame-grow, 1));
}

.frame--four > .frame__inner::after {
  bottom: 0;
  left: 0;
  border-bottom-width: var(--border-width);
  border-left-width: var(--border-width);
  transform-origin: bottom left;
  transform: translate(var(--back), var(--shift)) scale(var(--frame-grow, 1));
}

@media (prefers-reduced-motion: reduce) {
  /* states still show by colour and fill */
  .frame::before,
  .frame::after,
  .frame--four > .frame__inner::before,
  .frame--four > .frame__inner::after {
    transform: none;
    scale: none;
  }
}
</style>
