import { open } from "node:fs/promises";
import { extname } from "node:path";

export type DetectedKind = "png" | "jpeg" | "webp" | "gif" | "pdf" | "zip" | "mp4" | "mov" | "webm" | "avi";

export interface DetectedType {
  kind: DetectedKind;
  mime: string;
  extensions: string[];
}

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

// each part is matched at its offset
const TYPES: { parts: { at: number; bytes: number[] }[]; type: DetectedType }[] = [
  {
    parts: [{ at: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }],
    type: { kind: "png", mime: "image/png", extensions: [".png"] },
  },
  {
    parts: [{ at: 0, bytes: [0xff, 0xd8, 0xff] }],
    type: { kind: "jpeg", mime: "image/jpeg", extensions: [".jpg", ".jpeg"] },
  },
  {
    parts: [
      { at: 0, bytes: ascii("RIFF") },
      { at: 8, bytes: ascii("WEBP") },
    ],
    type: { kind: "webp", mime: "image/webp", extensions: [".webp"] },
  },
  {
    parts: [{ at: 0, bytes: ascii("GIF8") }],
    type: { kind: "gif", mime: "image/gif", extensions: [".gif"] },
  },
  {
    parts: [{ at: 0, bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }],
    type: { kind: "pdf", mime: "application/pdf", extensions: [".pdf"] },
  },
  {
    parts: [{ at: 0, bytes: [0x50, 0x4b, 0x03, 0x04] }],
    type: { kind: "zip", mime: "application/zip", extensions: [".zip"] },
  },
  {
    parts: [{ at: 0, bytes: [0x50, 0x4b, 0x05, 0x06] }],
    type: { kind: "zip", mime: "application/zip", extensions: [".zip"] },
  },
  {
    parts: [
      { at: 4, bytes: ascii("ftyp") },
      { at: 8, bytes: ascii("qt  ") },
    ],
    type: { kind: "mov", mime: "video/quicktime", extensions: [".mov"] },
  },
  {
    parts: [{ at: 4, bytes: ascii("ftyp") }],
    type: { kind: "mp4", mime: "video/mp4", extensions: [".mp4", ".m4v"] },
  },
  {
    parts: [{ at: 0, bytes: [0x1a, 0x45, 0xdf, 0xa3] }],
    type: { kind: "webm", mime: "video/webm", extensions: [".webm", ".mkv"] },
  },
  {
    parts: [
      { at: 0, bytes: ascii("RIFF") },
      { at: 8, bytes: ascii("AVI ") },
    ],
    type: { kind: "avi", mime: "video/x-msvideo", extensions: [".avi"] },
  },
];
const MAGIC_BYTES = 12;

const IMAGE_KINDS = new Set<DetectedKind>(["png", "jpeg", "webp", "gif"]);
const VIDEO_KINDS = new Set<DetectedKind>(["mp4", "mov", "webm", "avi"]);

export function isImage(detected: DetectedType | null): boolean {
  return detected !== null && IMAGE_KINDS.has(detected.kind);
}

export function isVideo(detected: DetectedType | null): boolean {
  return detected !== null && VIDEO_KINDS.has(detected.kind);
}

// by magic bytes
export async function detectType(path: string): Promise<DetectedType | null> {
  const handle = await open(path, "r");
  try {
    const head = Buffer.alloc(MAGIC_BYTES);
    const { bytesRead } = await handle.read(head, 0, MAGIC_BYTES, 0);
    for (const candidate of TYPES) {
      const matches = candidate.parts.every(
        (part) =>
          bytesRead >= part.at + part.bytes.length &&
          part.bytes.every((byte, i) => head[part.at + i] === byte)
      );
      if (matches) return candidate.type;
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
