// Everything the dashboard shows comes from chain through the same scorer and indexer the agents use (PE-D-033):
// the world config (RECOURSE_WORLD_JSON on Vercel, else a file) names the escrow, token, registries and agents.
// Server-only: no keys, no client chain code.
import { join } from "node:path";
import { hashscan, Mirror, worldScorer } from "@recourse/hedera";
import { computeScores, explainFeedback, pnl, readJobs } from "@recourse/scorer";
import { erc7930, hederaChain, sepoliaChain } from "@recourse/shared";
import { loadWorld, type WorldConfig } from "@recourse/shared/world";
import { createPublicClient, getAddress, http, keccak256, parseAbi, toHex, type Address } from "viem";
import { swr } from "./swr";
import { cardEnsName, OPERATOR_BUYER_LABEL, replayPlan, type Ensip25, townEvents, townRefusals, type TownAgent, type TownData } from "./town";

// An empty variable (as Vercel and shells can leave them) means "use the default", hence `||`, not `??`.
const env = (key: string, fallback: string) => process.env[key] || fallback;
// Chain and ENS reads are shared by every request for this long, then refreshed behind the response.
export const CACHE_SECONDS = Number(env("DASHBOARD_CACHE_SECONDS", "45"));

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

let chainCtx: ({ reader: ReturnType<typeof createPublicClient>; mirror: Mirror } & ReturnType<typeof worldScorer>) | undefined;
function chain() {
  if (!chainCtx) {
    const w = world();
    const reader = createPublicClient({ chain: hederaChain(w.rpcUrl), transport: http(w.rpcUrl, { timeout: 30_000 }) });
    const mirror = new Mirror(env("HEDERA_MIRROR_URL", "https://testnet.mirrornode.hedera.com"));
    chainCtx = { reader, mirror, ...worldScorer(w, reader, mirror) };
  }
  return chainCtx;
}

export const link = hashscan;
export const isDemoToken = (w: WorldConfig) => /demo/i.test(w.tokenSymbol);
/** The escrow's fee recipient, which is our deployer; null if the read fails (it then shows as a bare address). */
const operator = swr(
  () => chain().reader.readContract({ address: world().escrow, abi: parseAbi(["function feeRecipient() view returns (address)"]), functionName: "feeRecipient" }).catch(() => null),
  CACHE_SECONDS * 1000,
);
/**
 * Our agent's name, or null for anyone else. The fee recipient (operator) wallet appears in the feed, the Sybil page and
 * the P&L only as a buyer, so it is named as the demo buyer it was; the P&L's fee line names it as fee recipient itself.
 */
export async function nameOf(a: Address) {
  const agent = getWorld()?.agents.find((x) => getAddress(x.address) === getAddress(a));
  if (agent) return agent.name;
  if (!getWorld()) return null;
  const op = (await operator()).value;
  return op && getAddress(op) === getAddress(a) ? OPERATOR_BUYER_LABEL : null;
}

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
  score: string | null;
  updated: string | null;
  scorerKeys: Record<string, boolean> | null;
  ensip25: Ensip25 | null;
}

const identityAbi = parseAbi(["function tokenURI(uint256 agentId) view returns (string)"]);
/**
 * ENSIP-25 both ways for one registry entry: its ERC-8004 card (on Hedera) claims `name` through its ENS service, and
 * `name` carries the agent-registration record for that entry (on Sepolia). Null without an ERC-8004 id.
 */
async function ensip25Of(id: number | null, name: string, ur: { name: string }): Promise<Ensip25 | null> {
  if (id === null) return null;
  const w = world();
  const key = `agent-registration[${erc7930(w.chainId, w.identityRegistry).toLowerCase()}][${id}]`;
  const [uri, record] = await Promise.all([
    chain().reader.readContract({ address: w.identityRegistry, abi: identityAbi, functionName: "tokenURI", args: [BigInt(id)] }).catch(() => null),
    sepolia.getEnsText({ ...ur, key }).catch(() => null),
  ]);
  return { registry: uri !== null && cardEnsName(uri) === name, ens: !!record };
}

