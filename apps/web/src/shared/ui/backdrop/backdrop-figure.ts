import {
  BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  ShaderChunk,
  Vector2,
  Vector3,
} from "three";
import type { BufferGeometry, Color, Texture } from "three";
import { displaceSurface } from "./backdrop-relief";
import {
  FORWARD_YAW,
  REST_HAZE,
  REST_OPACITY,
  REST_PITCH,
  REST_ROLL,
  REST_SCALE,
  REST_YAW,
  type BackdropFrame,
} from "./backdrop-view";

export interface BackdropFigure {
  // add this to the scene
  readonly group: Group;
  // for ray casts
  readonly mesh: Mesh;
  update(frame: BackdropFrame): void;
  dispose(): void;
}

export interface FigureOptions {
  geometry: BufferGeometry;
  normalMap: Texture;
  // white is high, tiled with normal map
  heightMap: Texture;
  // white is rough, tiled with normal map
  roughnessMap: Texture;
  // black is occluded, tiled with normal map
  occlusionMap: Texture;
  maxAnisotropy: number;
  stone: Color;
  // click-lit cubes
  glow: Color;
  // fog between viewer and figure
  haze: Color;
}

// model units per tile
const NORMAL_TILE_SIZE = 0.62;
const NORMAL_STRENGTH = 1.0;
// parallax shift, share of a tile
const RELIEF_DEPTH = 0.045;
// stops grazing facets smearing
const RELIEF_MIN_FACING = 0.4;
// real displacement, so edges and grazing faces are rough; model units, black to white
const DISPLACE_DEPTH = 0.04;
// model units, about 58k triangles
const DISPLACE_EDGE = 0.02;
// model units, the model's bevels are narrower
const DISPLACE_MERGE = 0.01;
// factor of stone colour
const CREVICE_SHADE = 0.5;
const RIDGE_SHADE = 1.15;
// roughness map black and white, glints stay small
const ROUGHNESS_MIN = 0.25;
const ROUGHNESS_MAX = 1.0;
// occlusion share on fill light
const OCCLUSION_STRENGTH = 1.0;
// and on key light, which reaches some crevices
const OCCLUSION_DIRECT = 0.8;
// fog share, lifts shadows like haze
const HAZE = 0.2;
const ANISOTROPY = 4;
// model y
const FADE_TOP = 0.05;
const FADE_BOTTOM = -1.05;
const FADE_FLOOR = 0.16;
// model units, figure is 2 high
const CELL_SIZE = 0.1;
// ragged front, not a sphere
const CELL_STAGGER = 0.9;
// fade to a third, model units
const CELL_FADE = 0.15;
// per side of the border
const CELL_LINE_PIXELS = 0.5;
const CELL_LINE_GLOW = 0.1;
const CELL_FILL_GLOW = 0.005;
// extra relief in lit cube, 1 doubles
const CELL_RELIEF = 0.8;
// rounding for welding corners
const WELD_PRECISION = 1000;

const VERTEX_PARS = /* glsl */ `
attribute float aHalf;
uniform float uSplit;
varying vec3 vFigurePosition;
`;

const VERTEX_MOVE = /* glsl */ `
vFigurePosition = position;
transformed.y += aHalf * uSplit;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform sampler2D uHeightMap;
uniform sampler2D uRoughnessMap;
uniform sampler2D uOcclusionMap;
uniform vec3 uWaveColour;
uniform vec3 uHaze;
uniform vec3 uWaveOrigin;
uniform float uWaveRadius;
uniform float uWaveStrength;
// 0 landing, 1 working pages
uniform float uRecede;
varying vec3 vFigurePosition;

float backdropHash(vec3 cell) {
  return fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

// one value per cube, wave advances in steps
float backdropCell(vec3 point) {
  vec3 cell = floor(point / ${CELL_SIZE.toFixed(3)});
  float chance = backdropHash(cell);
  float reach = distance((cell + 0.5) * ${CELL_SIZE.toFixed(3)}, uWaveOrigin)
    + (chance - 0.5) * ${(CELL_SIZE * CELL_STAGGER).toFixed(4)};
  float behind = uWaveRadius - reach;
  return uWaveStrength * step(0.0, behind) * exp(-behind / ${CELL_FADE.toFixed(3)}) * (0.55 + 0.45 * chance);
}

// 1 on grid lines, even screen width
float backdropGrid(vec3 point) {
  vec3 grid = point / ${CELL_SIZE.toFixed(3)};
  vec3 pixels = (0.5 - abs(fract(grid) - 0.5)) / max(fwidth(grid), vec3(1e-5));
  float nearest = min(pixels.x, min(pixels.y, pixels.z));
  return 1.0 - smoothstep(${CELL_LINE_PIXELS.toFixed(2)} - 0.5, ${CELL_LINE_PIXELS.toFixed(2)} + 0.5, nearest);
}
`;

