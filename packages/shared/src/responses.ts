import { z } from "zod";
import { address } from "./env";

/** Response schema ids. A paid route names one in its spec, and the verifier checks deliveries against it. */
export const SCHEMA = {
  diligenceReport: "diligence-report/v1",
  proberCheck: "prober-check/v1",
} as const;

export const confidenceLabel = z.enum(["insufficient evidence", "low", "medium", "high"]);
export type ConfidenceLabel = z.infer<typeof confidenceLabel>;

/** What the prober sells: is an agent's endpoint live, are its 402 terms sane, does its payee match the directory. */
export const proberCheck = z.object({
  schema: z.literal(SCHEMA.proberCheck),
  target: z.string().min(1), // exactly as requested: a name or an address
  address: address,
  endpoint: z.string().nullable(),
  live: z.boolean(),
  latencyMs: z.number().nonnegative().nullable(),
  quote: z
    .object({ amount: z.string().regex(/^\d+$/), token: address, seller: address, escrow: address })
    .nullable(),
  payeeMatches: z.boolean().nullable(),
  priceSane: z.boolean().nullable(),
  notes: z.array(z.string()),
  checkedAt: z.number().int().positive(),
});
export type ProberCheck = z.infer<typeof proberCheck>;

/** What Diligence sells: a trust report on one agent. */
export const diligenceReport = z.object({
  schema: z.literal(SCHEMA.diligenceReport),
  query: z.string().min(1), // exactly as requested: a name or an address
  agent: z.object({ address: address, name: z.string().nullable() }),
  grounded: z.object({
    score: z.number().min(0).max(100),
    confidence: z.number().min(0).max(1),
    label: confidenceLabel,
    countedReceipts: z.number().int().nonnegative(),
    excludedReceipts: z.number().int().nonnegative(),
    independentCounterparties: z.number().int().nonnegative(),
    sameOperatorReceipts: z.number().int().nonnegative(),
  }),
  raw: z.object({ score: z.number().nullable(), feedbackCount: z.number().int().nonnegative() }),
  costToFake: z.object({
    groundedUsd: z.number().nonnegative().nullable(),
    rawUsd: z.number().nonnegative().nullable(),
    requirement: z.string(),
  }),
  liveness: proberCheck.nullable(),
  risk: z.enum(["low", "medium", "high", "unknown"]),
  evidenceNote: z.string().nullable(),
  generatedAt: z.number().int().positive(),
});
export type DiligenceReport = z.infer<typeof diligenceReport>;
