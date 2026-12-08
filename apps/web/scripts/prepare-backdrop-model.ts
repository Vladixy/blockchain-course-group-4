import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import type { mat4 } from "@gltf-transform/core";

const SOURCE = fileURLToPath(
  new URL("../../../source_materials/ethereum_3d_logo.glb", import.meta.url),
);
const TARGET = fileURLToPath(new URL("../src/assets/models/ethereum.glb", import.meta.url));
const TARGET_HEIGHT = 2;
const COPYRIGHT =
  '"Ethereum 3D logo" by Akimovcg (https://sketchfab.com/3d-models/ethereum-3d-logo-de0c154b6f1c46639864a01360dd6aa0), ' +
  "CC BY 4.0. Modified: material and texture removed, UVs regenerated, re-exported.";

type Vec3 = [number, number, number];

interface SourceMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
}

// strip extensions, no handler needed
async function readSource(io: NodeIO): Promise<SourceMesh> {
  const jsonDoc = await io.binaryToJSON(new Uint8Array(await readFile(SOURCE)));
  delete jsonDoc.json.extensionsUsed;
  delete jsonDoc.json.extensionsRequired;
  for (const material of jsonDoc.json.materials ?? []) delete material.extensions;
  const doc = await io.readJSON(jsonDoc);

  const node = doc
    .getRoot()
    .listNodes()
    .find((candidate) => candidate.getMesh() !== null);
  const primitive = node?.getMesh()?.listPrimitives()[0];
  const position = primitive?.getAttribute("POSITION")?.getArray();
  const normal = primitive?.getAttribute("NORMAL")?.getArray();
  const index = primitive?.getIndices()?.getArray();
  if (!node || !position || !normal || !index)
    throw new Error("Source has no indexed mesh with normals.");

  const world = node.getWorldMatrix();
  return {
    positions: transform(Float32Array.from(position), world, false),
    normals: transform(Float32Array.from(normal), world, true),
    indices: Uint32Array.from(index),
  };
}

// column-major; normals use inverse transpose
function transform(values: Float32Array, m: mat4, isNormal: boolean): Float32Array {
  const out = new Float32Array(values.length);
  const a = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
  const linear = isNormal ? inverseTranspose3(a) : a;
  for (let i = 0; i < values.length; i += 3) {
    const x = values[i] ?? 0;
    const y = values[i + 1] ?? 0;
    const z = values[i + 2] ?? 0;
    const r = [0, 1, 2].map(
      (row) => (linear[row] ?? 0) * x + (linear[row + 3] ?? 0) * y + (linear[row + 6] ?? 0) * z,
    );
    const t = isNormal ? [0, 0, 0] : [m[12], m[13], m[14]];
    const length = isNormal ? Math.hypot(r[0] ?? 0, r[1] ?? 0, r[2] ?? 0) || 1 : 1;
    for (let k = 0; k < 3; k += 1) out[i + k] = ((r[k] ?? 0) + (t[k] ?? 0)) / length;
  }
  return out;
}

// cofactors over determinant
function inverseTranspose3(a: number[]): number[] {
  const [a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0, a6 = 0, a7 = 0, a8 = 0] = a;
  const c = [
    a4 * a8 - a5 * a7,
    a5 * a6 - a3 * a8,
    a3 * a7 - a4 * a6,
    a2 * a7 - a1 * a8,
    a0 * a8 - a2 * a6,
    a1 * a6 - a0 * a7,
    a1 * a5 - a2 * a4,
    a2 * a3 - a0 * a5,
    a0 * a4 - a1 * a3,
  ];
  const det = a0 * (c[0] ?? 0) + a1 * (c[1] ?? 0) + a2 * (c[2] ?? 0);
  return c.map((value) => value / det);
}

function normalise(positions: Float32Array): void {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  positions.forEach((value, i) => {
    min[i % 3] = Math.min(min[i % 3] ?? Infinity, value);
    max[i % 3] = Math.max(max[i % 3] ?? -Infinity, value);
  });
  const centre = min.map((low, k) => (low + (max[k] ?? 0)) / 2);
  const scale = TARGET_HEIGHT / ((max[1] ?? 0) - (min[1] ?? 0));
  positions.forEach((value, i) => {
    positions[i] = (value - (centre[i % 3] ?? 0)) * scale;
  });
}

function read3(array: Float32Array, index: number): Vec3 {
  return [array[index * 3] ?? 0, array[index * 3 + 1] ?? 0, array[index * 3 + 2] ?? 0];
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// source uvs are a degenerate atlas
function boxProject(source: SourceMesh): {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
} {
  const out: { positions: number[]; normals: number[]; uvs: number[]; indices: number[] } = {
    positions: [],
    normals: [],
    uvs: [],
    indices: [],
  };
  const seen = new Map<string, number>();
  for (let t = 0; t < source.indices.length; t += 3) {
    const corners = [0, 1, 2].map((k) => source.indices[t + k] ?? 0);
    const [a, b, c] = corners.map((v) => read3(source.positions, v));
    if (!a || !b || !c) continue;
    const face = cross(subtract(b, a), subtract(c, a)).map(Math.abs);
    const axis = face.indexOf(Math.max(...face));
    for (const vertex of corners) {
      const key = `${vertex}:${axis}`;
      let index = seen.get(key);
      if (index === undefined) {
        index = out.positions.length / 3;
        seen.set(key, index);
        const p = read3(source.positions, vertex);
        out.positions.push(...p);
        out.normals.push(...read3(source.normals, vertex));
        // y stays vertical for x and z
        out.uvs.push(...(axis === 0 ? [p[2], p[1]] : axis === 1 ? [p[0], p[2]] : [p[0], p[1]]));
      }
      out.indices.push(index);
    }
  }
  return out;
}

async function main(): Promise<void> {
  const io = new NodeIO();
  const source = await readSource(io);
  normalise(source.positions);
  const mesh = boxProject(source);

  const doc = new Document();
  doc.getRoot().getAsset().copyright = COPYRIGHT;
  const buffer = doc.createBuffer();
  const accessor = (
    type: "VEC2" | "VEC3" | "SCALAR",
    array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>,
  ) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", accessor("VEC3", new Float32Array(mesh.positions)))
    .setAttribute("NORMAL", accessor("VEC3", new Float32Array(mesh.normals)))
    .setAttribute("TEXCOORD_0", accessor("VEC2", new Float32Array(mesh.uvs)))
    .setIndices(accessor("SCALAR", new Uint16Array(mesh.indices)));
  const node = doc
    .createNode("ethereum")
    .setMesh(doc.createMesh("ethereum").addPrimitive(primitive));
  doc.getRoot().setDefaultScene(doc.createScene("backdrop").addChild(node));

  const glb = await io.writeBinary(doc);
  await mkdir(dirname(TARGET), { recursive: true });
  await writeFile(TARGET, glb);
  console.log(
    `Wrote ${TARGET}: ${mesh.positions.length / 3} vertices, ${mesh.indices.length / 3} triangles, ${glb.byteLength} bytes.`,
  );
}

await main();
