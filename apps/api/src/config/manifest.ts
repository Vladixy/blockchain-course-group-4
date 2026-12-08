import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { addressSchema, bytes32Schema } from "@group4/shared";
import type { AppConfig } from "./env.ts";
import { ConfigError } from "./env.ts";
import { localPaths } from "./paths.ts";

// written atomically by demo:init
export const manifestSchema = z.object({
  deploymentId: bytes32Schema,
  chainId: z.number().int().positive(),
  genesisBlockHash: bytes32Schema,
  deploymentBlock: z.number().int().nonnegative(),
  deploymentBlockHash: bytes32Schema,
  deploymentTxHash: bytes32Schema,
  contractAddress: addressSchema,
  abiVersion: z.string(),
  approvedArbitrators: z.array(addressSchema).min(1),
  treasury: addressSchema,
  feeBps: z.number().int(),
  disputeDepositBps: z.number().int(),
  exclusiveTemplateHash: bytes32Schema,
  nonExclusiveTemplateHash: bytes32Schema,
  createdAt: z.string(),
});
export type DeploymentManifest = z.infer<typeof manifestSchema>;

export function readManifest(config: AppConfig): DeploymentManifest | null {
  const path = localPaths(config).manifest;
  if (!existsSync(path)) return null;
  const parsed = manifestSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!parsed.success) throw new ConfigError(`The deployment manifest at ${path} is invalid`);
  return parsed.data;
}

export function requireManifest(config: AppConfig): DeploymentManifest {
  const manifest = readManifest(config);
  if (manifest === null) {
    throw new ConfigError("No deployment manifest found. Run `pnpm demo:init` first.");
  }
  if (manifest.chainId !== config.chainId) {
    throw new ConfigError(
      `The deployment was created for chain ${manifest.chainId} but CHAIN_ID is ${config.chainId}. ` +
        "Changing the mode or chain needs `pnpm demo:reset`.",
    );
  }
  return manifest;
}
