import {
  Color,
  Mesh,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import type { BufferGeometry, Material } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import modelUrl from "@/assets/models/ethereum.glb?url";
import heightMapUrl from "@/assets/models/rock-height.webp";
import normalMapUrl from "@/assets/models/rock-normal.webp";
import occlusionMapUrl from "@/assets/models/rock-occlusion.webp";
import roughnessMapUrl from "@/assets/models/rock-roughness.webp";
import { createAtmosphere } from "./backdrop-atmosphere";
import { createDust } from "./backdrop-dust";
import { createFigure } from "./backdrop-figure";
import { createLights } from "./backdrop-lights";
import {
  FIELD_OF_VIEW,
  FIGURE_CENTRE_Y,
  FIGURE_HEIGHT,
  FIGURE_WIDTH,
  FORWARD_SHIFT,
  figureHeightShare,
  type BackdropFrame,
  type FigurePoint,
} from "./backdrop-view";

// read from design tokens at runtime
export interface BackdropColours {
  figure: string;
  keyLight: string;
  // click wave ring
  waveLight: string;
  // cool, shadow side
  rimLight: string;
  // dark corners to haze near light
  fogDark: string;
  fogMid: string;
  fogLight: string;
}

// css pixels
export interface BackdropViewport {
  width: number;
  height: number;
  // already capped by caller
  pixelRatio: number;
  // covered by page chrome
  leftInset: number;
}

export interface BackdropPick {
  hit: boolean;
  // wave start, on or beside figure
  origin: FigurePoint;
}

export interface BackdropScene {
  render(frame: BackdropFrame): void;
  resize(viewport: BackdropViewport): void;
  // viewport coordinates
  pick(clientX: number, clientY: number): BackdropPick;
  dispose(): void;
}

export interface BackdropSceneOptions {
  colours: BackdropColours;
  // caller falls back to the still
  onContextLost?: () => void;
  // still images only: readable buffer, no grain, no shift
  still?: boolean;
}

// camera depth around centre, model units
const DEPTH_RANGE = 3;
// so a side wave still arrives in time
const MISS_ORIGIN_LIMIT = 1.25;

export async function createBackdropScene(
  canvas: HTMLCanvasElement,
  options: BackdropSceneOptions,
): Promise<BackdropScene> {
  const textures = new TextureLoader();
  const [gltf, normalMap, heightMap, roughnessMap, occlusionMap] = await Promise.all([
    new GLTFLoader().loadAsync(modelUrl),
    textures.loadAsync(normalMapUrl),
    textures.loadAsync(heightMapUrl),
    textures.loadAsync(roughnessMapUrl),
    textures.loadAsync(occlusionMapUrl),
  ]);
  const disposeMaps = (): void => {
    normalMap.dispose();
    heightMap.dispose();
    roughnessMap.dispose();
    occlusionMap.dispose();
  };

  // free the loader's unused default material
  let geometry: BufferGeometry | undefined;
  gltf.scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    geometry ??= object.geometry as BufferGeometry;
    for (const material of [object.material as Material | Material[]].flat()) material.dispose();
  });
  if (geometry === undefined) {
    disposeMaps();
    throw new Error("The backdrop model contains no mesh.");
  }
  const figureGeometry = geometry;

  let renderer: WebGLRenderer;
  try {
    // throws without webgl, caller keeps the still
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "low-power",
      preserveDrawingBuffer: options.still ?? false,
    });
  } catch (error) {
    figureGeometry.dispose();
    disposeMaps();
    throw error;
  }

  const handleContextLost = (event: Event): void => {
    event.preventDefault();
    options.onContextLost?.();
  };
  canvas.addEventListener("webglcontextlost", handleContextLost);

  const { colours } = options;
  const atmosphere = createAtmosphere(
    {
      dark: new Color(colours.fogDark),
      mid: new Color(colours.fogMid),
      light: new Color(colours.fogLight),
    },
    !options.still,
  );
  const figure = createFigure({
    geometry: figureGeometry,
    normalMap,
    heightMap,
    roughnessMap,
    occlusionMap,
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    stone: new Color(colours.figure),
    glow: new Color(colours.waveLight),
    haze: new Color(colours.fogMid),
  });
  const lights = createLights({
    key: new Color(colours.keyLight),
    rim: new Color(colours.rimLight),
    fog: new Color(colours.fogMid),
  });
  const dust = createDust(new Color(colours.fogLight));

  // dust last, depth-tested against figure
  atmosphere.mesh.renderOrder = 0;
  figure.mesh.renderOrder = 1;
  dust.mesh.renderOrder = 2;
  const scene = new Scene();
  scene.add(atmosphere.mesh, figure.group, dust.mesh, ...lights.objects);

  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 10);
  const halfFieldOfView = ((FIELD_OF_VIEW / 2) * Math.PI) / 180;
  let viewport: BackdropViewport = { width: 1, height: 1, pixelRatio: 1, leftInset: 0 };

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const point = new Vector3();
  const figurePlane = new Plane(new Vector3(0, 0, 1), 0);

  return {
    render(frame) {
      const { width, height, leftInset } = viewport;
      const aspect = width / height;
      atmosphere.update(frame, aspect);
      figure.update(frame);
      lights.update(frame);
      dust.update(frame, aspect);
      // forward shift capped by free room
      const figureWidth = (figureHeightShare(aspect) * height * FIGURE_WIDTH) / FIGURE_HEIGHT;
      const room = Math.max(0, (width - leftInset - figureWidth) / 2);
      // page shifts the still itself, same rule
      const side = options.still ? 0 : frame.forward * Math.min(FORWARD_SHIFT * width, room);
      // view offset keeps perspective, still lines up
      camera.setViewOffset(
        width,
        height,
        -leftInset / 2 - side,
        (0.5 - FIGURE_CENTRE_Y + frame.shift) * height,
        width,
        height,
      );
      renderer.render(scene, camera);
    },
    resize(next) {
      viewport = { ...next, width: Math.max(1, next.width), height: Math.max(1, next.height) };
      renderer.setPixelRatio(viewport.pixelRatio);
      renderer.setSize(viewport.width, viewport.height, false);
      // figure fills its height share
      const aspect = viewport.width / viewport.height;
      const distance = FIGURE_HEIGHT / 2 / (figureHeightShare(aspect) * Math.tan(halfFieldOfView));
      camera.aspect = aspect;
      camera.near = Math.max(0.1, distance - DEPTH_RANGE);
      camera.far = distance + DEPTH_RANGE;
      camera.position.set(0, 0, distance);
      camera.updateProjectionMatrix();
    },
    pick(clientX, clientY) {
      const bounds = canvas.getBoundingClientRect();
      pointer.set(
        ((clientX - bounds.left) / Math.max(1, bounds.width)) * 2 - 1,
        1 - ((clientY - bounds.top) / Math.max(1, bounds.height)) * 2,
      );
      raycaster.setFromCamera(pointer, camera);
      const struck = raycaster.intersectObject(figure.mesh, false)[0];
      if (struck !== undefined) {
        figure.mesh.worldToLocal(point.copy(struck.point));
        return { hit: true, origin: [point.x, point.y, point.z] };
      }
      // miss: wave comes from clicked side
      if (raycaster.ray.intersectPlane(figurePlane, point) === null)
        return { hit: false, origin: [0, 0, 0] };
      figure.mesh.worldToLocal(point).clampLength(0, MISS_ORIGIN_LIMIT);
      return { hit: false, origin: [point.x, point.y, point.z] };
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      atmosphere.dispose();
      figure.dispose();
      lights.dispose();
      dust.dispose();
      figureGeometry.dispose();
      disposeMaps();
      // free gpu context now, not on gc
      const lost = renderer.getContext().isContextLost();
      renderer.dispose();
      if (!lost) renderer.forceContextLoss();
    },
  };
}
