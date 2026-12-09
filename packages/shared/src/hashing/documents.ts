import type { LicenceMode, SignerRole } from "../enums/index.ts";
import { sha256, toUtf8Bytes } from "ethers";
import { canonicalize } from "./canonical-json.ts";
import { canonicalAndHash, sha256ToBytes32 } from "./hashes.ts";

const DOCUMENT_VERSION = 1;

export function buildBriefDocument(input: {
  salt: string;
  brief: string;
  requestId: string;
  listingId: string;
  listingVersion: number;
  licenceMode: LicenceMode;
}) {
  return canonicalAndHash({
    v: DOCUMENT_VERSION,
    kind: "brief",
    salt: input.salt,
    brief: input.brief,
    // reserved, keeps hash format fixed
    attachmentDigests: [],
    requestId: input.requestId,
    listingId: input.listingId,
    listingVersion: input.listingVersion,
    licenceMode: input.licenceMode,
  });
}

export function buildPartyDetailsDocument(input: {
  salt: string;
  role: SignerRole;
  wallet: string;
  legalName: string;
  country: string;
  contactEmail: string;
}) {
  return canonicalAndHash({ v: DOCUMENT_VERSION, kind: "party-details", ...input });
}

export interface ManifestFilePart {
  fileId: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  ciphertextSha256: string;
}

export function buildArtifactManifest(input: {
  resourceKey: string;
  creator: string;
  final: ManifestFilePart;
  preview: { fileId: string; sha256: string } | null;
}) {
  return canonicalAndHash({
    v: DOCUMENT_VERSION,
    kind: "artifact-manifest",
    resourceKey: input.resourceKey,
    creator: input.creator,
    final: { ...input.final },
    preview: input.preview === null ? null : { ...input.preview },
  });
}

export interface DeliveryManifestFile extends ManifestFilePart {
  preview: { fileId: string; sha256: string; mode: "AUTO" | "CUSTOM" } | null;
}

// v2: a delivery is an ordered list of files, each with an optional preview
export function buildDeliveryManifest(input: {
  resourceKey: string;
  creator: string;
  files: DeliveryManifestFile[];
}) {
  return canonicalAndHash({
    v: 2,
    kind: "artifact-manifest",
    resourceKey: input.resourceKey,
    creator: input.creator,
    contentHash: deliveryContentHash(input.files.map((file) => file.sha256)),
    files: input.files.map((file) => ({
      ...file,
      preview: file.preview === null ? null : { ...file.preview },
    })),
  });
}

// one file: its SHA-256 (as before); several: SHA-256 of the canonical list of their SHA-256s, in order
export function deliveryContentHash(fileSha256s: string[]): string {
  if (fileSha256s.length === 0) throw new Error("A delivery needs at least one file");
  const digests = fileSha256s.map((digest) => sha256ToBytes32(digest).slice(2));
  if (digests.length === 1) return `0x${digests[0]}`;
  return sha256(toUtf8Bytes(canonicalize({ v: 1, kind: "delivery-bundle", files: digests })));
}

export function buildProductMetadata(input: {
  title: string;
  description: string;
  sourceOrderKey: string;
  licenceTemplateHash: string;
}) {
  return canonicalAndHash({ v: DOCUMENT_VERSION, kind: "product-metadata", ...input });
}

export function buildDisputeReason(input: {
  salt: string;
  deploymentId: string;
  orderKey: string;
  actor: string;
  reason: string;
}) {
  return canonicalAndHash({ v: DOCUMENT_VERSION, kind: "dispute-reason", ...input });
}

export function buildResolution(input: {
  salt: string;
  deploymentId: string;
  orderKey: string;
  actor: string;
  buyerRefundWei: string;
  grantLicence: boolean;
  reason: string;
}) {
  return canonicalAndHash({ v: DOCUMENT_VERSION, kind: "dispute-resolution", ...input });
}
