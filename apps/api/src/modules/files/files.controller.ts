import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import type { AppContext } from "../../context.ts";
import { handler, optionalAuth, validated } from "../../http/middleware/request-context.ts";
import { sanitizeFileName } from "../../storage/upload.ts";
import * as service from "./files.service.ts";

const idOf = (res: Parameters<typeof optionalAuth>[0]) => validated<{ id: string }>(res, "params").id;

export function filesController(ctx: AppContext) {
  return {
    meta: handler(async (_req, res) => {
      const { file } = await service.authorizeFile(ctx, optionalAuth(res)?.wallet ?? null, idOf(res), "meta");
      res.setHeader("Cache-Control", "no-store");
      res.json(service.toFileRef(file));
    }),

    // previews and listing media: shown inline, never offered as a download
    preview: handler(async (req, res) => {
      const viewer = optionalAuth(res)?.wallet ?? null;
      const { file } = await service.authorizeFile(ctx, viewer, idOf(res), "preview");
      const path = ctx.storage.previewPath(file.storage_name);
      const { size } = await stat(path);
      const mime = file.mime === "video/mp4" ? "video/mp4" : "image/jpeg";
      res.setHeader("Content-Type", mime);
      res.setHeader("Content-Disposition", "inline");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Accept-Ranges", "bytes");
      // cache public previews only
      res.setHeader("Cache-Control", viewer === null ? "public, max-age=60" : "private, no-store");
      // video players seek with range requests
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
      if (range !== null && size > 0) {
        const start = range[1] === "" ? Math.max(0, size - Number(range[2])) : Number(range[1]);
        const end = range[1] === "" || range[2] === "" ? size - 1 : Math.min(Number(range[2]), size - 1);
        if (start > end || start >= size) {
          res.status(416).setHeader("Content-Range", `bytes */${size}`).end();
          return;
        }
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
        res.setHeader("Content-Length", String(end - start + 1));
        await pipeline(createReadStream(path, { start, end }), res);
        return;
      }
      res.setHeader("Content-Length", String(size));
      await pipeline(createReadStream(path), res);
    }),

    download: handler(async (_req, res) => {
      const viewer = optionalAuth(res)?.wallet ?? null;
      const { file, grant } = await service.authorizeFile(ctx, viewer, idOf(res), "download");
      // verify fully before sending anything
      const opened = await ctx.storage.openVerified({
        purpose: file.purpose,
        storageName: file.storage_name,
        iv: file.iv,
        authTag: file.auth_tag,
        wrappedKey: file.wrapped_key,
        ciphertextSha256: file.ciphertext_sha256,
        plaintextSha256: file.plaintext_sha256,
      });
      try {
        const name = sanitizeFileName(grant.downloadName);
        const { size } = await stat(opened.path);
        res.setHeader("Content-Type", "application/octet-stream");
        res.setHeader("Content-Length", String(size));
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`
        );
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "no-store");
        await pipeline(createReadStream(opened.path), res);
      } finally {
        await opened.cleanup();
      }
    }),
  };
}
