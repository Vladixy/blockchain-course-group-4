import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { runFfmpeg } from "../../src/storage/media/ffmpeg.ts";

const workDir = mkdtempSync(join(tmpdir(), "group4-media-tests-"));
const videos = new Map<string, Promise<Uint8Array>>();

/**
 * A small generated MP4 (H.264, with a sine-tone AAC track unless told otherwise). Videos are
 * cached per shape, so a suite encodes each one once.
 */
export function testVideo(
  options: { seconds?: number; width?: number; height?: number; audio?: boolean } = {}
): Promise<Uint8Array> {
  const { seconds = 2, width = 640, height = 360, audio = true } = options;
  const key = `${seconds}:${width}x${height}:${audio}`;
  let video = videos.get(key);
  if (video === undefined) {
    video = (async () => {
      const out = join(workDir, `${randomUUID()}.mp4`);
      await runFfmpeg([
        "-f",
        "lavfi",
        "-i",
        `testsrc=duration=${seconds}:size=${width}x${height}:rate=10`,
        ...(audio ? ["-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`] : []),
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        ...(audio ? ["-c:a", "aac", "-shortest"] : []),
        "-movflags",
        "+faststart",
        out,
      ]);
      return new Uint8Array(readFileSync(out));
    })();
    videos.set(key, video);
  }
  return video;
}

/** True when the bytes are an MP4/QuickTime container. */
export function isMp4(bytes: Uint8Array): boolean {
  return Buffer.from(bytes.subarray(4, 8)).toString("latin1") === "ftyp";
}

/** What a video's first frame and streams look like, read with ffmpeg itself. */
export async function inspectVideo(
  bytes: Uint8Array
): Promise<{ width: number; height: number; hasAudio: boolean; seconds: number }> {
  const dir = mkdtempSync(join(workDir, "probe-"));
  try {
    const input = join(dir, "in.mp4");
    writeFileSync(input, bytes);
    const frame = join(dir, "frame.png");
    await runFfmpeg(["-i", input, "-frames:v", "1", frame]);
    const { width = 0, height = 0 } = await sharp(frame).metadata();
    const hasAudio = await runFfmpeg(["-i", input, "-map", "0:a", "-f", "null", "-"]).then(
      () => true,
      () => false
    );
    // one frame per second of playback: cheap for short clips
    const frames = join(dir, "f%04d.png");
    await runFfmpeg(["-i", input, "-vf", "fps=1", frames]);
    const seconds = readdirSync(dir).filter((name) => /^f\d{4}\.png$/.test(name)).length;
    return { width, height, hasAudio, seconds };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
