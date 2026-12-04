// One scorer per Hedera world config, shared by the agents (testnet:demo, agents:serve), testnet:sybil and the
// dashboard, so every reader scores with the same source, params and first-funder rule.
import { defaultParams, logFunders, Scorer, type ChainSource, type Reader } from "@recourse/scorer";
import type { WorldConfig } from "@recourse/shared/world";
import { entityIdOf } from "./ids";
import { mirrorFunders, type Mirror } from "./mirror";

export function worldScorer(world: WorldConfig, reader: Reader, mirror: Mirror, cacheMs = 5000) {
  const src: ChainSource = {
    reader,
    escrow: world.escrow,
    token: world.token,
    identityRegistry: world.identityRegistry,
    reputationRegistry: world.reputationRegistry,
    fromBlock: BigInt(world.fromBlock),
    // Hashio caps an address-filtered eth_getLogs by time (300k blocks, about 8 days, is refused; 200k passes), so
    // 100k blocks (about 3 days) per call keeps a week-long scan to a few calls.
    logChunk: 100_000n,
  };
  const params = defaultParams(world.tokenDecimals, {
    trustedEvaluators: world.trustedEvaluators,
    ignoreFunders: world.ignoreFunders,
    demoAgentExemptions: world.agents.filter((a) => a.demoAgent).map((a) => a.address),
  });
  // HTS tokens: first funders from the mirror node (faucet transfers are not EVM logs). A plain ERC-20 (the D-012
  // demo token): its Transfer logs from the escrow's deploy block.
  const funders = entityIdOf(world.token) ? mirrorFunders(mirror, world.token, world.escrow) : logFunders(src, BigInt(world.fromBlock));
  return { scorer: new Scorer(src, params, funders, cacheMs), src, params };
}
