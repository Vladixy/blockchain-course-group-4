import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { FilePurpose } from "@group4/shared";
import type { AppConfig } from "../config/env.ts";
import { assertInsideLocal, deploymentFilesDir, localPaths } from "../config/paths.ts";
import { decryptFileVerified, encryptFile, IntegrityError } from "./encryption/file-cipher.ts";
import type { EncryptedFileMeta } from "./encryption/file-cipher.ts";
import type { MasterKey } from "./encryption/master-key.ts";
import type { FileScanner } from "./advisory-checks/malware-scan.ts";
import { errors } from "../http/errors.ts";

const STORAGE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(bin|jpg|mp4)$/;
const MAX_CONCURRENT_DECRYPTIONS = 2;

export interface StoredFileMeta {
  purpose: FilePurpose;
  storageName: string;
  iv: string | null;
  authTag: string | null;
  wrappedKey: string | null;
  ciphertextSha256: string | null;
  plaintextSha256: string;
}

// never served statically, executed or extracted
export class FileStorage {
  readonly scanner: FileScanner;
  private readonly master: MasterKey;
  private readonly privateDir: string;
  private readonly previewDir: string;
  private readonly tmpDir: string;
  private decrypting = 0;
  private readonly decryptQueue: (() => void)[] = [];

  constructor(config: AppConfig, deploymentId: string, master: MasterKey, scanner: FileScanner) {
    const base = assertInsideLocal(config, deploymentFilesDir(config, deploymentId));
    this.master = master;
    this.scanner = scanner;
    this.privateDir = join(base, "private");
    this.previewDir = join(base, "previews");
    this.tmpDir = assertInsideLocal(config, join(localPaths(config).tmp, deploymentId));
    mkdirSync(this.privateDir, { recursive: true });
    mkdirSync(this.previewDir, { recursive: true });
    mkdirSync(this.tmpDir, { recursive: true });
    this.clearTemporaryFiles();
  }

  // the only automatic cleanup
  private clearTemporaryFiles(): void {
    for (const name of readdirSync(this.tmpDir)) rmSync(join(this.tmpDir, name), { force: true });
    for (const name of readdirSync(this.privateDir)) {
      if (name.endsWith(".part")) rmSync(join(this.privateDir, name), { force: true });
    }
  }

  isWritable(): boolean {
    return existsSync(this.privateDir) && existsSync(this.previewDir) && existsSync(this.tmpDir);
  }

  newTempPath(): string {
    return join(this.tmpDir, randomUUID());
  }

  private pathOf(purpose: FilePurpose, storageName: string): string {
    if (!STORAGE_NAME.test(storageName)) throw new Error("Invalid storage name");
    // previews and listing media are re-encoded server output, so stored in the clear
    const isPublicKind = purpose === "PREVIEW" || purpose === "MEDIA";
    return join(isPublicKind ? this.previewDir : this.privateDir, storageName);
  }

  async storeEncrypted(tempPath: string): Promise<EncryptedFileMeta & { storageName: string }> {
    const storageName = `${randomUUID()}.bin`;
    const meta = await encryptFile(this.master, tempPath, this.pathOf("FINAL", storageName));
    return { ...meta, storageName };
  }

  async storePreview(
    data: Buffer,
    extension: "jpg" | "mp4" = "jpg"
  ): Promise<{ storageName: string; sha256: string; sizeBytes: number }> {
    const storageName = `${randomUUID()}.${extension}`;
    await writeFile(this.pathOf("PREVIEW", storageName), data, { flag: "wx" });
    return {
      storageName,
      sha256: createHash("sha256").update(data).digest("hex"),
      sizeBytes: data.length,
    };
  }

  previewPath(storageName: string): string {
    const path = this.pathOf("PREVIEW", storageName);
    if (!existsSync(path))
      throw errors.unavailable("The preview file is missing from storage", "FILE_UNAVAILABLE");
    return path;
  }

  exists(purpose: FilePurpose, storageName: string): boolean {
    return existsSync(this.pathOf(purpose, storageName));
  }

  // never releases unauthenticated plaintext; caller cleans up
  async openVerified(file: StoredFileMeta): Promise<{ path: string; cleanup: () => Promise<void> }> {
    if (
      file.iv === null ||
      file.authTag === null ||
      file.wrappedKey === null ||
      file.ciphertextSha256 === null
    ) {
      throw errors.unavailable("The stored file record is incomplete", "FILE_UNAVAILABLE");
    }
    if (this.decrypting >= MAX_CONCURRENT_DECRYPTIONS) {
      await new Promise<void>((resolve) => this.decryptQueue.push(resolve));
    }
    this.decrypting += 1;
    const output = this.newTempPath();
    try {
      await decryptFileVerified(this.master, this.pathOf(file.purpose, file.storageName), output, {
        iv: file.iv,
        authTag: file.authTag,
        wrappedKey: file.wrappedKey,
        ciphertextSha256: file.ciphertextSha256,
        plaintextSha256: file.plaintextSha256,
      });
    } catch (error) {
      if (error instanceof IntegrityError) {
        throw errors.unavailable(
          "This file is missing or failed its integrity check, so it cannot be served",
          "FILE_UNAVAILABLE"
        );
      }
      throw error;
    } finally {
      this.decrypting -= 1;
      this.decryptQueue.shift()?.();
    }
    return { path: output, cleanup: () => rm(output, { force: true }) };
  }

  async erase(purpose: FilePurpose, storageName: string): Promise<void> {
    await rm(this.pathOf(purpose, storageName), { force: true });
  }
}
