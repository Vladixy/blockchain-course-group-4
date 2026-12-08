import { z } from "zod";
import { TEXT_LIMITS } from "../constants/index.ts";
import { boundedText } from "./primitives.ts";

export const patchProfileSchema = z.object({
  displayName: boundedText(1, TEXT_LIMITS.displayName),
  bio: boundedText(0, TEXT_LIMITS.bio),
});
export type PatchProfileRequest = z.infer<typeof patchProfileSchema>;

export const legalIdentitySchema = z.object({
  legalName: boundedText(2, TEXT_LIMITS.legalName),
  country: boundedText(2, TEXT_LIMITS.country),
  contactEmail: z.email().max(TEXT_LIMITS.email),
});
export type LegalIdentity = z.infer<typeof legalIdentitySchema>;

export interface ProfileDto {
  wallet: string;
  displayName: string;
  bio: string;
  isArbitrator: boolean;
  reviewSummary: { count: number; averageRating: number | null };
}

export interface LegalIdentityDto {
  identity: LegalIdentity | null;
}
