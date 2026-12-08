import { canonicalAndHash } from "@group4/shared";
import { sha256OfFile } from "@/shared/format";

export interface HashOnlyDelivery {
  contentHash: string;
  manifestHash: string;
  manifestCanonical: string;
}

// buyer sees "file missing" until uploaded
export async function hashOnlyDelivery(
  file: File,
  orderKey: string,
  seller: string,
): Promise<HashOnlyDelivery> {
  const contentHash = await sha256OfFile(file);
  const { canonical, hash } = canonicalAndHash({
    v: 1,
    kind: "hash-only-delivery",
    resourceKey: orderKey,
    creator: seller,
    final: {
      mime: file.type === "" ? "application/octet-stream" : file.type,
      sizeBytes: file.size,
      sha256: contentHash,
    },
    preview: null,
  });
  return { contentHash, manifestHash: hash, manifestCanonical: canonical };
}
