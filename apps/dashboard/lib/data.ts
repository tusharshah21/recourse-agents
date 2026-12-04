// Everything the dashboard shows comes from chain through the same scorer and indexer the agents use (PE-D-033):
// the world config (RECOURSE_WORLD_JSON on Vercel, else a file) names the escrow, token, registries and agents.
// Server-only: no keys, no client chain code.
import { join } from "node:path";
import { hashscan, Mirror, worldScorer } from "@recourse/hedera";
import { explainFeedback, pnl, readJobs, type AgentScore } from "@recourse/scorer";
import { hederaChain, sepoliaChain } from "@recourse/shared";
import { loadWorld, type WorldConfig } from "@recourse/shared/world";
import { createPublicClient, getAddress, http, keccak256, parseAbi, toHex, type Address } from "viem";

// An empty variable (as Vercel and shells can leave them) means "use the default", hence `||`, not `??`.
const env = (key: string, fallback: string) => process.env[key] || fallback;

// Loaded on first request, never at import: a build (or a deploy whose env is not set yet) must not need the config.
// Pages call getWorld() and render <ConfigMissing /> when it is null.
let loaded: { world: WorldConfig | null } | undefined;
export function getWorld(): WorldConfig | null {
  loaded ??= { world: loadWorld(env("RECOURSE_WORLD_FILE", join(process.cwd(), "../../.recourse/world.testnet.json"))) };
  return loaded.world;
}
function world(): WorldConfig {
  const w = getWorld();
  if (!w) throw new Error("No world config: set RECOURSE_WORLD_JSON (the bootstrap's world JSON) or RECOURSE_WORLD_FILE");
  return w;
}

let chainCtx: ({ reader: ReturnType<typeof createPublicClient> } & ReturnType<typeof worldScorer>) | undefined;
function chain() {
  if (!chainCtx) {
    const w = world();
    const reader = createPublicClient({ chain: hederaChain(w.rpcUrl), transport: http(w.rpcUrl, { timeout: 30_000 }) });
    chainCtx = { reader, ...worldScorer(w, reader, new Mirror(env("HEDERA_MIRROR_URL", "https://testnet.mirrornode.hedera.com"))) };
  }
  return chainCtx;
}

export const link = hashscan;
export const isDemoToken = (w: WorldConfig) => /demo/i.test(w.tokenSymbol);
export const nameOf = (a: Address) => getWorld()?.agents.find((x) => getAddress(x.address) === getAddress(a))?.name ?? null;

// ENS (Sepolia, ENSv2, the contract set the official ENS app reads, D-020): names resolve through viem's default
// (canonical) universal resolver; ENS_UNIVERSAL_RESOLVER overrides it.
export const ens = {
  parent: env("ENS_PARENT_NAME", "recourse-agents.eth"),
  universalResolver: (process.env.ENS_UNIVERSAL_RESOLVER || undefined) as Address | undefined,
  resolver: (process.env.ENS_RESOLVER_ADDRESS || undefined) as Address | undefined,
  scorer: (process.env.ENS_SCORER_ADDRESS || undefined) as Address | undefined,
};
const sepoliaRpc = env("SEPOLIA_RPC_URL", "https://ethereum-sepolia-rpc.publicnode.com");
const sepolia = createPublicClient({ chain: sepoliaChain(sepoliaRpc), transport: http(sepoliaRpc, { timeout: 15_000 }) });
const resolverAbi = parseAbi(["function hasRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)"]);
const ROLE_SET_TEXT = 1n << 4n;
export const SCORER_KEYS = ["recourse.score", "recourse.updated"];

export interface EnsView {
  name: string;
  address: Address | null;
  matches: boolean;
  updated: string | null;
  scorerKeys: Record<string, boolean> | null;
}

export async function ensOf(agentName: string, wallet: Address): Promise<EnsView> {
  const name = `${agentName}.${ens.parent}`;
  const ur = { name, ...(ens.universalResolver ? { universalResolverAddress: ens.universalResolver } : {}) };
  const [address, updated, scorerKeys] = await Promise.all([
    sepolia.getEnsAddress(ur).catch(() => null),
    sepolia.getEnsText({ ...ur, key: "recourse.updated" }).catch(() => null),
    ens.resolver && ens.scorer
      ? Promise.all(
          SCORER_KEYS.map(async (key) => {
            // This resolver version scopes a setter grant by key: resource = keccak256(key) (D-020).
            const resource = BigInt(keccak256(toHex(key)));
            const ok = await sepolia.readContract({ address: ens.resolver!, abi: resolverAbi, functionName: "hasRoles", args: [resource, ROLE_SET_TEXT, ens.scorer!] }).catch(() => false);
            return [key, ok] as const;
          }),
        ).then((entries): Record<string, boolean> => Object.fromEntries(entries))
      : null,
  ]);
  return { name, address, matches: !!address && getAddress(address) === getAddress(wallet), updated, scorerKeys };
}

export async function scores(): Promise<(AgentScore & { name: string; role: string; erc8004Id: number | null })[]> {
  return Promise.all(
    world().agents.filter((a) => a.role !== "buyer").map(async (a) => ({ ...(await chain().scorer.score(a.address)), name: a.name, role: a.role, erc8004Id: a.erc8004Id })),
  );
}

export async function snapshot() {
  return chain().scorer.snapshot();
}

/** Why each review of `agent` counts or not, newest first, next to its grounded receipts. */
export async function sybilView(agent: Address) {
  const s = await chain().scorer.snapshot();
  const a = getAddress(agent);
  const reviews = explainFeedback(s.feedback, s.book.rows)
    .filter((e) => getAddress(e.row.agent) === a)
    .reverse();
  const receipts = s.book.rows.filter((r) => getAddress(r.seller) === a).reverse();
  return { reviews, receipts, score: await chain().scorer.score(a) };
}

const blockTimes = new Map<bigint, number>();
/** Jobs newest first, with consensus times for the ones shown. */
export async function feed(limit = 40) {
  const jobs = (await readJobs(chain().src)).slice(0, limit);
  const missing = [...new Set(jobs.map((j) => j.created.block))].filter((b) => !blockTimes.has(b));
  await Promise.all(missing.map(async (b) => blockTimes.set(b, Number((await chain().reader.getBlock({ blockNumber: b })).timestamp))));
  return jobs.map((j) => ({ ...j, at: blockTimes.get(j.created.block)! }));
}

export async function diligencePnl() {
  const d = world().agents.find((a) => a.role === "diligence");
  if (!d) return null;
  const s = await chain().scorer.snapshot();
  return { agent: d, ...pnl(d.address, world().agents.filter((a) => a.demoAgent).map((a) => a.address), s.book.rows) };
}

export const fmt = (units: bigint) => {
  const w = world();
  const s = (Number(units) / 10 ** w.tokenDecimals).toFixed(w.tokenDecimals > 4 ? 4 : w.tokenDecimals);
  return `${s.replace(/\.?0+$/, "") || "0"} ${isDemoToken(w) ? "tUSD" : w.tokenSymbol}`;
};
export const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;
