import {
  AdditiveBlending,
  BufferAttribute,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
} from "three";
import type { Color } from "three";
import type { BackdropFrame } from "./backdrop-view";

export interface BackdropDust {
  readonly mesh: Mesh;
  update(frame: BackdropFrame, aspect: number): void;
  dispose(): void;
}

const COUNT = 22;
// screen heights
const RADIUS_FAR = 0.035;
const RADIUS_NEAR = 0.2;
const ALPHA_FAR = 0.1;
const ALPHA_NEAR = 0.045;
// screen heights per second
const SPEED_FAR = 0.004;
const SPEED_NEAR = 0.014;
// nearest disc, screen heights
const POINTER_PARALLAX = 0.14;
const SCROLL_PARALLAX = 2.2;
// nearer discs draw in front of figure
const FRONT_DEPTH = 0.62;
// screen heights
const PUSH_REACH = 1.3;
const PUSH_SPEED = 0.34;
const PUSH_FADE_SECONDS = 0.55;
// behind and in front of everything
const CLIP_BEHIND = 0.9999;
const CLIP_IN_FRONT = -0.9999;

const VERTEX_SHADER = /* glsl */ `
attribute vec3 aCentre;
attribute vec3 aLook;
uniform float uAspect;
varying vec2 vCorner;
varying float vAlpha;

void main() {
  vCorner = position.xy;
  vAlpha = aLook.y;
  vec2 centre = aCentre.xy + position.xy * aLook.x;
  gl_Position = vec4(centre.x / uAspect, centre.y, aCentre.z, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColour;
varying vec2 vCorner;
varying float vAlpha;

void main() {
  float r = length(vCorner);
  // bokeh disc, soft rim
  float disc = (1.0 - smoothstep(0.45, 1.0, r)) * (0.8 + 0.2 * r);
  // already display values, no conversion
  gl_FragColor = vec4(uColour * disc * vAlpha, 1.0);
}
`;

interface Mote {
  x: number;
  y: number;
  // 0 far to 1 near
  depth: number;
  radius: number;
  driftX: number;
  driftY: number;
  pushX: number;
  pushY: number;
  // sideways sway
  phase: number;
}

// same layout every visit and in the still
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const lerp = (from: number, to: number, share: number): number => from + (to - from) * share;

function wrap(value: number, limit: number): number {
  const span = limit * 2;
  return ((((value + limit) % span) + span) % span) - limit;
}

function createMotes(): Mote[] {
  const random = seeded(7);
  const motes: Mote[] = [];
  for (let index = 0; index < COUNT; index += 1) {
    // mostly far and small
    const depth = random() ** 2;
    const heading = random() * Math.PI * 2;
    const speed = lerp(SPEED_FAR, SPEED_NEAR, depth) * (0.6 + 0.8 * random());
    motes.push({
      // x stretched to window in update()
      x: random() * 2 - 1,
      y: random() * 2 - 1,
      depth,
      radius: lerp(RADIUS_FAR, RADIUS_NEAR, depth) * (0.7 + 0.6 * random()),
      driftX: Math.cos(heading) * speed,
      // sinks more often than it rises
      driftY: Math.sin(heading) * speed - speed * 0.3,
      pushX: 0,
      pushY: 0,
      phase: random() * Math.PI * 2,
    });
  }
  return motes;
}

export function createDust(colour: Color): BackdropDust {
  const motes = createMotes();

  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = COUNT;

  const centres = new InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
  centres.setUsage(DynamicDrawUsage);
  const looks = new InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
  motes.forEach((mote, index) => {
    looks.setXYZ(index, mote.radius, lerp(ALPHA_FAR, ALPHA_NEAR, mote.depth), 0);
  });
  geometry.setAttribute("aCentre", centres);
  geometry.setAttribute("aLook", looks);

  const uniforms = {
    uColour: { value: colour.clone().convertLinearToSRGB() },
    uAspect: { value: 1 },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    blending: AdditiveBlending,
    transparent: true,
    // depth-tested against figure, never occludes
    depthWrite: false,
  });

  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;

  return {
    mesh,
    update(frame, aspect) {
      uniforms.uAspect.value = aspect;
      const push = frame.push;
      const pushFade = Math.exp(-frame.step / PUSH_FADE_SECONDS);

      motes.forEach((mote, index) => {
        // room for largest disc offscreen
        const limitX = aspect + RADIUS_NEAR * 1.5;
        const limitY = 1 + RADIUS_NEAR * 1.5;
        const fieldX = mote.x * limitX;

        if (push !== null) {
          const awayX = fieldX - push.x * aspect;
          const awayY = mote.y * limitY - push.y;
          const distance = Math.hypot(awayX, awayY);
          const reach = Math.max(0, 1 - distance / PUSH_REACH);
          // near dust reacts more
          const speed =
            (PUSH_SPEED * push.strength * reach * reach * (0.4 + 0.6 * mote.depth)) /
            Math.max(distance, 0.05);
          mote.pushX += awayX * speed;
          mote.pushY += awayY * speed;
        }

        mote.x = wrap(mote.x + ((mote.driftX + mote.pushX) * frame.step) / limitX, 1);
        mote.y = wrap(mote.y + ((mote.driftY + mote.pushY) * frame.step) / limitY, 1);
        mote.pushX *= pushFade;
        mote.pushY *= pushFade;

        const sway = Math.sin(frame.time * 0.11 + mote.phase) * 0.02 * (0.3 + mote.depth);
        centres.setXYZ(
          index,
          mote.x * limitX + sway - frame.pointerX * POINTER_PARALLAX * mote.depth,
          mote.y * limitY -
            frame.pointerY * POINTER_PARALLAX * mote.depth +
            frame.shift * SCROLL_PARALLAX * mote.depth,
          mote.depth > FRONT_DEPTH ? CLIP_IN_FRONT : CLIP_BEHIND,
        );
      });
      centres.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