// replaces normal map lookup: parallax, crevice shading, roughness
const FRAGMENT_RELIEF = /* glsl */ `
vec3 reliefView = normalize(vViewPosition);
vec3 reliefTangentView = vec3(dot(reliefView, tbn[0]), dot(reliefView, tbn[1]), dot(reliefView, tbn[2]));
vec2 reliefSlide = reliefTangentView.xy / max(reliefTangentView.z, ${RELIEF_MIN_FACING.toFixed(3)});
float reliefHeight = texture2D(uHeightMap, vNormalMapUv).r;
vec2 reliefUv = vNormalMapUv + reliefSlide * (reliefHeight - 0.5) * ${RELIEF_DEPTH.toFixed(3)};
reliefHeight = texture2D(uHeightMap, reliefUv).r;
diffuseColor.rgb *= mix(${CREVICE_SHADE.toFixed(3)}, ${RIDGE_SHADE.toFixed(3)}, smoothstep(0.2, 0.8, reliefHeight));
roughnessFactor = mix(${ROUGHNESS_MIN.toFixed(3)}, ${ROUGHNESS_MAX.toFixed(3)}, texture2D(uRoughnessMap, reliefUv).r);
float reliefOcclusion = mix(1.0, texture2D(uOcclusionMap, reliefUv).r, ${OCCLUSION_STRENGTH.toFixed(3)});
vec3 mapN = texture2D(normalMap, reliefUv).xyz * 2.0 - 1.0;
`;

// after lighting, before haze
const FRAGMENT_OCCLUSION = /* glsl */ `
float reliefDirect = mix(1.0, reliefOcclusion, ${OCCLUSION_DIRECT.toFixed(3)});
reflectedLight.indirectDiffuse *= reliefOcclusion;
reflectedLight.directDiffuse *= reliefDirect;
reflectedLight.directSpecular *= reliefDirect;
`;

const FRAGMENT_GLOW = /* glsl */ `
totalEmissiveRadiance += uWaveColour * backdropCell(vFigurePosition)
  * (${CELL_FILL_GLOW.toFixed(3)} + ${CELL_LINE_GLOW.toFixed(3)} * backdropGrid(vFigurePosition));
`;

const FRAGMENT_FADE = /* glsl */ `
outgoingLight = mix(outgoingLight, uHaze, mix(${HAZE.toFixed(3)}, ${REST_HAZE.toFixed(3)}, uRecede));
diffuseColor.a *= mix(1.0, ${REST_OPACITY.toFixed(3)}, uRecede);
diffuseColor.a *= mix(${FADE_FLOOR.toFixed(3)}, 1.0, smoothstep(${FADE_BOTTOM.toFixed(3)}, ${FADE_TOP.toFixed(3)}, vFigurePosition.y));
`;

// 1 upper, -1 lower, 0 if not two pieces
function markHalves(geometry: BufferGeometry): void {
  const positions = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const count = positions.count;
  const halves = new Float32Array(count);
  geometry.setAttribute("aHalf", new BufferAttribute(halves, 1));
  if (index === null) return;

  // hard edges duplicate vertices, so weld
  const welded = new Map<string, number>();
  const cornerOf = new Int32Array(count);
  for (let vertex = 0; vertex < count; vertex += 1) {
    const key = [positions.getX(vertex), positions.getY(vertex), positions.getZ(vertex)]
      .map((value) => Math.round(value * WELD_PRECISION))
      .join(",");
    const known = welded.get(key);
    const corner = known ?? welded.size;
    if (known === undefined) welded.set(key, corner);
    cornerOf[vertex] = corner;
  }

  const parent = Int32Array.from({ length: welded.size }, (_, corner) => corner);
  const rootOf = (corner: number): number => {
    let root = corner;
    while (parent[root] !== root) root = parent[root] ?? root;
    parent[corner] = root;
    return root;
  };
  for (let offset = 0; offset < index.count; offset += 3) {
    const first = rootOf(cornerOf[index.getX(offset)] ?? 0);
    parent[rootOf(cornerOf[index.getX(offset + 1)] ?? 0)] = first;
    parent[rootOf(cornerOf[index.getX(offset + 2)] ?? 0)] = first;
  }

  const pieces = new Map<number, { sumY: number; count: number }>();
  for (let vertex = 0; vertex < count; vertex += 1) {
    const root = rootOf(cornerOf[vertex] ?? 0);
    const piece = pieces.get(root) ?? { sumY: 0, count: 0 };
    piece.sumY += positions.getY(vertex);
    piece.count += 1;
    pieces.set(root, piece);
  }
  if (pieces.size !== 2) return;

  const [first, second] = [...pieces.entries()].map(([root, piece]) => ({
    root,
    centreY: piece.sumY / piece.count,
  }));
  if (first === undefined || second === undefined) return;
  const upperRoot = first.centreY > second.centreY ? first.root : second.root;
  for (let vertex = 0; vertex < count; vertex += 1) {
    halves[vertex] = rootOf(cornerOf[vertex] ?? 0) === upperRoot ? 1 : -1;
  }
}

