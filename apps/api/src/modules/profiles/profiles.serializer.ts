import type { LegalIdentity, LegalIdentityDto, ProfileDto } from "@group4/shared";
import type { UserProfileRow } from "./profiles.repository.ts";

// never includes legal identity
export function toPublicProfile(
  row: UserProfileRow,
  isArbitrator: boolean,
  reviewSummary: ProfileDto["reviewSummary"],
): ProfileDto {
  return {
    wallet: row.wallet,
    displayName: row.display_name,
    bio: row.bio,
    isArbitrator,
    reviewSummary,
  };
}

export function legalIdentityOf(row: UserProfileRow): LegalIdentity | null {
  if (row.legal_name === null || row.country === null || row.contact_email === null) return null;
  return { legalName: row.legal_name, country: row.country, contactEmail: row.contact_email };
}

export function toLegalIdentityDto(row: UserProfileRow): LegalIdentityDto {
  return { identity: legalIdentityOf(row) };
}
