import { randomUUID } from "node:crypto";
import type {
  LegalIdentity,
  LegalIdentityDto,
  PatchProfileRequest,
  ProfileDto,
} from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { reviewSummaryFor } from "../reviews/reviews.service.ts";
import * as repo from "./profiles.repository.ts";
import { legalIdentityOf, toLegalIdentityDto, toPublicProfile } from "./profiles.serializer.ts";

export function shortWallet(wallet: string): string {
  return `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
}

export function isApprovedArbitrator(ctx: AppContext, wallet: string): boolean {
  return ctx.manifest.approvedArbitrators.includes(wallet);
}

// reserved wallets may not trade
export function isReservedWallet(ctx: AppContext, wallet: string): boolean {
  return wallet === ctx.manifest.treasury || isApprovedArbitrator(ctx, wallet);
}

export async function ensureMember(ctx: AppContext, db: Db, wallet: string, isModerator = false) {
  await repo.ensureUser(
    db,
    ctx.manifest.deploymentId,
    randomUUID(),
    wallet,
    `Member ${shortWallet(wallet)}`,
    isModerator,
  );
  const row = await repo.findByWallet(db, ctx.manifest.deploymentId, wallet);
  if (row === null) throw new Error("User row missing after creation");
  return row;
}

export async function getPublicProfile(ctx: AppContext, wallet: string): Promise<ProfileDto> {
  const row = await repo.findByWallet(ctx.db, ctx.manifest.deploymentId, wallet);
  if (row === null) throw errors.notFound("No member uses this wallet");
  return toPublicProfile(
    row,
    isApprovedArbitrator(ctx, wallet),
    await reviewSummaryFor(ctx, wallet),
  );
}

export async function updateProfile(
  ctx: AppContext,
  auth: AuthContext,
  input: PatchProfileRequest,
): Promise<ProfileDto> {
  await repo.updatePublicProfile(ctx.db, auth.userId, input.displayName, input.bio);
  return getPublicProfile(ctx, auth.wallet);
}

export async function getOwnLegalIdentity(
  ctx: AppContext,
  auth: AuthContext,
): Promise<LegalIdentityDto> {
  const row = await repo.findByWallet(ctx.db, ctx.manifest.deploymentId, auth.wallet);
  if (row === null) throw errors.notFound();
  return toLegalIdentityDto(row);
}

export async function setOwnLegalIdentity(
  ctx: AppContext,
  auth: AuthContext,
  identity: LegalIdentity,
): Promise<LegalIdentityDto> {
  await repo.updateLegalIdentity(ctx.db, auth.userId, identity);
  return { identity };
}

// snapshotted at offer time
export async function currentLegalIdentity(
  ctx: AppContext,
  db: Db,
  wallet: string,
): Promise<LegalIdentity | null> {
  const row = await repo.findByWallet(db, ctx.manifest.deploymentId, wallet);
  return row === null ? null : legalIdentityOf(row);
}

export async function hasLegalIdentity(ctx: AppContext, db: Db, wallet: string): Promise<boolean> {
  return (await currentLegalIdentity(ctx, db, wallet)) !== null;
}

// unknown wallets get a short address
export async function displayNames(
  ctx: AppContext,
  wallets: Iterable<string>,
): Promise<(wallet: string) => string> {
  const unique = [...new Set(wallets)];
  const rows =
    unique.length === 0 ? [] : await repo.findByWallets(ctx.db, ctx.manifest.deploymentId, unique);
  const names = new Map(rows.map((row) => [row.wallet, row.display_name]));
  return (wallet) => names.get(wallet) ?? shortWallet(wallet);
}

export async function findMember(ctx: AppContext, wallet: string) {
  return repo.findByWallet(ctx.db, ctx.manifest.deploymentId, wallet);
}
