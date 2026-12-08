import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector2 } from "three";
import type { Color } from "three";
import type { BackdropFrame } from "./backdrop-view";

export interface AtmosphereColours {
  // far corners
  dark: Color;
  // body of the fog
  mid: Color;
  // haze nearest the light
  light: Color;
}

export interface BackdropAtmosphere {
  readonly mesh: Mesh;
  update(frame: BackdropFrame, aspect: number): void;
  dispose(): void;
}

// screen heights, farthest layer moves least
const HAZE_PARALLAX = 0.035;
// just enough to break 8-bit banding
const GRAIN = 0.014;
// share of key light flare on the haze
const FLARE_GAIN = 0.1;

const VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = position.xy * 0.5 + 0.5;
  // far plane, everything draws over it
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uDark;
uniform vec3 uMid;
uniform vec3 uLight;
uniform vec2 uOffset;
uniform float uAspect;
uniform float uTime;
uniform float uGrain;
uniform float uFlare;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float valueNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  // in screen heights, keeps proportions
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec2 lit = p - uOffset;

  // base gradient, lighter toward top right
  float along = dot(vUv - 0.5, normalize(vec2(0.34, 0.94)));
  vec3 colour = mix(uDark * 0.7, uMid, smoothstep(-0.46, 0.44, along));
  colour = mix(colour, uLight, 0.3 * smoothstep(0.2, 0.7, along));

  // fog scatter around key light
  vec2 toLight = lit - vec2(0.5 * uAspect + 0.08, 0.58);
  float scatter = exp(-dot(toLight, toLight) * 1.7);
  colour += uLight * scatter * (1.25 + uFlare);

  // left edge haze
  colour += uMid * 0.14 * smoothstep(0.35, 1.0, -p.x / (0.5 * uAspect));

  // halo keeps the silhouette readable
  float halo = exp(-dot(lit * vec2(1.25, 0.8), lit * vec2(1.25, 0.8)) * 3.2);
  colour += uMid * halo * 0.13;

  // slow haze, two noise octaves
  vec2 drift = lit * 1.35 + vec2(uTime * 0.012, -uTime * 0.007);
  float haze = valueNoise(drift) * 0.65 + valueNoise(drift * 2.3 + 7.1) * 0.35;
  colour *= 0.86 + 0.28 * haze;

  float edge = length((vUv - 0.5) * vec2(1.05, 1.0));
  colour *= 1.0 - 0.16 * smoothstep(0.4, 0.9, edge);

  gl_FragColor = vec4(colour, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * uGrain;
}
`;

// no grain for the still, noise costs bytes
export function createAtmosphere(colours: AtmosphereColours, grain: boolean): BackdropAtmosphere {
  // one triangle covers clip space
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
  );

  const offset = new Vector2();
  const uniforms = {
    uDark: { value: colours.dark },
    uMid: { value: colours.mid },
    uLight: { value: colours.light },
    uOffset: { value: offset },
    uAspect: { value: 1 },
    uTime: { value: 0 },
    uGrain: { value: grain ? GRAIN : 0 },
    uFlare: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
  });

  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;

  return {
    mesh,
    update(frame, aspect) {
      offset.set(
        frame.pointerX * HAZE_PARALLAX,
        frame.pointerY * HAZE_PARALLAX - frame.shift * 0.5,
      );
      uniforms.uAspect.value = aspect;
      uniforms.uTime.value = frame.time;
      uniforms.uFlare.value = frame.flare * FLARE_GAIN;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
