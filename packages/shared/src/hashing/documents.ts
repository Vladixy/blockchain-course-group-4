import type { LicenceMode, SignerRole } from "../enums/index.ts";
import { canonicalAndHash } from "./hashes.ts";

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
