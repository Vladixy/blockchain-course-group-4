import { getCurrentInstance, onBeforeUnmount, onMounted, onUnmounted, type Ref } from "vue";

// result boxes (notices, transaction outcomes) open and close by height, so the content
// around them slides instead of jumping; animates an unpadded wrapper whose child
// carries the box styling

type Done = () => void;
type Frame = Record<string, string | number>;

const running = new WeakMap<Element, Animation>();

function timing(el: HTMLElement) {
  const style = getComputedStyle(el);
  const raw = style.getPropertyValue("--duration-reveal").trim();
  const duration = raw.endsWith("ms") ? parseFloat(raw) : parseFloat(raw) * 1000;
  const easing = style.getPropertyValue("--ease-control").trim() || "ease";
  return { duration: Number.isFinite(duration) ? duration : 0, easing };
}

// flex column gap stays even at zero height: cancel it with a negative margin on one side
function gapSide(el: HTMLElement): { side: "marginTop" | "marginBottom"; gap: number } | null {
  const parent = el.parentElement;
  if (!parent) return null;
  const style = getComputedStyle(parent);
  if (!style.display.endsWith("flex") || !style.flexDirection.startsWith("column")) return null;
  const gap = parseFloat(style.rowGap) || 0;
  if (gap === 0) return null;
  const shown = (sibling: Element | null) => sibling !== null && getComputedStyle(sibling).display !== "none";
  if (shown(el.previousElementSibling)) return { side: "marginTop", gap };
  if (shown(el.nextElementSibling)) return { side: "marginBottom", gap };
  return null;
}

// the size it has now, mid-animation included
function current(el: HTMLElement): Frame {
  const style = getComputedStyle(el);
  return {
    height: `${el.getBoundingClientRect().height}px`,
    opacity: style.opacity,
    marginTop: style.marginTop,
    marginBottom: style.marginBottom,
  };
}

function collapsed(el: HTMLElement): Frame {
  const frame: Frame = { height: "0px", opacity: 0, marginTop: "0px", marginBottom: "0px" };
  const gap = gapSide(el);
  if (gap) frame[gap.side] = `${-gap.gap}px`;
  return frame;
}

function play(el: HTMLElement, frames: Frame[], done: Done, clip: boolean) {
  const { duration, easing } = timing(el);
  running.get(el)?.cancel();
  if (duration === 0) return done();
  if (clip) el.style.overflow = "hidden";
  const animation = el.animate(frames, { duration, easing });
  running.set(el, animation);
  const finish = () => {
    if (running.get(el) !== animation) return;
    running.delete(el);
    el.style.overflow = "";
    done();
  };
  animation.onfinish = finish;
  animation.oncancel = finish;
}

function open(el: Element, done: Done) {
  const box = el as HTMLElement;
  const end = current(box);
  // content fades in once there is some room for it
  play(box, [collapsed(box), { opacity: 0, offset: 0.25 }, { ...end, opacity: 1 }], done, true);
}

function close(el: Element, done: Done, start: Frame = current(el as HTMLElement)) {
  const box = el as HTMLElement;
  // content fades before the space closes
  play(box, [start, { opacity: 0, offset: 0.6 }, collapsed(box)], done, true);
}

// with the rest of a view that is rendering now: fade only, the layout is new anyway
function fade(el: Element, done: Done) {
  play(el as HTMLElement, [{ opacity: 0 }, { opacity: 1 }], done, false);
}

const noop = () => {};

// call in setup; first render with the parent fades, later toggles open and close
function opener() {
  return getCurrentInstance()?.parent?.isMounted ? open : fade;
}

// for a v-if inside the component, as the hooks of a <Transition :css="false" appear>
export function useReveal() {
  return { onAppear: opener(), onEnter: open, onLeave: close };
}

// a stand-in for the removed box: same look, nothing to find, focus or click
function ghostOf(el: HTMLElement) {
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const node of [ghost, ...ghost.querySelectorAll<HTMLElement>("*")]) {
    node.removeAttribute("id");
    node.removeAttribute("data-testid");
    node.removeAttribute("role");
  }
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  ghost.style.pointerEvents = "none";
  return ghost;
}

// for a component whose own root the parent's v-if removes: Vue runs no leave for that,
// so a copy closes where it was; skipped when an ancestor goes with it
export function useRevealRoot(root: Ref<HTMLElement | null>) {
  const enter = opener();
  onMounted(() => {
    if (root.value) enter(root.value, noop);
  });

  let left: { el: HTMLElement; parent: Node; prev: Node | null; next: Node | null; start: Frame } | null =
    null;
  onBeforeUnmount(() => {
    const el = root.value;
    if (!el?.parentNode || timing(el).duration === 0) return;
    left = { el, parent: el.parentNode, prev: el.previousSibling, next: el.nextSibling, start: current(el) };
  });
  onUnmounted(() => {
    if (!left) return;
    const { el, parent, prev, next, start } = left;
    left = null;
    if (el.isConnected || !parent.isConnected) return;
    const ghost = ghostOf(el);
    if (prev?.parentNode === parent) parent.insertBefore(ghost, prev.nextSibling);
    else if (next?.parentNode === parent) parent.insertBefore(ghost, next);
    else return;
    close(ghost, () => ghost.remove(), start);
  });
}
