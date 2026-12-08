import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, rename, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import type { MasterKey } from "./master-key.ts";
import { openWithMasterKey, sealWithMasterKey } from "./master-key.ts";

const FILE_KEY_BYTES = 32;
const IV_BYTES = 12;

export interface EncryptedFileMeta {
  iv: string;
  authTag: string;
  wrappedKey: string;
  ciphertextSha256: string;
  storedBytes: number;
}

function digestTap(): { tap: Transform; result: () => { sha256: string; bytes: number } } {
  const hash = createHash("sha256");
  let bytes = 0;
  const tap = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      hash.update(chunk);
      bytes += chunk.length;
      callback(null, chunk);
    },
  });
  return { tap, result: () => ({ sha256: hash.digest("hex"), bytes }) };
}

async function flushToDisk(path: string): Promise<void> {
  const handle = await open(path, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

// flushed before rename, never partial
export async function encryptFile(
  master: MasterKey,
  sourcePath: string,
  finalPath: string,
): Promise<EncryptedFileMeta> {
  const fileKey = randomBytes(FILE_KEY_BYTES);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", fileKey, iv);
  const partial = `${finalPath}.part`;
  const { tap, result } = digestTap();
  try {
    await pipeline(
      createReadStream(sourcePath),
      cipher,
      tap,
      createWriteStream(partial, { flags: "wx" }),
    );
    await flushToDisk(partial);
    await rename(partial, finalPath);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  const { sha256, bytes } = result();
  return {
    iv: iv.toString("hex"),
    authTag: cipher.getAuthTag().toString("hex"),
    wrappedKey: sealWithMasterKey(master, fileKey),
    ciphertextSha256: sha256,
    storedBytes: bytes,
  };
}

export class IntegrityError extends Error {}

// fully verified before any byte is released
export async function decryptFileVerified(
  master: MasterKey,
  encryptedPath: string,
  outputPath: string,
  meta: {
    iv: string;
    authTag: string;
    wrappedKey: string;
    ciphertextSha256: string;
    plaintextSha256: string;
  },
): Promise<void> {
  let fileKey: Buffer;
  try {
    fileKey = openWithMasterKey(master, meta.wrappedKey);
  } catch {
    throw new IntegrityError("The file key cannot be unwrapped with this master key");
  }
  const decipher = createDecipheriv("aes-256-gcm", fileKey, Buffer.from(meta.iv, "hex"));
  decipher.setAuthTag(Buffer.from(meta.authTag, "hex"));
  const cipherTap = digestTap();
  const plainTap = digestTap();
  try {
    await pipeline(
      createReadStream(encryptedPath),
      cipherTap.tap,
      decipher,
      plainTap.tap,
      createWriteStream(outputPath, { flags: "wx", mode: 0o600 }),
    );
    if (cipherTap.result().sha256 !== meta.ciphertextSha256)
      throw new IntegrityError("Ciphertext digest mismatch");
    if (plainTap.result().sha256 !== meta.plaintextSha256)
      throw new IntegrityError("Plaintext digest mismatch");
  } catch (error) {
    await rm(outputPath, { force: true });
    if (error instanceof IntegrityError) throw error;
    throw new IntegrityError("The stored file is missing or fails authentication");
  }
}
