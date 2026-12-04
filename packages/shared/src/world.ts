import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { address } from "./env";

/**
 * Where everything lives, for every reader (agents, scorer, dashboard): written by the local world and by the
 * testnet bootstrap. Addresses and URLs only, never keys.
 */
export const worldConfig = z.object({
  mode: z.enum(["local", "testnet"]),
  chainId: z.number().int().positive(),
  rpcUrl: z.url(),
  explorer: z.enum(["hashscan-testnet"]).nullable(),
  escrow: address,
  token: address,
  tokenSymbol: z.string(),
  tokenDecimals: z.number().int().min(0).max(36),
  identityRegistry: address,
  reputationRegistry: address,
  /** First block the indexer reads (the escrow's deploy block). */
  fromBlock: z.number().int().nonnegative(),
  agents: z.array(
    z.object({
      role: z.enum(["buyer", "diligence", "prober", "shady", "judge", "other"]),
      name: z.string(),
      address: address,
      endpoint: z.string().nullable(),
      /** Our own agents (PE-D-030): their receipts carry the "demo agents (same operator)" label. */
      demoAgent: z.boolean(),
      /** ERC-8004 agentId in the world's Identity registry (testnet:register writes it). */
      erc8004Id: z.number().int().nonnegative().nullable().default(null),
    }),
  ),
  /** Verifiers whose rejections count at full weight (PE-D-027). */
  trustedEvaluators: z.array(address),
  ignoreFunders: z.array(address),
  hcsTopic: z.string().nullable(),
  /** Buyer decisions that leave no escrow event (firewall refusals), recorded by the demo operator (D-024). */
  hcsDecisionsTopic: z.string().nullable().default(null),
  writtenAt: z.string(),
});
export type WorldConfig = z.infer<typeof worldConfig>;

export function readWorld(path: string): WorldConfig | null {
  if (!existsSync(path)) return null;
  return worldConfig.parse(JSON.parse(readFileSync(path, "utf8")));
}

/** The world from `RECOURSE_WORLD_JSON` (hosted: Render, Vercel) or else from a file (local). */
export function loadWorld(path: string, json = process.env.RECOURSE_WORLD_JSON): WorldConfig | null {
  return json?.trim() ? worldConfig.parse(JSON.parse(json)) : readWorld(path);
}
