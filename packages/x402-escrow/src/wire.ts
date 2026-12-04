import { address } from "@recourse/shared";
import type { Hex } from "viem";
import { z } from "zod";
import { hex32, serviceSpec, signature, uintString } from "./spec";

export const X402_VERSION = 1;
export const PAYMENT_HEADER = "x-payment";
export const PAYMENT_RESPONSE_HEADER = "x-payment-response";

/** The `escrow` scheme's payment requirement, one entry of a 402 body's `accepts` (PE-D-019). */
export const escrowRequirement = z.object({
  scheme: z.literal("escrow"),
  network: z.string(), // CAIP-2, e.g. eip155:296
  chainId: z.number().int().positive(),
  escrow: address,
  token: address,
  amount: uintString, // base units
  seller: address,
  evaluator: address,
  deadlineSeconds: z.number().int().positive(),
  reviewWindowSeconds: z.number().int().positive(),
  resource: z.url(),
  description: z.string(),
  mimeType: z.string(),
  spec: serviceSpec,
  specHash: hex32,
});
export type EscrowRequirement = z.infer<typeof escrowRequirement>;

export const paymentRequired = z.object({
  x402Version: z.literal(X402_VERSION),
  error: z.string(),
  accepts: z.array(z.unknown()),
});

/** X-PAYMENT: proof that this request is the buyer (or the verifier) of a funded job (PE-D-024). */
export const paymentHeader = z.object({
  x402Version: z.literal(X402_VERSION),
  scheme: z.literal("escrow"),
  chainId: z.number().int().positive(),
  jobId: hex32,
  txHash: hex32.optional(),
  auth: signature,
});
export type PaymentHeader = z.infer<typeof paymentHeader>;

/** X-PAYMENT-RESPONSE: the seller's signed statement of what it delivered (PE-D-019). */
export const paymentResponse = z.object({
  jobId: hex32,
  deliveryTx: hex32,
  responseHash: hex32,
  signature: signature,
});
export type PaymentResponse = z.infer<typeof paymentResponse>;

export function encodeHeader(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

export function decodeHeader<T extends z.ZodType>(raw: string, schema: T): z.infer<T> {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
  } catch {
    throw new Error("header is not base64 JSON");
  }
  return schema.parse(json);
}

/** Message the buyer (or verifier) signs to read a job's response. */
export function claimMessage(jobId: Hex): string {
  return `recourse:v1:claim:${jobId.toLowerCase()}`;
}

/** Message the seller signs over what it delivered. */
export function deliveryMessage(jobId: Hex, responseHash: Hex): string {
  return `recourse:v1:delivery:${jobId.toLowerCase()}:${responseHash.toLowerCase()}`;
}
