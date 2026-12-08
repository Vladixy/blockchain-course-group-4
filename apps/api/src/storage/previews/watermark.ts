import sharp from "sharp";
import { FILE_LIMITS } from "@group4/shared";

const PREVIEW_MAX_EDGE = 1200;
const WATERMARK_TEXT = "PREVIEW · Group#4";
const TILE_WIDTH = 320;
const TILE_HEIGHT = 180;
const MAX_CONCURRENT = 2;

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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <pattern id="w" width="${TILE_WIDTH}" height="${TILE_HEIGHT}" patternUnits="userSpaceOnUse">
        <g transform="rotate(-24 ${TILE_WIDTH / 2} ${TILE_HEIGHT / 2})" font-family="sans-serif" font-size="22" font-weight="700" text-anchor="middle">
          <text x="${TILE_WIDTH / 2}" y="${TILE_HEIGHT / 2}" fill="rgba(0,0,0,0.38)" dx="1.5" dy="1.5">${WATERMARK_TEXT}</text>
          <text x="${TILE_WIDTH / 2}" y="${TILE_HEIGHT / 2}" fill="rgba(255,255,255,0.55)">${WATERMARK_TEXT}</text>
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

// re-encoded, so no source metadata survives
export function makeWatermarkedPreview(sourcePath: string): Promise<Buffer> {
  return withSlot(async () => {
    try {
      const source = sharp(sourcePath, {
        limitInputPixels: FILE_LIMITS.maxPreviewPixels,
        failOn: "error",
      });
      const meta = await source.metadata();
      if (meta.format !== "png" && meta.format !== "jpeg") {
        throw new InvalidImageError("The preview source must be a PNG or JPEG image");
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
        .jpeg({ quality: 78, mozjpeg: true })
        .toBuffer();
    } catch (error) {
      if (error instanceof InvalidImageError) throw error;
      throw new InvalidImageError(
        "The preview source is not a valid image or exceeds 20 megapixels",
      );
    }
  });
}
