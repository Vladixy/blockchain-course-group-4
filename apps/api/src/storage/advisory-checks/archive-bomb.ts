import { open } from "node:fs/promises";
import { FILE_LIMITS } from "@group4/shared";

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const EOCD_MIN = 22;
const EOCD_SEARCH = EOCD_MIN + 0xffff;
const CENTRAL_HEADER = 46;
const ZIP64_MARKER = 0xffffffff;

// no extraction; unparsable or ZIP64 counts as a bomb
export async function looksLikeArchiveBomb(path: string, fileSize: number): Promise<boolean> {
  const handle = await open(path, "r");
  try {
    const tailLength = Math.min(fileSize, EOCD_SEARCH);
    const tail = Buffer.alloc(tailLength);
    await handle.read(tail, 0, tailLength, fileSize - tailLength);
    let eocd = -1;
    for (let i = tailLength - EOCD_MIN; i >= 0; i -= 1) {
      if (tail.readUInt32LE(i) === EOCD_SIGNATURE) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) return true;

    const entries = tail.readUInt16LE(eocd + 10);
    const directorySize = tail.readUInt32LE(eocd + 12);
    const directoryOffset = tail.readUInt32LE(eocd + 16);
    if (entries === 0xffff || directorySize === ZIP64_MARKER || directoryOffset === ZIP64_MARKER)
      return true;
    if (entries > FILE_LIMITS.zipMaxEntries) return true;
    if (directoryOffset + directorySize > fileSize) return true;

    const directory = Buffer.alloc(directorySize);
    await handle.read(directory, 0, directorySize, directoryOffset);
    let offset = 0;
    let uncompressed = 0;
    for (let i = 0; i < entries; i += 1) {
      if (offset + CENTRAL_HEADER > directorySize) return true;
      if (directory.readUInt32LE(offset) !== CENTRAL_SIGNATURE) return true;
      const size = directory.readUInt32LE(offset + 24);
      if (size === ZIP64_MARKER) return true;
      uncompressed += size;
      offset +=
        CENTRAL_HEADER +
        directory.readUInt16LE(offset + 28) +
        directory.readUInt16LE(offset + 30) +
        directory.readUInt16LE(offset + 32);
    }
    return uncompressed > fileSize * FILE_LIMITS.zipMaxRatio;
  } finally {
    await handle.close();
  }
}
