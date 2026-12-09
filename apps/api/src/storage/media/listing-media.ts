import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import sharp from "sharp";
import { FILE_LIMITS } from "@group4/shared";
import type { MediaKind } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { errors } from "../../http/errors.ts";
import { detectType, isImage, isVideo } from "../advisory-checks/unexpected-type.ts";
import type { PreparedFile } from "../artifact-intake.ts";
import { receiveMultipart } from "../upload.ts";
import { fitFilter, MediaProcessingError, runFfmpeg } from "./ffmpeg.ts";

const DISPLAY_MAX_EDGE = 1600;
const VIDEO_MAX_EDGE = 1280;
const VIDEO_MAX_SECONDS = 60;
const THUMB_MAX_EDGE = 640;

export interface PreparedListingMedia {
  kind: MediaKind;
  display: PreparedFile;
  thumb: PreparedFile;
  originalName: string;
  width: number;
  height: number;
  discard: () => Promise<void>;
}

async function storePublic(
  ctx: AppContext,
  data: Buffer,
  extension: "jpg" | "mp4",
  originalName: string
): Promise<PreparedFile> {
  const stored = await ctx.storage.storePreview(data, extension);
  return {
    id: randomUUID(),
    purpose: "MEDIA",
    storageName: stored.storageName,
    originalName,
    mime: extension === "jpg" ? "image/jpeg" : "video/mp4",
    sizeBytes: stored.sizeBytes,
    storedBytes: stored.sizeBytes,
    sha256: stored.sha256,
    encryption: null,
    checks: [],
  };
}

async function jpegInside(source: string | Buffer, maxEdge: number, quality: number) {
  return sharp(source, { limitInputPixels: FILE_LIMITS.maxPreviewPixels, failOn: "error" })
    .rotate()
    .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#101418" })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
}

// re-encoded: no metadata or original container survives
export async function intakeListingMedia(ctx: AppContext, req: Parameters<typeof receiveMultipart>[0]) {
  const upload = await receiveMultipart(req, ctx.storage, { file: FILE_LIMITS.maxListingMediaBytes });
  const created: PreparedFile[] = [];
  const discard = async () => {
    for (const file of created) await ctx.storage.erase(file.purpose, file.storageName);
  };
  const temps: string[] = [];
  try {
    const part = upload.files["file"];
    if (part === undefined) throw errors.badRequest("The upload has no file");
    const detected = await detectType(part.path);
    let result: Omit<PreparedListingMedia, "discard">;

    if (isImage(detected)) {
      let display: Awaited<ReturnType<typeof jpegInside>>;
      let thumb: Awaited<ReturnType<typeof jpegInside>>;
      try {
        display = await jpegInside(part.path, DISPLAY_MAX_EDGE, 85);
        thumb = await jpegInside(display.data, THUMB_MAX_EDGE, 78);
      } catch {
        throw errors.unsupported("The image could not be read, or it is larger than 20 megapixels");
      }
      const displayFile = await storePublic(ctx, display.data, "jpg", part.originalName);
      created.push(displayFile);
      const thumbFile = await storePublic(ctx, thumb.data, "jpg", part.originalName);
      created.push(thumbFile);
      result = {
        kind: "IMAGE",
        display: displayFile,
        thumb: thumbFile,
        originalName: part.originalName,
        width: display.info.width,
        height: display.info.height,
      };
    } else if (isVideo(detected)) {
      const video = `${ctx.storage.newTempPath()}.mp4`;
      const frame = `${ctx.storage.newTempPath()}.png`;
      temps.push(video, frame);
      try {
        await runFfmpeg([
          "-t",
          String(VIDEO_MAX_SECONDS),
          "-i",
          part.path,
          "-vf",
          `${fitFilter(VIDEO_MAX_EDGE)},setsar=1,format=yuv420p`,
          "-map_metadata",
          "-1",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "26",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-movflags",
          "+faststart",
          "-f",
          "mp4",
          video,
        ]);
        // a representative frame, not a black first one
        await runFfmpeg(["-i", video, "-vf", "thumbnail", "-frames:v", "1", frame]);
      } catch (error) {
        if (error instanceof MediaProcessingError) throw errors.unsupported(error.message);
        throw error;
      }
      const thumb = await jpegInside(frame, THUMB_MAX_EDGE, 78);
      const meta = await sharp(frame).metadata();
      const displayFile = await storePublic(ctx, await readFile(video), "mp4", part.originalName);
      created.push(displayFile);
      const thumbFile = await storePublic(ctx, thumb.data, "jpg", part.originalName);
      created.push(thumbFile);
      result = {
        kind: "VIDEO",
        display: displayFile,
        thumb: thumbFile,
        originalName: part.originalName,
        width: meta.width ?? thumb.info.width,
        height: meta.height ?? thumb.info.height,
      };
    } else {
      throw errors.unsupported(
        "Listing media must be an image (PNG, JPEG, WebP, GIF) or a video (MP4, MOV, WebM, AVI)"
      );
    }
    return { ...result, discard };
  } catch (error) {
    await discard();
    throw error;
  } finally {
    await upload.cleanup();
    await Promise.all(temps.map((path) => rm(path, { force: true })));
  }
}
