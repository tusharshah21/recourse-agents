import { address } from "@recourse/shared";
import { keccak256, stringToBytes, type Hex } from "viem";
import { z } from "zod";

export const uintString = z.string().regex(/^\d+$/, "expected a non-negative integer string");
export const hex32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "expected 32 bytes of hex")
  .transform((v) => v.toLowerCase() as Hex);
export const signature = z
  .string()
  .regex(/^0x[0-9a-fA-F]{130}$/, "expected a 65-byte signature")
  .transform((v) => v as Hex);

/**
 * Exactly what is being bought. Its hash goes onchain with the payment (PE-D-019), binding the request to the
 * price and the payee: a seller cannot swap the resource, and a buyer cannot claim it paid for something else.
 */
export const serviceSpec = z.object({
  method: z.literal("GET"),
  resource: z.url(),
  schema: z.string().min(1),
  params: z.record(z.string(), z.string()),
  seller: address,
  token: address,
  amount: uintString,
});
export type ServiceSpec = z.infer<typeof serviceSpec>;

/** JSON with object keys sorted at every level, so both sides hash identical bytes. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

/** keccak256 of the canonical JSON of the normalised spec (addresses checksummed). */
export function hashSpec(spec: ServiceSpec): Hex {
  return keccak256(stringToBytes(canonicalJson(serviceSpec.parse(spec))));
}