async function ensOf(agentName: string, wallet: Address, erc8004Id: number | null): Promise<EnsView> {
  const name = `${agentName}.${ens.parent}`;
  const ur = { name, ...(ens.universalResolver ? { universalResolverAddress: ens.universalResolver } : {}) };
  const [address, score, updated, scorerKeys, ensip25] = await Promise.all([
    sepolia.getEnsAddress(ur).catch(() => null),
    sepolia.getEnsText({ ...ur, key: "recourse.score" }).catch(() => null),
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
    ensip25Of(erc8004Id, name, ur),
  ]);
  return { name, address, matches: !!address && getAddress(address) === getAddress(wallet), score, updated, scorerKeys, ensip25 };
}

const scored = () => world().agents.filter((a) => a.role !== "buyer");
const snap = swr(() => chain().scorer.snapshot(), CACHE_SECONDS * 1000);
const ensAll = swr(async () => Object.fromEntries(await Promise.all(scored().map(async (a) => [a.name, await ensOf(a.name, a.address, a.erc8004Id)] as const))), CACHE_SECONDS * 1000);
const blockTimes = new Map<bigint, number>();
const allJobs = swr(() => readJobs(chain().src), CACHE_SECONDS * 1000);
/** Firewall refusals on the decisions topic (D-024); none when the world names no topic. */
const refusals = swr(async () => {
  const w = world();
  const topic = w.hcsDecisionsTopic;
  if (!topic) return [];
  return townRefusals(await chain().mirror.topicMessages(topic), w.agents.map((a) => a.address), () => link.topic(topic));
}, CACHE_SECONDS * 1000);
const jobs = async () => {
  const { value, at } = await allJobs();
  const list = value.slice(0, 40);
  const missing = [...new Set(list.map((j) => j.created.block))].filter((b) => !blockTimes.has(b));
  await Promise.all(missing.map(async (b) => blockTimes.set(b, Number((await chain().reader.getBlock({ blockNumber: b })).timestamp))));
  return { value: list.map((j) => ({ ...j, at: blockTimes.get(j.created.block)! })), at };
};

/** Every non-buyer agent's scores and ENS view, from one cached snapshot; `at` is when the chain was read. */
export async function scores() {
  const [{ value: s, at }, { value: ensViews }] = await Promise.all([snap(), ensAll()]);
  const rows = scored().map((a) => ({ ...chain().scorer.scoreIn(s, a.address), name: a.name, role: a.role, erc8004Id: a.erc8004Id, ens: ensViews[a.name]! }));
  return { rows, snap: s, at };
}

/** Why each review of `agent` counts or not, newest first, next to its grounded receipts. */
export async function sybilView(agent: Address) {
  const { value: s, at } = await snap();
  const a = getAddress(agent);
  const reviews = explainFeedback(s.feedback, s.book.rows)
    .filter((e) => getAddress(e.row.agent) === a)
    .reverse();
  const receipts = s.book.rows.filter((r) => getAddress(r.seller) === a).reverse();
  return { reviews, receipts, score: chain().scorer.scoreIn(s, a), at };
}

/** The latest 40 jobs, newest first, with consensus times. */
export async function feed() {
  const { value, at } = await jobs();
  return { jobs: value, at };
}

