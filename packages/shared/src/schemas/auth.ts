import { z } from "zod";
import { addressSchema, signatureSchema, uuidSchema } from "./primitives.ts";

export const challengeRequestSchema = z.object({
  address: addressSchema,
  chainId: z.number().int().positive(),
});
export type ChallengeRequest = z.infer<typeof challengeRequestSchema>;

export const verifyRequestSchema = z.object({
  challengeId: uuidSchema,
  message: z.string().min(1).max(2000),
  signature: signatureSchema,
});
export type VerifyRequest = z.infer<typeof verifyRequestSchema>;

export interface ChallengeDto {
  challengeId: string;
  message: string;
  expiresAt: string;
}

export interface SessionUserDto {
  id: string;
  wallet: string;
  displayName: string;
  isModerator: boolean;
  isArbitrator: boolean;
  isTreasury: boolean;
  hasLegalIdentity: boolean;
}

export interface SessionDto {
  user: SessionUserDto;
  deploymentId: string;
  csrfToken: string;
  expiresAt: string;
}
