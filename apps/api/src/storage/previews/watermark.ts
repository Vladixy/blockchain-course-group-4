import { readFile, rm, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { FILE_LIMITS } from "@group4/shared";
import { fitFilter, MediaProcessingError, runFfmpeg } from "../media/ffmpeg.ts";

// low resolution on purpose: enough to judge the work, not to use it
const PREVIEW_MAX_EDGE = 800;
const VIDEO_PREVIEW_MAX_EDGE = 480;
const VIDEO_PREVIEW_SECONDS = 15;
const WATERMARK_TEXT = "PREVIEW · Group#4";
const TILE_WIDTH = 320;
const TILE_HEIGHT = 180;
const MAX_CONCURRENT = 2;
const PREVIEW_IMAGE_FORMATS = new Set(["png", "jpeg", "webp", "gif"]);

sharp.concurrency(1);
sharp.cache(false);

let running = 0;
const waiting: (() => void)[] = [];

// bounds memory across concurrent uploads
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

// image-sized, so images smaller than a tile are covered
function watermarkOverlay(width: number, height: number): Buffer {
  const scale = Math.max(0.5, Math.min(width, height) / 600);
  const tileW = Math.round(TILE_WIDTH * scale);
  const tileH = Math.round(TILE_HEIGHT * scale);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <pattern id="w" width="${tileW}" height="${tileH}" patternUnits="userSpaceOnUse">
        <g transform="rotate(-24 ${tileW / 2} ${tileH / 2})" font-family="sans-serif" font-size="${Math.round(22 * scale)}" font-weight="700" text-anchor="middle">
          <text x="${tileW / 2}" y="${tileH / 2}" fill="rgba(0,0,0,0.38)" dx="1.5" dy="1.5">${WATERMARK_TEXT}</text>
          <text x="${tileW / 2}" y="${tileH / 2}" fill="rgba(255,255,255,0.55)">${WATERMARK_TEXT}</text>
        </g>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#w)"/>
    <line x1="0" y1="0" x2="${width}" y2="${height}" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>
    <line x1="0" y1="${height}" x2="${width}" y2="0" stroke="rgba(0,0,0,0.3)" stroke-width="2"/>
  </svg>`;
  return Buffer.from(svg);
}

export class InvalidImageError extends Error {}

// re-encoded, so no source metadata survives; first frame of a GIF
export function makeWatermarkedPreview(sourcePath: string): Promise<Buffer> {
  return withSlot(async () => {
    try {
      const source = sharp(sourcePath, {
        limitInputPixels: FILE_LIMITS.maxPreviewPixels,
        failOn: "error",
      });
      const meta = await source.metadata();
      if (meta.format === undefined || !PREVIEW_IMAGE_FORMATS.has(meta.format)) {
        throw new InvalidImageError("The preview source must be a PNG, JPEG, WebP, or GIF image");
      }
      const resized = await source
        .rotate()
        .resize({
          width: PREVIEW_MAX_EDGE,
          height: PREVIEW_MAX_EDGE,
          fit: "inside",
          withoutEnlargement: true,
        })
        .toBuffer({ resolveWithObject: true });
      return await sharp(resized.data)
        .composite([{ input: watermarkOverlay(resized.info.width, resized.info.height) }])
        .jpeg({ quality: 72, mozjpeg: true })
        .toBuffer();
    } catch (error) {
      if (error instanceof InvalidImageError) throw error;
      throw new InvalidImageError("The preview source is not a valid image or exceeds 20 megapixels");
    }
  });
}

// short, small, silent clip with the watermark burned into every frame
export async function makeWatermarkedVideoPreview(
  sourcePath: string,
  tempPath: () => string
): Promise<Buffer> {
  const frame = `${tempPath()}.png`;
  const overlay = `${tempPath()}.png`;
  const output = `${tempPath()}.mp4`;
  try {
    // one scaled frame gives the exact output size for the overlay
    await runFfmpeg(["-i", sourcePath, "-frames:v", "1", "-vf", fitFilter(VIDEO_PREVIEW_MAX_EDGE), frame]);
    const { width, height } = await sharp(frame).metadata();
    if (width === undefined || height === undefined)
      throw new MediaProcessingError("The video has no frames");
    await writeFile(overlay, await sharp(watermarkOverlay(width, height)).png().toBuffer());
    await runFfmpeg([
      "-t",
      String(VIDEO_PREVIEW_SECONDS),
      "-i",
      sourcePath,
      "-i",
      overlay,
      "-filter_complex",
      `[0:v]${fitFilter(VIDEO_PREVIEW_MAX_EDGE)},setsar=1[v];[v][1:v]overlay=0:0,format=yuv420p`,
      "-an",
      "-map_metadata",
      "-1",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "32",
      "-r",
      "24",
      "-movflags",
      "+faststart",
      "-f",
      "mp4",
      output,
    ]);
    return await readFile(output);
  } finally {
    await Promise.all([frame, overlay, output].map((path) => rm(path, { force: true })));
  }
}
