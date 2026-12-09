import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import ffmpegPath from "ffmpeg-static";

const FFMPEG_TIMEOUT_MS = 180_000;
// encodes are CPU-heavy: one at a time
const MAX_CONCURRENT = 1;

let running = 0;
const waiting: (() => void)[] = [];

async function withSlot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await work();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

export class MediaProcessingError extends Error {}

export function ffmpegAvailable(): boolean {
  return typeof ffmpegPath === "string" && existsSync(ffmpegPath);
}

// args only, never a shell; input is untrusted
export function runFfmpeg(args: string[]): Promise<void> {
  if (!ffmpegAvailable()) {
    return Promise.reject(new MediaProcessingError("Video processing is not available on this server"));
  }
  const program = ffmpegPath as unknown as string;
  return withSlot(
    () =>
      new Promise<void>((resolve, reject) => {
        execFile(
          program,
          ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...args],
          { timeout: FFMPEG_TIMEOUT_MS, windowsHide: true, maxBuffer: 1024 * 1024 },
          (error, _stdout, stderr) => {
            if (error === null) return resolve();
            const detail = String(stderr).trim().split("\n").slice(-1)[0] ?? "";
            reject(
              new MediaProcessingError(
                error.killed === true
                  ? "The video took too long to process"
                  : `The video could not be processed${detail === "" ? "" : `: ${detail}`}`
              )
            );
          }
        );
      })
  );
}

// fits inside a box, keeps aspect, even sizes for H.264
export function fitFilter(maxEdge: number): string {
  return `scale=w='min(${maxEdge},iw)':h='min(${maxEdge},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
}