export function createFigure(options: FigureOptions): BackdropFigure {
  const { normalMap, heightMap, roughnessMap, occlusionMap } = options;
  // own copy, the source model stays with the caller
  const geometry = displaceSurface(options.geometry, heightMap, {
    tileSize: NORMAL_TILE_SIZE,
    depth: DISPLACE_DEPTH,
    edgeLength: DISPLACE_EDGE,
    mergeDistance: DISPLACE_MERGE,
  });
  markHalves(geometry);

  for (const map of [normalMap, heightMap, roughnessMap, occlusionMap]) {
    map.wrapS = RepeatWrapping;
    map.wrapT = RepeatWrapping;
    map.anisotropy = Math.min(ANISOTROPY, options.maxAnisotropy);
  }
  // other maps reuse normal map uvs
  normalMap.repeat.set(1 / NORMAL_TILE_SIZE, 1 / NORMAL_TILE_SIZE);

  const waveOrigin = new Vector3();
  const uniforms = {
    uWaveOrigin: { value: waveOrigin },
    uWaveRadius: { value: 0 },
    uWaveStrength: { value: 0 },
    uWaveColour: { value: options.glow },
    uHaze: { value: options.haze },
    uSplit: { value: 0 },
    uRecede: { value: 0 },
    uHeightMap: { value: heightMap },
    uRoughnessMap: { value: roughnessMap },
    uOcclusionMap: { value: occlusionMap },
  };

  const material = new MeshStandardMaterial({
    color: options.stone,
    // roughness set per pixel in shader
    roughness: 1,
    metalness: 0,
    normalMap,
    normalScale: new Vector2(NORMAL_STRENGTH, NORMAL_STRENGTH),
    // fog shows through the bottom fade
    transparent: true,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_MOVE}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace(
        "#include <normal_fragment_maps>",
        ShaderChunk.normal_fragment_maps
          .replace(
            "vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;",
            FRAGMENT_RELIEF,
          )
          .replace(
            "mapN.xy *= normalScale;",
            `mapN.xy *= normalScale * (1.0 + backdropCell(vFigurePosition) * ${CELL_RELIEF.toFixed(3)});`,
          ),
      )
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>\n${FRAGMENT_OCCLUSION}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\n${FRAGMENT_GLOW}`,
      )
      .replace("#include <opaque_fragment>", `${FRAGMENT_FADE}\n#include <opaque_fragment>`);
  };

  const mesh = new Mesh(geometry, material);
  const group = new Group();
  group.rotation.order = "YXZ";
  group.add(mesh);

  return {
    group,
    mesh,
    update(frame) {
      group.rotation.set(
        REST_PITCH + frame.pitch,
        REST_YAW + frame.forward * FORWARD_YAW + frame.yaw,
        REST_ROLL + frame.roll,
      );
      group.position.set(0, frame.lift, -frame.recoil);
      // grows and sinks into the fog away from landing
      const recede = 1 - frame.forward;
      group.scale.setScalar(1 + recede * (REST_SCALE - 1));
      uniforms.uRecede.value = recede;
      waveOrigin.set(...frame.wave.origin);
      uniforms.uWaveRadius.value = frame.wave.radius;
      uniforms.uWaveStrength.value = frame.wave.strength;
      uniforms.uSplit.value = frame.split;
    },
    dispose() {
      material.dispose();
      geometry.dispose();
    },
  };
}
