import { parseEther } from "ethers";
import { DEMO_ACCOUNTS, demoAccount } from "@group4/shared/demo-accounts";
import type { AppConfig } from "../../config/env.ts";
import type { DeploymentManifest } from "../../config/manifest.ts";
import type { AppContext } from "../../context.ts";
import type { DbConnectionConfig } from "../../db/client.ts";
import { withTransaction } from "../../db/client.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { createListing, listOwnListings } from "../../modules/listings/listings.service.ts";
import {
  ensureMember,
  hasLegalIdentity,
  setOwnLegalIdentity,
  updateProfile,
} from "../../modules/profiles/profiles.service.ts";
import { buildContext } from "../../runtime.ts";

const SEED_LISTINGS = [
  {
    title: "Custom character illustration",
    description:
      "A full-colour character illustration from your written brief. One round of changes before delivery. " +
      "Delivered as a high-resolution PNG. Choose an exclusive licence, or a cheaper one that lets me resell the piece.",
    offersExclusive: true,
    offersResale: true,
    exclusivePriceWei: parseEther("0.5").toString(),
    resalePriceWei: parseEther("0.2").toString(),
    status: "ACTIVE" as const,
  },
  {
    title: "Low-poly 3D prop",
    description:
      "One game-ready low-poly prop modelled to your description, delivered as a GLB file with textures. " +
      "Offered with a resale-permitted licence only.",
    offersExclusive: false,
    offersResale: true,
    exclusivePriceWei: null,
    resalePriceWei: parseEther("0.3").toString(),
    status: "ACTIVE" as const,
  },
];

function seedAuth(userId: string, wallet: string, isModerator: boolean): AuthContext {
  return { sessionId: "seed", userId, wallet, csrfSecret: "", isModerator, expiresAt: new Date(0) };
}

async function seed(ctx: AppContext): Promise<string> {
  let profiles = 0;
  for (const account of DEMO_ACCOUNTS) {
    const wallet = account.address.toLowerCase();
    const member = await ensureMember(ctx, ctx.db, wallet, account.isModerator);
    // keep profiles the member edited
    if (await hasLegalIdentity(ctx, ctx.db, wallet)) continue;
    const auth = seedAuth(member.id, wallet, account.isModerator);
    await updateProfile(ctx, auth, account.profile);
    await setOwnLegalIdentity(ctx, auth, account.legalIdentity);
    profiles += 1;
  }

  const seller = demoAccount("seller").address.toLowerCase();
  const member = await ensureMember(ctx, ctx.db, seller);
  const auth = seedAuth(member.id, seller, false);
  let listings = 0;
  if ((await listOwnListings(ctx, auth)).length === 0) {
    for (const listing of SEED_LISTINGS) {
      await withTransaction(ctx.db, (tx) => createListing(ctx, tx, auth, listing));
      listings += 1;
    }
  }
  return `seed: ${profiles} demo profiles and ${listings} listings created (existing ones kept)`;
}

// idempotent
export async function seedDemoData(
  config: AppConfig,
  manifest: DeploymentManifest,
  connection: DbConnectionConfig,
): Promise<string> {
  const ctx = await buildContext(config, manifest, connection);
  try {
    return await seed(ctx);
  } finally {
    ctx.chain.provider.destroy();
    await ctx.db.end();
  }
}
