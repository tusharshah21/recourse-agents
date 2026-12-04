// The Hedera testnet agents service, shared by testnet:demo (agents on this machine, Q20) and agents:serve (hosted).
import { buyerPolicy, startAgents } from "@recourse/agents";
import { mirrorFunders } from "@recourse/hedera";
import { Scorer, defaultParams, type ChainSource } from "@recourse/scorer";
import { createLogger, StaticDirectory } from "@recourse/shared";
import type { WorldConfig } from "@recourse/shared/world";
import type { Upstash } from "@recourse/x402-escrow";
import { parseUnits } from "viem";
import type { Testnet } from "./common";

export interface TestnetAgentsOptions {
  port: number;
  /** Base URL buyers reach the agents at; their 402 terms name it. */
  publicUrl: string;
  /** Agents on this machine over http (Q20): relaxes the https and private-address checks. Never when hosted. */
  local: boolean;
  dataDir?: string;
  kv?: Upstash;
  logLevel?: "debug" | "info" | "warn" | "error";
}

export async function startTestnetAgents(t: Testnet, world: WorldConfig, o: TestnetAgentsOptions) {
  const log = createLogger("agents", o.logLevel ?? "info");
  const base = o.publicUrl.replace(/\/$/, "");
  const directory = new StaticDirectory(
    world.agents.filter((a) => a.role !== "buyer").map((a) => ({ name: a.name, address: a.address, endpoint: `${base}/${a.name}` })),
  );
  const src: ChainSource = {
    reader: t.reader,
    escrow: world.escrow,
    token: world.token,
    identityRegistry: world.identityRegistry,
    reputationRegistry: world.reputationRegistry,
    fromBlock: BigInt(world.fromBlock),
    logChunk: 1000n, // the Hedera JSON-RPC relay caps eth_getLogs ranges
  };
  const params = defaultParams(6, {
    trustedEvaluators: world.trustedEvaluators,
    ignoreFunders: world.ignoreFunders,
    demoAgentExemptions: world.agents.filter((a) => a.demoAgent).map((a) => a.address),
  });
  const scorer = new Scorer(src, params, mirrorFunders(t.mirror, world.token, world.escrow), 5000);
  const policy = buyerPolicy({
    mode: "testnet",
    chainId: 296,
    escrow: world.escrow,
    token: world.token,
    evaluators: world.trustedEvaluators,
    perCallCap: parseUnits(t.env.BUYER_PER_CALL_CAP, 6),
    dailyCap: parseUnits(t.env.BUYER_DAILY_CAP, 6),
    minGroundedScore: t.env.BUYER_MIN_GROUNDED_SCORE,
    quoteMedianMultiplier: t.env.BUYER_QUOTE_MEDIAN_MULTIPLIER,
    allowInsecureHttp: o.local, // Q20
  });
  const agents = await startAgents({
    port: o.port,
    publicUrl: base,
    chainId: 296,
    reader: t.reader,
    escrow: world.escrow,
    token: world.token,
    wallets: { diligence: t.wallet("DILIGENCE"), prober: t.wallet("PROBER"), shady: t.wallet("SHADY"), judge: t.wallet("JUDGE") },
    directory,
    scorer,
    dataDir: o.dataDir,
    kv: o.kv,
    canReceive: t.canReceive,
    allowLocal: o.local, // Q20
    prices: { diligence: parseUnits(t.env.DILIGENCE_PRICE, 6), prober: parseUnits(t.env.PROBER_PRICE, 6), shady: 30_000n },
    maxSanePrice: 1_000_000n,
    balanceFloor: parseUnits(t.env.DILIGENCE_BALANCE_FLOOR, 6),
    diligencePolicy: policy,
    log,
  });
  return { agents, directory, scorer, policy, log };
}
