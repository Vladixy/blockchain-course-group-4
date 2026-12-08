import { BufferAttribute, BufferGeometry } from "three";
import type { Texture } from "three";

export interface ReliefOptions {
  // model units per height map tile
  tileSize: number;
  // model units, height map black to white
  depth: number;
  // model units, longest edge after refining
  edgeLength: number;
  // model units, bevel corners closer than this become one
  mergeDistance: number;
}

// pixels per tile, blurred to the mesh spacing
const SAMPLE_SIZE = 48;
// sharpens the blend between projections at edges
const PROJECTION_SHARPNESS = 8;
// each pass halves the longest edges
const MAX_PASSES = 32;
// per triangle: three point ids, then its face
const TRIANGLE = 4;
// point ids stay below this in edge keys
const ID_RANGE = 2 ** 26;

interface HeightField {
  sample(u: number, v: number): number;
  mean: number;
}

// flat face of the sharpened model
interface Face {
  normal: [number, number, number];
  // box projection axis, as in the model's uvs
  axis: number;
}

// small blurred copy: geometry carries the broad shapes, normal map the fine ones
function readHeightField(heightMap: Texture): HeightField {
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_SIZE;
  canvas.height = SAMPLE_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (context === null) throw new Error("No 2D canvas for the relief height map.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(heightMap.image as CanvasImageSource, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
  const heights = new Float32Array(SAMPLE_SIZE * SAMPLE_SIZE);
  let sum = 0;
  for (let i = 0; i < heights.length; i += 1) {
    const height = (pixels[i * 4] ?? 0) / 255;
    heights[i] = height;
    sum += height;
  }
  const wrap = (value: number): number => ((value % SAMPLE_SIZE) + SAMPLE_SIZE) % SAMPLE_SIZE;
  const at = (x: number, y: number): number => heights[wrap(y) * SAMPLE_SIZE + wrap(x)] ?? 0;
  return {
    mean: sum / heights.length,
    // bilinear, wrapping; textures are flipped, so v runs up
    sample(u, v) {
      const x = u * SAMPLE_SIZE - 0.5;
      const y = (1 - v) * SAMPLE_SIZE - 0.5;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
      const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
      return top * (1 - fy) + bottom * fy;
    },
  };
}

// box projection: y stays vertical for x and z
function projectUv(axis: number, x: number, y: number, z: number): [number, number] {
  if (axis === 0) return [z, y];
  if (axis === 1) return [x, z];
  return [x, y];
}

class Points {
  values: number[] = [];

  get count(): number {
    return this.values.length / 3;
  }

  add(x: number, y: number, z: number): number {
    this.values.push(x, y, z);
    return this.count - 1;
  }

  get(id: number, axis: number): number {
    return this.values[id * 3 + axis] ?? 0;
  }

  move(id: number, axis: number, by: number): void {
    this.values[id * 3 + axis] = this.get(id, axis) + by;
  }

  distanceSquared(a: number, b: number): number {
    let sum = 0;
    for (let axis = 0; axis < 3; axis += 1) sum += (this.get(a, axis) - this.get(b, axis)) ** 2;
    return sum;
  }

  // unnormalised normal of triangle a b c
  cross(a: number, b: number, c: number): [number, number, number] {
    const [ax, ay, az] = [0, 1, 2].map((axis) => this.get(b, axis) - this.get(a, axis));
    const [bx, by, bz] = [0, 1, 2].map((axis) => this.get(c, axis) - this.get(a, axis));
    return [
      (ay ?? 0) * (bz ?? 0) - (az ?? 0) * (by ?? 0),
      (az ?? 0) * (bx ?? 0) - (ax ?? 0) * (bz ?? 0),
      (ax ?? 0) * (by ?? 0) - (ay ?? 0) * (bx ?? 0),
    ];
  }
}

// bevels collapse to sharp corners: their fans of needle triangles never refine well
function sharpen(
  source: BufferGeometry,
  mergeDistance: number,
): { points: Points; faces: Face[]; triangles: number[] } {
  const positions = source.getAttribute("position");
  const index = source.getIndex();
  if (index === null) throw new Error("The relief needs an indexed figure mesh.");
  const count = positions.count;
  const read = (vertex: number, axis: number): number => positions.getComponent(vertex, axis);

  const parent = Int32Array.from({ length: count }, (_, vertex) => vertex);
  const rootOf = (vertex: number): number => {
    let root = vertex;
    while (parent[root] !== root) root = parent[root] ?? root;
    parent[vertex] = root;
    return root;
  };
  const limit = mergeDistance * mergeDistance;
  for (let a = 0; a < count; a += 1) {
    for (let b = 0; b < a; b += 1) {
      let span = 0;
      for (let axis = 0; axis < 3; axis += 1) span += (read(a, axis) - read(b, axis)) ** 2;
      if (span <= limit) parent[rootOf(a)] = rootOf(b);
    }
  }

  // one point per cluster, at its centre
  const sums = new Map<number, [number, number, number, number]>();
  for (let vertex = 0; vertex < count; vertex += 1) {
    const sum = sums.get(rootOf(vertex)) ?? [0, 0, 0, 0];
    sum[0] += read(vertex, 0);
    sum[1] += read(vertex, 1);
    sum[2] += read(vertex, 2);
    sum[3] += 1;
    sums.set(rootOf(vertex), sum);
  }
  const points = new Points();
  const pointOf = new Map<number, number>();
  for (const [root, [x, y, z, n]] of sums) pointOf.set(root, points.add(x / n, y / n, z / n));

  // collapsed triangles drop out; each one left is its own flat face
  const faces: Face[] = [];
  const triangles: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const [a = 0, b = 0, c = 0] = [0, 1, 2].map((k) => pointOf.get(rootOf(index.getX(t + k))) ?? 0);
    if (a === b || b === c || c === a) continue;
    const [nx, ny, nz] = points.cross(a, b, c);
    const size = Math.hypot(nx, ny, nz);
    if (size === 0) continue;
    const magnitudes = [Math.abs(nx), Math.abs(ny), Math.abs(nz)];
    faces.push({
      normal: [nx / size, ny / size, nz / size],
      axis: magnitudes.indexOf(Math.max(...magnitudes)),
    });
    triangles.push(a, b, c, faces.length - 1);
  }
  return { points, faces, triangles };
}

