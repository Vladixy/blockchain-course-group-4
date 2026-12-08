import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_CHECK_PLAINTEXT = "group4-master-key-check-v1";

export type MasterKey = Buffer;

// losing it loses every stored file
export function generateMasterKey(path: string): MasterKey {
  if (existsSync(path)) throw new Error("A master key already exists; it is never overwritten");
  const key = randomBytes(KEY_BYTES);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, key.toString("hex"), { mode: 0o600, flag: "wx" });
  return key;
}

export function loadMasterKey(path: string): MasterKey | null {
  if (!existsSync(path)) return null;
  const key = Buffer.from(readFileSync(path, "utf8").trim(), "hex");
  if (key.length !== KEY_BYTES) throw new Error("The master key file is damaged");
  return key;
}

// safe to store in the journal
export function keyFingerprint(key: MasterKey): string {
  return createHash("sha256").update("group4-fingerprint").update(key).digest("hex").slice(0, 32);
}

// base64(iv | tag | ciphertext)
export function sealWithMasterKey(master: MasterKey, plaintext: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", master, iv);
  const body = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function openWithMasterKey(master: MasterKey, sealed: string): Buffer {
  const raw = Buffer.from(sealed, "base64");
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", master, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]);
}

export function makeKeyCheck(master: MasterKey): string {
  return sealWithMasterKey(master, Buffer.from(KEY_CHECK_PLAINTEXT, "utf8"));
}

export function verifyKeyCheck(master: MasterKey, keyCheck: string): boolean {
  try {
    return openWithMasterKey(master, keyCheck).toString("utf8") === KEY_CHECK_PLAINTEXT;
  } catch {
    return false;
  }
}
