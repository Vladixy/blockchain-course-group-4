import { nextTick, onBeforeUnmount, ref } from "vue";
import type { Ref } from "vue";

type ElementRef = Readonly<Ref<HTMLElement | null>>;

function lengthToken(name: string, fallback: number): number {
  const value = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Open state and placement of a tip shown beside an anchor.
 * Hover and keyboard focus open it until left; a press pins it until a second press, Escape or an outside press.
 */
export function useTip(anchor: ElementRef, body: ElementRef) {
  const open = ref(false);
  const above = ref(false);
  let pinned = false;
  let hovered = false;
  let focused = false;
  let closeTimer: number | undefined;

  function place(): void {
    const box = anchor.value?.getBoundingClientRect();
    const tip = body.value;
    if (box === undefined || tip === null) return;
    const edge = lengthToken("--tip-edge", 8);
    const gap = lengthToken("--tip-gap", 6);
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const viewWidth = document.documentElement.clientWidth;
    const viewHeight = window.innerHeight;
    // clamp inside the viewport
    const left = Math.max(edge, Math.min(box.left, viewWidth - width - edge));
    const roomBelow = viewHeight - box.bottom - gap - edge;
    const roomAbove = box.top - gap - edge;
    above.value = height > roomBelow && roomAbove > roomBelow;
    const top = above.value ? Math.max(edge, box.top - gap - height) : box.bottom + gap;
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function onOutsidePress(event: PointerEvent): void {
    const target = event.target;
    if (
      target instanceof Node &&
      (anchor.value?.contains(target) === true || body.value?.contains(target) === true)
    )
      return;
    hide();
  }

  function onDocumentKey(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    // close the tip only, not the dialog
    event.preventDefault();
    event.stopPropagation();
    hide();
  }

  function listen(on: boolean): void {
    const change = on ? window.addEventListener : window.removeEventListener;
    change("scroll", place, true);
    change("resize", place);
    if (on) {
      document.addEventListener("pointerdown", onOutsidePress, true);
      document.addEventListener("keydown", onDocumentKey, true);
    } else {
      document.removeEventListener("pointerdown", onOutsidePress, true);
      document.removeEventListener("keydown", onDocumentKey, true);
    }
  }

  function show(): void {
    window.clearTimeout(closeTimer);
    const tip = body.value;
    if (open.value || tip === null) return;
    open.value = true;
    // no popover api: fixed box via open class
    if (typeof tip.showPopover === "function" && !tip.matches(":popover-open")) tip.showPopover();
    place();
    void nextTick(place);
    listen(true);
  }

  function hide(): void {
    window.clearTimeout(closeTimer);
    pinned = false;
    hovered = false;
    focused = false;
    if (!open.value) return;
    open.value = false;
    const tip = body.value;
    if (tip !== null && typeof tip.hidePopover === "function" && tip.matches(":popover-open"))
      tip.hidePopover();
    listen(false);
  }

  // lets the pointer move from anchor into tip
  function hideSoon(): void {
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(
      () => {
        if (!pinned && !hovered && !focused) hide();
      },
      lengthToken("--tip-linger", 120)
    );
  }

  function enter(event: PointerEvent): void {
    // touch: taps go through press
    if (event.pointerType === "touch") return;
    hovered = true;
    show();
  }

  function leave(): void {
    hovered = false;
    hideSoon();
  }

  /** `keyboard`: focus came from the keyboard; pointer focus waits for the press */
  function focus(keyboard: boolean): void {
    focused = true;
    if (keyboard) show();
  }

  function blur(): void {
    focused = false;
    hideSoon();
  }

  function press(): void {
    if (open.value && pinned) {
      hide();
      return;
    }
    pinned = true;
    show();
  }

  onBeforeUnmount(hide);

  return { open, above, show, hide, enter, leave, focus, blur, press };
}