/** The market town's agents and event list (lib/town.ts), from the same cached snapshot and jobs as the pages. */
export async function townData() {
  const w = world();
  const [{ value: s, at }, { value: list }, { value: ensViews }, { value: refused }, { value: op }] = await Promise.all([snap(), allJobs(), ensAll(), refusals(), operator()]);
  const { scorer, params } = chain();
  const explained = explainFeedback(s.feedback, s.book.rows);
  const settleTx = new Map(list.map((j) => [j.jobId.toLowerCase(), j.settled?.tx ?? null]));
  const demo = w.agents.filter((a) => a.demoAgent).map((a) => a.address);
  const agents = w.agents.map((a): TownAgent => {
    const sc = scorer.scoreIn(s, a.address);
    const g = sc.grounded;
    const buyer = a.role === "buyer";
    const name = buyer ? null : `${a.name}.${ens.parent}`;
    const me = getAddress(a.address);
    const receipts = s.book.rows
      .filter((r) => getAddress(r.seller) === me || getAddress(r.buyer) === me)
      .sort((x, y) => x.at - y.at)
      .slice(-5)
      .reverse()
      .map((r) => {
        const sold = getAddress(r.seller) === me;
        return { jobId: r.jobId, sold, counterparty: sold ? r.buyer : r.seller, amount: r.amount.toString(), outcome: r.outcome, at: r.at, tx: settleTx.get(r.jobId.toLowerCase()) ?? null };
      });
    const p = a.role === "diligence" ? pnl(a.address, demo, s.book.rows) : null;
    return {
      name: a.name,
      role: a.role,
      address: a.address,
      ens: name,
      ensResolves: buyer ? null : (ensViews[a.name]?.matches ?? false),
      score: Number(g.score.toFixed(1)),
      label: g.label,
      confidence: g.confidence,
      raw: sc.raw.score,
      reviews: sc.raw.feedbackCount,
      ignoredReviews: explained.filter((f) => !f.counts && getAddress(f.row.agent) === me).length,
      erc8004Id: a.erc8004Id === null ? null : String(a.erc8004Id),
      ensip25: buyer ? null : (ensViews[a.name]?.ensip25 ?? null),
      links: { account: link.account(a.address), ens: name && `https://sepolia.app.ens.domains/${name}` },
      detail: buyer
        ? null
        : {
            released: g.released,
            rejected: g.refundedRejected,
            noDelivery: g.refundedNoDelivery,
            sameOperator: g.sameOperatorReceipts,
            excluded: g.excludedReceipts,
            costToFake: { rawUsd: sc.costToFake.rawUsd, groundedUsd: sc.costToFake.groundedUsd, requirement: sc.costToFake.requirement },
            receipts,
            pnl: p && { outsideRevenue: p.outsideRevenue.toString(), demoRevenue: p.demoRevenue.toString(), costs: p.costs.toString(), net: p.net.toString() },
          },
    };
  });
  const events = townEvents(list, s.book.rows, explained, { token: w.token, params, sellers: w.agents.map((a) => a.address), refusals: refused });
  const plan = replayPlan(events);
  const last = events.at(-1);
  const [lastEventAt, ...segmentTimes] = await Promise.all([last ? timeOf(last.block) : null, ...plan.segments.map((g) => timeOf(g.block))]);
  const data: TownData = {
    at,
    lastEventAt,
    replay: {
      keys: plan.keys,
      segments: plan.segments.map((g, i) => {
        const at = segmentTimes[i] ?? null;
        const t = at === null ? null : at / 1000;
        const book = t === null ? null : computeScores(s.book.rows.filter((r) => r.at < t), params, t);
        const scores = book
          ? Object.fromEntries(
              w.agents.map((a) => {
                const g = book.scoreOf(a.address);
                return [a.address.toLowerCase(), { score: Number(g.score.toFixed(1)), label: g.label }];
              }),
            )
          : {};
        return { kind: g.kind, firstKey: g.firstKey, at, scores };
      }),
    },
    tokenSymbol: w.tokenSymbol,
    tokenDecimals: w.tokenDecimals,
    links: { escrow: link.contract(w.escrow), account: link.account(""), tx: link.tx("") },
    agents,
    operator: op,
    events,
  };
  return data;
}

/** A block's consensus time in ms, cached for good (it never changes); null if the read fails. */
async function timeOf(block: number): Promise<number | null> {
  const b = BigInt(block);
  if (!blockTimes.has(b)) {
    const t = await chain()
      .reader.getBlock({ blockNumber: b })
      .then((x) => Number(x.timestamp))
      .catch(() => null);
    if (t === null) return null;
    blockTimes.set(b, t);
  }
  return blockTimes.get(b)! * 1000;
}

export async function diligencePnl() {
  const d = world().agents.find((a) => a.role === "diligence");
  if (!d) return null;
  const [{ value: s, at }, { value: op }] = await Promise.all([snap(), operator()]);
  return { agent: d, at, operator: op, ...pnl(d.address, world().agents.filter((a) => a.demoAgent).map((a) => a.address), s.book.rows) };
}

export const fmt = (units: bigint) => {
  const w = world();
  const s = (Number(units) / 10 ** w.tokenDecimals).toFixed(w.tokenDecimals > 4 ? 4 : w.tokenDecimals);
  return `${s.replace(/\.?0+$/, "") || "0"} ${isDemoToken(w) ? "tUSD" : w.tokenSymbol}`;
};
export const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;
