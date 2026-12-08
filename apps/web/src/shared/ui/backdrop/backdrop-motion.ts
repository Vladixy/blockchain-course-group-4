import {
  restFrame,
  type BackdropFrame,
  type BackdropPush,
  type FigurePoint,
} from "./backdrop-view";

export interface BackdropMotionTarget {
  render(frame: BackdropFrame): void;
  resize(viewport: { width: number; height: number; pixelRatio: number; leftInset: number }): void;
  pick(clientX: number, clientY: number): { hit: boolean; origin: FigurePoint };
}

export interface BackdropMotionOptions {
  // reduced motion, single resting frame
  still: boolean;
  // working pages, weaker click
  calm: boolean;
  // landing page pose
  forward: boolean;
  // css px covered by page chrome
  leftInset: () => number;
  onFirstFrame: () => void;
}

export interface BackdropMotion {
  setCalm(calm: boolean): void;
  // slow unless `immediate`, repeats are no-ops
  setForward(forward: boolean, immediate?: boolean): void;
  dispose(): void;
}

// render loop
// higher costs fill rate only
const MAX_PIXEL_RATIO = 1.5;
// no jump after dropped frame or woken tab
const MAX_STEP_SECONDS = 0.1;
// keeps springs stable at any frame rate
const SPRING_STEP_SECONDS = 1 / 120;
// long enough for springs to settle
const ACTIVE_HOLD_MS = 1800;
// while only idle drift moves
const IDLE_FRAME_MS = 1000 / 30;
// early frames are not skipped
const FRAME_SLACK_MS = 3;

// pointer
// radians, at window edge
const POINTER_YAW = 0.26;
const POINTER_PITCH = 0.16;
// radians, lean into turns
const POINTER_ROLL = 0.04;
// quick, slight overshoot
const LOOK_STIFFNESS = 70;
const LOOK_DAMPING_RATIO = 0.62;
// light, fog, dust lag the figure
const LAYER_EASE_SECONDS = 0.32;

// idle drift, unrelated periods so it never repeats
const DRIFT_YAW = 0.05;
const DRIFT_YAW_RATE = 0.21;
const DRIFT_PITCH = 0.022;
const DRIFT_PITCH_RATE = 0.16;
const DRIFT_LIFT = 0.018;
const DRIFT_LIFT_RATE = 0.37;

// pose
// slow, no overshoot, about 3s
const POSE_STIFFNESS = 3;
const POSE_DAMPING_RATIO = 1;
// counts as arrived below this
const POSE_SETTLED = 0.0005;

// scroll
// share of viewport height
const SCROLL_SHIFT = 0.05;
const SCROLL_EASE_SECONDS = 0.3;

// click
// CALM_FACTOR for working pages
const HIT_POWER = 1;
const MISS_POWER = 0.4;
const CALM_FACTOR = 0.65;
// model units per second
const WAVE_SPEED = 1.5;
const WAVE_SECONDS = 1.9;
// stops fast clicks strobing
const WAVE_MIN_GAP_SECONDS = 0.5;
// heavy, settles without wobble
const KNOCK_STIFFNESS = 38;
const KNOCK_DAMPING_RATIO = 0.8;
// full-click speeds, turn per unit off-centre
const KNOCK_TURN = 0.3;
const KNOCK_RECOIL = 0.4;
const KNOCK_SPLIT = 0.07;
// repeated clicks cannot wind it up
const MAX_TURN_SPEED = 0.45;
const MAX_RECOIL_SPEED = 0.55;
const MAX_SPLIT_SPEED = 0.1;
const FLARE_RISE_SECONDS = 0.05;
const FLARE_FADE_SECONDS = 0.4;

interface Spring {
  value: number;
  velocity: number;
}

const spring = (): Spring => ({ value: 0, velocity: 0 });
const clamp = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value));
// share of remaining way covered in `step`
const easeShare = (step: number, seconds: number): number => 1 - Math.exp(-step / seconds);

// semi-implicit euler, damped
function stepSpring(
  state: Spring,
  goal: number,
  stiffness: number,
  dampingRatio: number,
  step: number,
): void {
  const damping = 2 * dampingRatio * Math.sqrt(stiffness);
  state.velocity += ((goal - state.value) * stiffness - state.velocity * damping) * step;
  state.value += state.velocity * step;
}

// levels off after the first screens
function scrollShift(): number {
  return SCROLL_SHIFT * (1 - Math.exp(-window.scrollY / Math.max(1, window.innerHeight)));
}

