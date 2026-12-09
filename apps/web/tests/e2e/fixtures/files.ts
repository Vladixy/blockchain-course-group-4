import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";

/* Test files made on the spot, so every run uploads bytes (and hashes) nobody has seen before. */
const directory = mkdtempSync(join(tmpdir(), "g4-e2e-"));

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

/** A valid RGB PNG of random pixels. */
function randomPng(size: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows: Buffer[] = [];
  for (let y = 0; y < size; y += 1) rows.push(Buffer.from([0]), randomBytes(size * 3));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export interface TestFile {
  path: string;
  /** 0x-prefixed SHA-256 of the bytes. */
  sha256: string;
}

export function sha256OfPath(path: string): string {
  return `0x${createHash("sha256").update(readFileSync(path)).digest("hex")}`;
}

/** Write a fresh random image and return its path and hash. */
export function pngFile(name: string, size = 96): TestFile {
  const path = join(directory, `${name}-${randomBytes(4).toString("hex")}.png`);
  writeFileSync(path, randomPng(size));
  return { path, sha256: sha256OfPath(path) };
}

export function downloadPath(name: string): string {
  return join(directory, `download-${randomBytes(4).toString("hex")}-${name}`);
}
