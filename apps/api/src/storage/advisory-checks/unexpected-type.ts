import { open } from "node:fs/promises";
import { extname } from "node:path";

export interface DetectedType {
  kind: "png" | "jpeg" | "pdf" | "zip";
  mime: string;
  extensions: string[];
}

const TYPES: { magic: number[]; type: DetectedType }[] = [
  {
    magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    type: { kind: "png", mime: "image/png", extensions: [".png"] },
  },
  {
    magic: [0xff, 0xd8, 0xff],
    type: { kind: "jpeg", mime: "image/jpeg", extensions: [".jpg", ".jpeg"] },
  },
  {
    magic: [0x25, 0x50, 0x44, 0x46, 0x2d],
    type: { kind: "pdf", mime: "application/pdf", extensions: [".pdf"] },
  },
  {
    magic: [0x50, 0x4b, 0x03, 0x04],
    type: { kind: "zip", mime: "application/zip", extensions: [".zip"] },
  },
  {
    magic: [0x50, 0x4b, 0x05, 0x06],
    type: { kind: "zip", mime: "application/zip", extensions: [".zip"] },
  },
];
const MAGIC_BYTES = 8;

// by magic bytes
export async function detectType(path: string): Promise<DetectedType | null> {
  const handle = await open(path, "r");
  try {
    const head = Buffer.alloc(MAGIC_BYTES);
    const { bytesRead } = await handle.read(head, 0, MAGIC_BYTES, 0);
    for (const candidate of TYPES) {
      if (
        bytesRead >= candidate.magic.length &&
        candidate.magic.every((byte, i) => head[i] === byte)
      ) {
        return candidate.type;
      }
    }
    return null;
  } finally {
    await handle.close();
  }
}

export function isUnexpectedType(detected: DetectedType | null, originalName: string): boolean {
  if (detected === null) return true;
  return !detected.extensions.includes(extname(originalName).toLowerCase());
}