function edgeKey(a: number, b: number): number {
  return Math.min(a, b) * ID_RANGE + Math.max(a, b);
}

// longest-edge bisection: shapes stay sound; a split edge splits on both sides, so no cracks
function refine(points: Points, source: number[], edgeLength: number): number[] {
  const limit = edgeLength * edgeLength;
  const midpoints = new Map<number, number>();
  const midpoint = (a: number, b: number): number => {
    const key = edgeKey(a, b);
    let id = midpoints.get(key);
    if (id === undefined) {
      // sum is order independent, so both sides agree exactly
      const half = (axis: number): number => (points.get(a, axis) + points.get(b, axis)) / 2;
      id = points.add(half(0), half(1), half(2));
      midpoints.set(key, id);
    }
    return id;
  };

  let current = source;
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const marked = new Set<number>();
    for (let t = 0; t < current.length; t += TRIANGLE) {
      let longest = limit;
      let key = -1;
      for (let k = 0; k < 3; k += 1) {
        const from = current[t + k] ?? 0;
        const to = current[t + ((k + 1) % 3)] ?? 0;
        const span = points.distanceSquared(from, to);
        if (span > longest) {
          longest = span;
          key = edgeKey(from, to);
        }
      }
      if (key >= 0) marked.add(key);
    }
    if (marked.size === 0) break;

    const next: number[] = [];
    for (let t = 0; t < current.length; t += TRIANGLE) {
      const ids = [current[t] ?? 0, current[t + 1] ?? 0, current[t + 2] ?? 0];
      const face = current[t + 3] ?? 0;
      const split = [0, 1, 2].map((k) => marked.has(edgeKey(ids[k] ?? 0, ids[(k + 1) % 3] ?? 0)));
      const count = split.filter(Boolean).length;
      if (count === 0) {
        next.push(...ids, face);
        continue;
      }
      // rotate so edge a-b is split, and for two splits b-c too
      let start = split.indexOf(true);
      if (count === 2 && !split[(start + 1) % 3]) start = (start + 2) % 3;
      const a = ids[start] ?? 0;
      const b = ids[(start + 1) % 3] ?? 0;
      const c = ids[(start + 2) % 3] ?? 0;
      const ab = midpoint(a, b);
      if (count === 1) {
        next.push(a, ab, c, face, ab, b, c, face);
        continue;
      }
      const bc = midpoint(b, c);
      if (count === 2) {
        next.push(ab, b, bc, face, a, ab, bc, face, a, bc, c, face);
        continue;
      }
      const ca = midpoint(c, a);
      next.push(a, ab, ca, face, ab, b, bc, face, ca, bc, c, face, ab, bc, ca, face);
    }
    current = next;
  }
  return current;
}