export function startBackdropMotion(
  canvas: HTMLCanvasElement,
  target: BackdropMotionTarget,
  options: BackdropMotionOptions,
): BackdropMotion {
  const finePointer = window.matchMedia("(pointer: fine)");
  const frame = restFrame();
  let calm = options.calm;

  const pointerGoal = { x: 0, y: 0 };
  const lookX = spring();
  const lookY = spring();
  let shiftGoal = options.still ? 0 : scrollShift();
  frame.shift = shiftGoal;

  // starts in the opening page's pose
  let poseGoal = options.forward ? 1 : 0;
  const pose: Spring = { value: poseGoal, velocity: 0 };
  let poseMoving = false;
  frame.forward = poseGoal;

  const knockYaw = spring();
  const knockPitch = spring();
  const recoil = spring();
  const split = spring();
  let waveOrigin: FigurePoint = [0, 0, 0];
  let wavePower = 0;
  let waveAge = WAVE_SECONDS;
  let flareGoal = 0;
  let pendingPush: BackdropPush | null = null;

  let handle = 0;
  let lastTime = 0;
  let activeUntil = 0;
  let sizeChanged = true;
  let firstFrameDone = false;
  let resolutionQuery: MediaQueryList | null = null;

  function applySize(): void {
    sizeChanged = false;
    target.resize({
      width: canvas.clientWidth,
      height: canvas.clientHeight,
      pixelRatio: Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO),
      leftInset: options.leftInset(),
    });
  }

  function draw(): void {
    if (sizeChanged) applySize();
    target.render(frame);
    frame.push = null;
    if (!firstFrameDone) {
      firstFrameDone = true;
      options.onFirstFrame();
    }
  }

  function advance(step: number): void {
    frame.time += step;
    frame.step = step;

    for (let left = step; left > 0; left -= SPRING_STEP_SECONDS) {
      const part = Math.min(left, SPRING_STEP_SECONDS);
      stepSpring(lookX, pointerGoal.x, LOOK_STIFFNESS, LOOK_DAMPING_RATIO, part);
      stepSpring(lookY, pointerGoal.y, LOOK_STIFFNESS, LOOK_DAMPING_RATIO, part);
      stepSpring(knockYaw, 0, KNOCK_STIFFNESS, KNOCK_DAMPING_RATIO, part);
      stepSpring(knockPitch, 0, KNOCK_STIFFNESS, KNOCK_DAMPING_RATIO, part);
      stepSpring(recoil, 0, KNOCK_STIFFNESS, KNOCK_DAMPING_RATIO, part);
      stepSpring(split, 0, KNOCK_STIFFNESS, KNOCK_DAMPING_RATIO, part);
      stepSpring(pose, poseGoal, POSE_STIFFNESS, POSE_DAMPING_RATIO, part);
    }
    frame.forward = pose.value;
    poseMoving =
      Math.abs(poseGoal - pose.value) > POSE_SETTLED || Math.abs(pose.velocity) > POSE_SETTLED;

    const layerShare = easeShare(step, LAYER_EASE_SECONDS);
    frame.pointerX += (pointerGoal.x - frame.pointerX) * layerShare;
    frame.pointerY += (pointerGoal.y - frame.pointerY) * layerShare;
    frame.shift += (shiftGoal - frame.shift) * easeShare(step, SCROLL_EASE_SECONDS);

    const { time } = frame;
    frame.yaw =
      lookX.value * POINTER_YAW + Math.sin(time * DRIFT_YAW_RATE) * DRIFT_YAW + knockYaw.value;
    frame.pitch =
      -lookY.value * POINTER_PITCH +
      Math.sin(time * DRIFT_PITCH_RATE) * DRIFT_PITCH +
      knockPitch.value;
    frame.roll = -lookX.value * POINTER_ROLL;
    frame.lift = Math.sin(time * DRIFT_LIFT_RATE) * DRIFT_LIFT;
    frame.recoil = recoil.value;
    frame.split = split.value;

    waveAge = Math.min(WAVE_SECONDS, waveAge + step);
    const waveSpent = waveAge / WAVE_SECONDS;
    // fades over the last stretch
    frame.wave = {
      origin: waveOrigin,
      radius: waveAge * WAVE_SPEED,
      strength: wavePower * (1 - waveSpent * waveSpent),
    };

    frame.flare += (flareGoal - frame.flare) * easeShare(step, FLARE_RISE_SECONDS);
    flareGoal *= 1 - easeShare(step, FLARE_FADE_SECONDS);
    frame.push = pendingPush;
    pendingPush = null;
  }

  function tick(now: number): void {
    handle = window.requestAnimationFrame(tick);
    const elapsed = now - lastTime;
    // pose change keeps full frame rate
    if (now > activeUntil && !poseMoving && elapsed < IDLE_FRAME_MS - FRAME_SLACK_MS) return;
    lastTime = now;
    advance(Math.min(MAX_STEP_SECONDS, Math.max(0, elapsed / 1000)));
    draw();
  }

  function start(): void {
    if (handle !== 0 || document.visibilityState !== "visible") return;
    lastTime = performance.now();
    handle = window.requestAnimationFrame(tick);
  }

  function stop(): void {
    if (handle !== 0) window.cancelAnimationFrame(handle);
    handle = 0;
  }

  // full frame rate for a while
  function wake(): void {
    activeUntil = performance.now() + ACTIVE_HOLD_MS;
  }

  function onPointerMove(event: PointerEvent): void {
    // touch has no resting pointer
    if (!finePointer.matches || event.pointerType === "touch") return;
    pointerGoal.x = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    pointerGoal.y = 1 - (event.clientY / Math.max(1, window.innerHeight)) * 2;
    wake();
  }

  function releasePointer(): void {
    pointerGoal.x = 0;
    pointerGoal.y = 0;
    wake();
  }

  function onPointerOut(event: PointerEvent): void {
    // null when leaving the window
    if (event.relatedTarget === null) releasePointer();
  }

  function onPointerKindChange(): void {
    if (!finePointer.matches) releasePointer();
  }

  function onPointerDown(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0) return;
    const { hit, origin } = target.pick(event.clientX, event.clientY);
    const power = (hit ? HIT_POWER : MISS_POWER) * (calm ? CALM_FACTOR : 1);

    if (waveAge >= WAVE_MIN_GAP_SECONDS) {
      waveOrigin = origin;
      wavePower = power;
      waveAge = 0;
    }
    // struck side goes back
    knockYaw.velocity = clamp(knockYaw.velocity + origin[0] * KNOCK_TURN * power, MAX_TURN_SPEED);
    knockPitch.velocity = clamp(
      knockPitch.velocity - origin[1] * KNOCK_TURN * power,
      MAX_TURN_SPEED,
    );
    recoil.velocity = clamp(recoil.velocity + KNOCK_RECOIL * power, MAX_RECOIL_SPEED);
    split.velocity = clamp(split.velocity + KNOCK_SPLIT * power, MAX_SPLIT_SPEED);
    flareGoal = Math.max(flareGoal, power);
    pendingPush = {
      x: (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1,
      y: 1 - (event.clientY / Math.max(1, window.innerHeight)) * 2,
      strength: power,
    };
    wake();
  }

  function onScroll(): void {
    shiftGoal = scrollShift();
    wake();
  }

  function onResize(): void {
    sizeChanged = true;
    if (options.still) {
      draw();
      return;
    }
    shiftGoal = scrollShift();
    wake();
  }

  // dpr change may not fire resize
  function watchResolution(): void {
    resolutionQuery?.removeEventListener("change", onResolutionChange);
    resolutionQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    resolutionQuery.addEventListener("change", onResolutionChange);
  }

  function onResolutionChange(): void {
    watchResolution();
    onResize();
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === "visible") start();
    else stop();
  }

  const passive = { passive: true };
  window.addEventListener("resize", onResize, passive);
  watchResolution();
  if (options.still) {
    draw();
  } else {
    window.addEventListener("pointermove", onPointerMove, passive);
    window.addEventListener("pointerout", onPointerOut, passive);
    window.addEventListener("pointerdown", onPointerDown, passive);
    window.addEventListener("scroll", onScroll, passive);
    document.addEventListener("visibilitychange", onVisibilityChange);
    finePointer.addEventListener("change", onPointerKindChange);
    // at once, so the still cross-fade can begin
    draw();
    start();
  }

  return {
    setCalm(next) {
      calm = next;
    },
    setForward(next, immediate = false) {
      poseGoal = next ? 1 : 0;
      if (immediate || options.still) {
        pose.value = poseGoal;
        pose.velocity = 0;
        frame.forward = poseGoal;
      }
      if (options.still) draw();
      else wake();
    },
    dispose() {
      stop();
      window.removeEventListener("resize", onResize);
      resolutionQuery?.removeEventListener("change", onResolutionChange);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerout", onPointerOut);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      finePointer.removeEventListener("change", onPointerKindChange);
    },
  };
}
