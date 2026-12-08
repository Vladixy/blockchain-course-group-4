import { z } from "zod";
import { MAX_UINT128, PAGINATION } from "../constants/index.ts";

export const addressSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/, "Expected a 20-byte hex address")
  .transform((value) => value.toLowerCase());

export const bytes32Schema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "Expected a 32-byte hex value")
  .transform((value) => value.toLowerCase());

export const signatureSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{130}$/, "Expected a 65-byte signature");

export const uuidSchema = z.uuid();

// bounded to uint128 like the contract
export const positiveWeiSchema = z
  .string()
  .regex(/^[1-9][0-9]{0,38}$/, "Expected a positive base-10 wei amount")
  .refine((value) => BigInt(value) <= MAX_UINT128, "Amount exceeds uint128");

export const weiSchema = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,38})$/, "Expected a base-10 wei amount")
  .refine((value) => BigInt(value) <= MAX_UINT128, "Amount exceeds uint128");

export const secondsSchema = z.number().int().positive();

export const paginationQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(PAGINATION.maxLimit).default(PAGINATION.defaultLimit),
});

export const idParamSchema = z.object({ id: uuidSchema });
export const addressParamSchema = z.object({ address: addressSchema });

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  // indexer progress when built
  indexedBlock: number;
}

// eslint-disable-next-line no-control-regex -- the rule exists to reject exactly these
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;

// newline and tab allowed
export function boundedText(min: number, max: number) {
  return z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((value) => !CONTROL_CHARACTERS.test(value), "Control characters are not allowed");
}
