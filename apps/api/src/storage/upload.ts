import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { basename } from "node:path";
import busboy from "busboy";
import type { Request } from "express";
import { errors } from "../http/errors.ts";
import type { AppError } from "../http/errors.ts";
import type { FileStorage } from "./file-store.ts";

export interface ReceivedFile {
  field: string;
  path: string;
  sizeBytes: number;
  sha256: string;
  originalName: string;
}

export interface ReceivedUpload {
  fields: Record<string, string>;
  files: Record<string, ReceivedFile>;
  // idempotent
  cleanup: () => Promise<void>;
}

const MAX_TEXT_FIELD_BYTES = 64 * 1024;
const MAX_NAME_LENGTH = 200;

// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const UNSAFE_NAME_CHARACTERS = /[\u0000-\u001f\u007f"<>|:*?]/g;

export function sanitizeFileName(raw: string): string {
  const name = basename(raw.replaceAll("\\", "/")).replace(UNSAFE_NAME_CHARACTERS, "_").trim();
  const safe = name === "" || name === "." || name === ".." ? "file" : name;
  return safe.slice(-MAX_NAME_LENGTH);
}

// streamed to disk, never buffered in memory
export function receiveMultipart(
  req: Request,
  storage: FileStorage,
  limits: Record<string, number>,
): Promise<ReceivedUpload> {
  const contentType = req.headers["content-type"] ?? "";
  if (!contentType.startsWith("multipart/form-data")) {
    return Promise.reject(errors.unsupported("Expected a multipart/form-data upload"));
  }

  return new Promise((resolve, reject) => {
    const fields: Record<string, string> = {};
    const files: Record<string, ReceivedFile> = {};
    const tempPaths: string[] = [];
    const writes: Promise<void>[] = [];
    let failure: AppError | Error | null = null;

    const cleanup = async () => {
      await Promise.all(tempPaths.map((path) => rm(path, { force: true })));
    };
    const fail = (error: AppError | Error) => {
      failure ??= error;
    };

    const parser = busboy({
      headers: req.headers,
      limits: { fields: 20, fieldSize: MAX_TEXT_FIELD_BYTES, files: Object.keys(limits).length },
    });

    parser.on("field", (name, value) => {
      fields[name] = value;
    });

    parser.on("file", (field, stream, info) => {
      const limit = limits[field];
      if (limit === undefined || files[field] !== undefined) {
        fail(errors.badRequest(`Unexpected file field "${field}"`));
        stream.resume();
        return;
      }
      const path = storage.newTempPath();
      tempPaths.push(path);
      const hash = createHash("sha256");
      const out = createWriteStream(path, { flags: "wx", mode: 0o600 });
      let size = 0;
      let exceeded = false;

      stream.on("data", (chunk: Buffer) => {
        if (exceeded) return;
        size += chunk.length;
        if (size > limit) {
          exceeded = true;
          fail(
            errors.tooLarge(`The ${field} file is larger than the limit of ${limit} bytes`, {
              field,
              limitBytes: limit,
            }),
          );
          stream.unpipe(out);
          out.destroy();
          stream.resume();
          return;
        }
        hash.update(chunk);
      });
      stream.pipe(out);

      writes.push(
        new Promise<void>((done) => {
          out.on("close", () => {
            if (!exceeded) {
              files[field] = {
                field,
                path,
                sizeBytes: size,
                sha256: hash.digest("hex"),
                originalName: sanitizeFileName(info.filename ?? ""),
              };
            }
            done();
          });
          out.on("error", (error) => {
            fail(error);
            done();
          });
        }),
      );
    });

    parser.on("filesLimit", () => fail(errors.badRequest("Too many files in the upload")));
    parser.on("error", (error: Error) =>
      fail(errors.badRequest(`Malformed upload: ${error.message}`)),
    );
    parser.on("close", () => {
      void Promise.all(writes).then(async () => {
        if (failure !== null) {
          await cleanup();
          reject(failure);
          return;
        }
        resolve({ fields, files, cleanup });
      });
    });
    req.on("aborted", () => {
      fail(errors.badRequest("The upload was interrupted"));
      parser.destroy();
      void Promise.all(writes)
        .then(cleanup)
        .then(() => reject(failure ?? new Error("aborted")));
    });
    req.pipe(parser);
  });
}
