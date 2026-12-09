import { randomBytes } from "node:crypto";
import { parseEther } from "ethers";
import type { CreateListingRequest, LegalIdentity, ListingDto } from "@group4/shared";
import { TestUser } from "./client.ts";
import type { TestApp } from "./environment.ts";

/** A distinctive fictitious identity, so a test can search any response for its parts. */
export function uniqueIdentity(label: string): LegalIdentity {
  const tag = randomBytes(4).toString("hex");
  return {
    legalName: `${label} Testperson ${tag}`,
    country: `Testland ${tag}`,
    contactEmail: `${label.toLowerCase().replace(/[^a-z0-9]/g, "")}.${tag}@example.org`,
  };
}

export interface FreshMemberOptions {
  /** Display name; a random one by default. */
  displayName?: string;
  /** The declared legal identity, or null to declare none. A unique one by default. */
  identity?: LegalIdentity | null;
  /** Create an active listing offering both licence modes. */
  listing?: boolean;
}

export interface FreshMember {
  user: TestUser;
  identity: LegalIdentity | null;
}

/**
 * A new funded wallet that is signed in, has a public profile and (unless told otherwise) a
 * declared legal identity. Fresh members keep tests apart: their balances start at zero and
 * their per-hour upload allowance is their own.
 */
export async function freshMember(
  app: TestApp,
  options: FreshMemberOptions = {},
): Promise<FreshMember> {
  const user = await TestUser.fresh(app);
  await user.login();
  const tag = randomBytes(3).toString("hex");
  await user.call(
    "PATCH",
    "myProfile",
    {},
    { body: { displayName: options.displayName ?? `Tester ${tag}`, bio: "Test member" } },
  );
  const identity =
    options.identity === undefined ? uniqueIdentity(`Member${tag}`) : options.identity;
  if (identity !== null) await user.call("PUT", "myLegalIdentity", {}, { body: identity });
  if (options.listing === true) await createListing(user);
  return { user, identity };
}

/** A fresh seller with an active listing that offers both modes. */
export async function freshSeller(
  app: TestApp,
  options: Omit<FreshMemberOptions, "listing"> = {},
): Promise<TestUser> {
  return (await freshMember(app, { ...options, listing: true })).user;
}

export async function freshBuyer(
  app: TestApp,
  options: Omit<FreshMemberOptions, "listing"> = {},
): Promise<TestUser> {
  return (await freshMember(app, options)).user;
}

/** A fresh buyer and a fresh seller with a listing: two parties with clean balances. */
export async function freshPair(app: TestApp): Promise<{ buyer: TestUser; seller: TestUser }> {
  const seller = await freshSeller(app);
  const buyer = await freshBuyer(app);
  return { buyer, seller };
}

export async function createListing(
  seller: TestUser,
  overrides: Partial<CreateListingRequest> = {},
): Promise<ListingDto> {
  const body: CreateListingRequest = {
    title: `Test commission ${randomBytes(3).toString("hex")}`,
    description: "A listing created by the integration tests.",
    offersExclusive: true,
    offersResale: true,
    exclusivePriceWei: parseEther("0.5").toString(),
    resalePriceWei: parseEther("0.2").toString(),
    status: "ACTIVE",
    ...overrides,
  };
  return seller.call<ListingDto>("POST", "listings", {}, { body, expect: 201 });
}
