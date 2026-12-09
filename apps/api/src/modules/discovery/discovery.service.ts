import {
  ABI_VERSION,
  DURATION_DEFAULTS,
  DURATION_LIMITS,
  EXCLUSIVE_TEMPLATE,
  FILE_LIMITS,
  INDEXER_MAX_LAG_BLOCKS,
  NON_EXCLUSIVE_TEMPLATE,
  PLATFORM_CONTACT_EMAIL,
} from "@group4/shared";
import type { ConfigDto, HealthDto } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { isReachable } from "../../db/client.ts";
import { displayNames } from "../profiles/profiles.service.ts";

// public: no keys, paths or db details
export async function getConfig(ctx: AppContext): Promise<ConfigDto> {
  const nameOf = await displayNames(ctx, ctx.manifest.approvedArbitrators);
  const template = (t: typeof EXCLUSIVE_TEMPLATE) => ({
    version: t.version,
    hash: t.hash,
    text: t.text,
  });
  return {
    mode: ctx.mode.name,
    useDevWallet: ctx.config.useDevWallet,
    deploymentId: ctx.manifest.deploymentId,
    chainId: ctx.manifest.chainId,
    rpcUrl: ctx.mode.advertisedRpcUrl,
    contractAddress: ctx.manifest.contractAddress,
    abiVersion: ABI_VERSION,
    feeBps: ctx.manifest.feeBps,
    disputeDepositBps: ctx.manifest.disputeDepositBps,
    treasury: ctx.manifest.treasury,
    arbitrators: ctx.manifest.approvedArbitrators.map((address) => ({
      address,
      displayName: nameOf(address),
      isTreasury: address === ctx.manifest.treasury,
    })),
    licenceTemplates: {
      exclusive: template(EXCLUSIVE_TEMPLATE),
      nonExclusive: template(NON_EXCLUSIVE_TEMPLATE),
    },
    durationLimits: { ...DURATION_LIMITS },
    durationDefaults: { ...DURATION_DEFAULTS },
    fileLimits: {
      maxFinalFileBytes: ctx.config.maxFinalFileBytes,
      maxPreviewSourceBytes: FILE_LIMITS.maxPreviewSourceBytes,
      maxPreviewPixels: FILE_LIMITS.maxPreviewPixels,
      maxEvidenceBytes: FILE_LIMITS.maxEvidenceBytes,
      storageQuotaBytes: ctx.config.storageQuotaBytes,
      maxDeliveryFiles: FILE_LIMITS.maxDeliveryFiles,
      maxListingMedia: FILE_LIMITS.maxListingMedia,
      maxListingMediaBytes: FILE_LIMITS.maxListingMediaBytes,
    },
    malwareScanner: ctx.storage.scanner.name,
    contactEmail: PLATFORM_CONTACT_EMAIL,
    sync: ctx.sync.status(),
  };
}

export async function getHealth(ctx: AppContext): Promise<HealthDto> {
  const database = await isReachable(ctx.db);
  const sync = ctx.sync.status();
  const checks = {
    api: true,
    database,
    node: sync.nodeReachable,
    storage: ctx.storage.isWritable(),
    indexer: !sync.halted && sync.nodeReachable && (sync.lagBlocks ?? Infinity) <= INDEXER_MAX_LAG_BLOCKS,
  };
  return { live: true, ready: Object.values(checks).every(Boolean), checks };
}
