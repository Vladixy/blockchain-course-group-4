import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { canonicalize, deliveryContentHash } from "@group4/shared";
import {
  detectType,
  isImage,
  isUnexpectedType,
  isVideo,
} from "../../src/storage/advisory-checks/unexpected-type.ts";

const dir = mkdtempSync(join(tmpdir(), "group4-detect-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let counter = 0;
async function detect(head: number[] | string) {
  const bytes = typeof head === "string" ? Buffer.from(head, "latin1") : Buffer.from(head);
  const path = join(dir, `sample-${(counter += 1)}`);
  writeFileSync(path, Buffer.concat([bytes, Buffer.alloc(16)]));
  return detectType(path);
}

describe("detectType", () => {
  it.each([
    ["png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "image"],
    ["jpeg", [0xff, 0xd8, 0xff, 0xe0], "image"],
    ["webp", "RIFF\u0000\u0000\u0000\u0000WEBP", "image"],
    ["gif", "GIF89a", "image"],
    ["mp4", "\u0000\u0000\u0000\u0018ftypisom", "video"],
    ["mov", "\u0000\u0000\u0000\u0014ftypqt  ", "video"],
    ["webm", [0x1a, 0x45, 0xdf, 0xa3], "video"],
    ["avi", "RIFF\u0000\u0000\u0000\u0000AVI ", "video"],
    ["pdf", "%PDF-1.7", "other"],
    ["zip", [0x50, 0x4b, 0x03, 0x04], "other"],
  ] as const)("recognises %s by its magic bytes", async (kind, head, family) => {
    const detected = await detect(head as number[] | string);
    expect(detected?.kind).toBe(kind);
    expect(isImage(detected)).toBe(family === "image");
    expect(isVideo(detected)).toBe(family === "video");
  });

  it("does not mistake another RIFF file, such as WAV audio, for WebP or AVI", async () => {
    expect(await detect("RIFF\u0000\u0000\u0000\u0000WAVE")).toBeNull();
  });

  it("recognises nothing in plain text or an executable", async () => {
    expect(await detect("hello, world")).toBeNull();
    expect(await detect("MZ\u0090\u0000")).toBeNull();
    expect(isImage(null)).toBe(false);
    expect(isVideo(null)).toBe(false);
  });

  it("flags a name whose extension contradicts the content", async () => {
    const mp4 = await detect("\u0000\u0000\u0000\u0018ftypisom");
    expect(isUnexpectedType(mp4, "clip.MP4")).toBe(false);
    expect(isUnexpectedType(mp4, "clip.m4v")).toBe(false);
    expect(isUnexpectedType(mp4, "clip.png")).toBe(true);
    expect(isUnexpectedType(null, "anything.bin")).toBe(true);
  });
});

describe("deliveryContentHash", () => {
  const a = createHash("sha256").update("first").digest("hex");
  const b = createHash("sha256").update("second").digest("hex");

  it("is the file's own SHA-256 for a single file, with or without a 0x prefix", () => {
    expect(deliveryContentHash([a])).toBe(`0x${a}`);
    expect(deliveryContentHash([`0x${a}`])).toBe(`0x${a}`);
  });

  it("hashes several files as an ordered canonical bundle", () => {
    const bundle = canonicalize({ v: 1, kind: "delivery-bundle", files: [a, b] });
    const expected = `0x${createHash("sha256").update(bundle).digest("hex")}`;
    expect(deliveryContentHash([a, b])).toBe(expected);
    expect(deliveryContentHash([b, a])).not.toBe(expected);
    expect(deliveryContentHash([a, b])).not.toBe(deliveryContentHash([a]));
  });

  it("refuses an empty delivery", () => {
    expect(() => deliveryContentHash([])).toThrow();
  });
});