// angle-weighted face normals per point, so both sides of an edge count alike
function pushDirections(points: Points, triangles: number[]): Float64Array {
  const directions = new Float64Array(points.count * 3);
  for (let t = 0; t < triangles.length; t += TRIANGLE) {
    const ids = [triangles[t] ?? 0, triangles[t + 1] ?? 0, triangles[t + 2] ?? 0];
    const [nx, ny, nz] = points.cross(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0);
    const size = Math.hypot(nx, ny, nz);
    if (size === 0) continue;
    for (let k = 0; k < 3; k += 1) {
      const here = ids[k] ?? 0;
      const next = ids[(k + 1) % 3] ?? 0;
      const previous = ids[(k + 2) % 3] ?? 0;
      let dot = 0;
      for (let axis = 0; axis < 3; axis += 1)
        dot +=
          (points.get(next, axis) - points.get(here, axis)) *
          (points.get(previous, axis) - points.get(here, axis));
      const lengths = Math.sqrt(
        points.distanceSquared(here, next) * points.distanceSquared(here, previous),
      );
      const angle = Math.acos(Math.min(1, Math.max(-1, dot / (lengths || 1)))) / size;
      directions[here * 3] = (directions[here * 3] ?? 0) + nx * angle;
      directions[here * 3 + 1] = (directions[here * 3 + 1] ?? 0) + ny * angle;
      directions[here * 3 + 2] = (directions[here * 3 + 2] ?? 0) + nz * angle;
    }
  }
  return directions;
}

// the figure's faces as sharp-edged stone: refined, then pushed out by the height map, edges too
export function displaceSurface(
  source: BufferGeometry,
  heightMap: Texture,
  options: ReliefOptions,
): BufferGeometry {
  const field = readHeightField(heightMap);
  const repeat = 1 / options.tileSize;
  const { points, faces, triangles } = sharpen(source, options.mergeDistance);
  const refined = refine(points, triangles, options.edgeLength);
  const directions = pushDirections(points, refined);
  // uvs follow the undisplaced surface, like the model's
  const flat = Float64Array.from(points.values);

  // box projection, blended where the direction turns over an edge
  for (let id = 0; id < points.count; id += 1) {
    const [dx = 0, dy = 0, dz = 0] = [0, 1, 2].map((axis) => directions[id * 3 + axis] ?? 0);
    const size = Math.hypot(dx, dy, dz);
    if (size === 0) continue;
    const unit = [dx / size, dy / size, dz / size];
    const [wx = 0, wy = 0, wz = 0] = unit.map((value) => Math.abs(value) ** PROJECTION_SHARPNESS);
    const [x = 0, y = 0, z = 0] = [0, 1, 2].map((axis) => points.get(id, axis) * repeat);
    const height =
      (wx * field.sample(z, y) + wy * field.sample(x, z) + wz * field.sample(x, y)) /
      (wx + wy + wz);
    const lift = (height - field.mean) * options.depth;
    for (let axis = 0; axis < 3; axis += 1) points.move(id, axis, (unit[axis] ?? 0) * lift);
  }

  // one vertex per point and face
  const vertexOf = new Map<number, number>();
  const outPoints: number[] = [];
  const outFaces: number[] = [];
  const indices = new Uint32Array((refined.length / TRIANGLE) * 3);
  for (let t = 0; t < refined.length; t += TRIANGLE) {
    const face = refined[t + 3] ?? 0;
    for (let k = 0; k < 3; k += 1) {
      const id = refined[t + k] ?? 0;
      const key = id * faces.length + face;
      let vertex = vertexOf.get(key);
      if (vertex === undefined) {
        vertex = outPoints.length;
        vertexOf.set(key, vertex);
        outPoints.push(id);
        outFaces.push(face);
      }
      indices[(t / TRIANGLE) * 3 + k] = vertex;
    }
  }

  const vertexCount = outPoints.length;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const id = outPoints[vertex] ?? 0;
    const face = faces[outFaces[vertex] ?? 0];
    for (let axis = 0; axis < 3; axis += 1) {
      positions[vertex * 3 + axis] = points.get(id, axis);
      normals[vertex * 3 + axis] = face?.normal[axis] ?? 0;
    }
    const [u, v] = projectUv(
      face?.axis ?? 0,
      flat[id * 3] ?? 0,
      flat[id * 3 + 1] ?? 0,
      flat[id * 3 + 2] ?? 0,
    );
    uvs[vertex * 2] = u;
    uvs[vertex * 2 + 1] = v;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(
    new BufferAttribute(vertexCount > 65535 ? indices : Uint16Array.from(indices), 1),
  );
  geometry.computeBoundingSphere();
  return geometry;
}
