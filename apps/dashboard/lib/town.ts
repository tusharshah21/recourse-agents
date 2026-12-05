// The market town's event list (brief 3.9): every step of every job in the scored token, and every ERC-8004 review
// the grounded score ignores, ordered by Hedera block. Nothing here is invented: each event is a chain log, and a
// settlement carries the seller's grounded score just before and just after it, computed from the same receipts.
import { computeScores, Outcome, type Classified, type ExplainedFeedback, type JobView, type ScoreParams } from "@recourse/scorer";
import { getAddress, isAddress, type Address, type Hex } from "viem";

export type TownKind = "created" | "delivered" | "released" | "refunded" | "vouch" | "refusal";

export interface TownEvent {
  key: string;
  kind: TownKind;
  block: number;
  buyer: Address; // the payer, or the reviewer for a vouch, or the refused buyer
  seller: Address;
  jobId?: Hex;
  amount?: string; // token base units
  tx?: string; // EVM tx hash
  link?: string; // HashScan page of an HCS record (refusals)
  reason?: string;
  value?: number; // a review's value (0..100)
  scoreBefore?: number;
  scoreAfter?: number;
  /** The confidence label that goes with scoreBefore and scoreAfter. */
  labelBefore?: string;
  labelAfter?: string;
  /** Vouches: the seller's raw ERC-8004 score (plain mean of every review) and review count just before and after. */
  rawBefore?: number | null;
  rawAfter?: number;
  reviewsAfter?: number;
}

/** How the escrow's fee recipient (our deployer) is named wherever it appears. */
export const OPERATOR_LABEL = "Recourse operator (deployer, fee recipient)";
/** The operator wallet only ever buys as the hosted demo's second naive scam victim (testnet:demo --hosted, D-019). */
export const OPERATOR_BUYER_LABEL = "naive demo buyer 2 (operator wallet)";
/** Only our demo writes refusals (D-024): its third buyer, a fresh wallet each run with the minimum score set. */
export const REFUSED_BUYER_LABEL = "demo buyer 3 (minimum score set)";

/**
 * Feature flag, on by default: the town with one character per job and the pages as buildings. NEXT_PUBLIC_TOWN_PLACES=off
 * restores the earlier home page and the standalone pages under "Under the hood". ponytail: build-time (NEXT_PUBLIC_ is
 * inlined), so flipping it needs a redeploy.
 */
export const PLACES_ON = process.env.NEXT_PUBLIC_TOWN_PLACES !== "off";
/** The guided tour over the full-screen town (an overlay only); NEXT_PUBLIC_TOUR=off removes it. */
export const TOUR_ON = PLACES_ON && process.env.NEXT_PUBLIC_TOUR !== "off";

/** Full-screen town (PLACES_ON): height of the bar above the map (Places, replay label, Replay/Live, full screen). */
export const TOP_BAR = 44;

/**
 * Where the 20 x 13-tile map (320 x 208 art pixels) sits on a w x h canvas of device pixels: the largest whole zoom k
 * (device px per art pixel, so the pixels stay crisp, also on 125% and 150% screens) at which it fits under the top
 * bar, and its top-left corner, centred. Shared by the scene (camera) and React (the overlays, which divide by dpr).
 */
export function townLayout(w: number, h: number, dpr = 1) {
  const bar = Math.ceil(TOP_BAR * dpr);
  const k = Math.max(2, Math.floor(Math.min(w / 320, (h - bar) / 208)));
  return { k, ox: Math.floor((w - 320 * k) / 2), oy: bar + Math.max(0, Math.floor((h - bar - 208 * k) / 2)) };
}

/** The canvas size in device pixels for a CSS size. */
export const devicePx = (css: number, dpr: number) => Math.floor(css * dpr);

/** The pages as buildings in the town, by route; x is the building's centre in tiles (the map is 20 wide). */
export const PLACES = {
  pnl: { building: "Bank", title: "Diligence P&L", x: 2.5 },
  feed: { building: "Ledger office", title: "Live jobs", x: 6 },
  how: { building: "Notice board", title: "How the score works", x: 8.5 },
  agents: { building: "Registry", title: "Agents", x: 13.5 },
  sybil: { building: "Watchtower", title: "Sybil attack", x: 17.5 },
} as const;
export type Place = keyof typeof PLACES;

export interface TownAgent {
  name: string;
  role: string;
  address: Address;
  ens: string | null;
  ensResolves: boolean | null;
  score: number;
  label: string;
  confidence: number;
  /** Raw ERC-8004 score (plain mean of every review, null with none), its review count, and how many it ignores. */
  raw: number | null;
  reviews: number;
  ignoredReviews: number;
  erc8004Id: string | null;
  /** ENSIP-25 checked both ways (null for our buyers, which have no ENS name). */
  ensip25: Ensip25 | null;
  links: { account: string; ens: string | null };
  /** For the side panel; null for our buyers. */
  detail: AgentDetail | null;
}

/** registry: the ERC-8004 card's ENS service names this ENS name. ens: the name's agent-registration record for this registry entry is set. */
export interface Ensip25 {
  registry: boolean;
  ens: boolean;
}

/** The ENS name an ERC-8004 card claims through its "ENS" service (EIP-8004 registration-v1), or null. Our cards are data: URIs. */
export function cardEnsName(agentURI: string): string | null {
  const m = /^data:application\/json;base64,(.+)$/.exec(agentURI);
  if (!m) return null; // ponytail: only data: cards are read; fetch http(s) cards if ours ever move off chain
  try {
    const card = JSON.parse(atob(m[1]!)) as { services?: { name?: string; endpoint?: string }[] };
    return card.services?.find((s) => s.name === "ENS")?.endpoint ?? null;
  } catch {
    return null;
  }
}

export interface AgentDetail {
  released: number;
  rejected: number;
  noDelivery: number;
  sameOperator: number;
  excluded: number;
  costToFake: { rawUsd: number | null; groundedUsd: number | null; requirement: string };
  /** Its last receipts as seller or buyer, newest first. Amounts in token base units. */
  receipts: { jobId: Hex; sold: boolean; counterparty: Address; amount: string; outcome: number; at: number; tx: string | null }[];
  /** Diligence only: its books from escrow receipts, token base units. */
  pnl: { outsideRevenue: string; demoRevenue: string; costs: string; net: string } | null;
}

export interface ReplaySegment {
  kind: "sybil" | "run";
  /** The key of the segment's first event, and that event's consensus time (ms). */
  firstKey: string;
  at: number | null;
  /** Each agent's grounded score and confidence label at that time (from the receipts settled before it), by lowercase address. */
  scores: Record<string, { score: number; label: string }>;
}

/** What GET /town/data returns. */
export interface TownData {
  at: number;
  /** Consensus time (ms) of the newest event, for the live view's idle state. */
  lastEventAt: number | null;
  /** The default replay: the latest run, after the latest Sybil attack when that came before it (replayPlan). */
  replay: { keys: string[]; segments: ReplaySegment[] };
  tokenSymbol: string;
  tokenDecimals: number;
  /** HashScan: the escrow contract page, and the prefixes an account or a transaction hash is appended to. */
  links: { escrow: string; account: string; tx: string };
  agents: TownAgent[];
  /** The escrow's fee recipient (our deployer), or null if it could not be read. */
  operator: Address | null;
  events: TownEvent[];
}

const PHASE: Record<TownKind, number> = { created: 0, delivered: 1, released: 2, refunded: 2, vouch: 3, refusal: 4 };
const REFUND_REASON: Record<number, string> = { [Outcome.RefundedNoDelivery]: "nothing delivered", [Outcome.RefundedRejected]: "rejected by the verifier" };

export interface Standing {
  score: number;
  label: string;
  raw: number | null;
  reviews: number;
}

/**
 * What the town starts from. Live (`queue` null): every agent as it is now, nothing queued (only new events play).
 * Replay: the queue, with each seller at its grounded score just before its first settlement in it, and its raw score
 * and review count just before its first replayed review.
 */
export function townStart(d: Pick<TownData, "agents">, queue: TownEvent[] | null): { standing: Record<string, Standing>; queue: TownEvent[] } {
  const standing = Object.fromEntries(d.agents.map((a) => [a.address.toLowerCase(), { score: a.score, label: a.label, raw: a.raw, reviews: a.reviews }]));
  if (queue === null) return { standing, queue: [] };
  for (const e of [...queue].reverse()) {
    const s = standing[e.seller.toLowerCase()];
    if (!s) continue;
    if (e.scoreBefore !== undefined) [s.score, s.label] = [e.scoreBefore, e.labelBefore ?? s.label];
    if (e.rawBefore !== undefined && e.reviewsAfter !== undefined) [s.raw, s.reviews] = [e.rawBefore, e.reviewsAfter - 1];
  }
  return { standing, queue };
}

/**
 * The default replay: the latest run (the newest cluster of job and refusal events, consecutive ones less than `gap`
 * blocks apart), and before it the latest cluster of ignored reviews (a Sybil attack) when that came before the run.
 * ponytail: clusters by block gap; a run with a pause longer than `gap` blocks would be cut, widen `gap` if so.
 */
export function replayPlan(events: TownEvent[], gap = 900): { keys: string[]; segments: { kind: "sybil" | "run"; firstKey: string; block: number }[] } {
  const cluster = (list: TownEvent[]) => {
    let i = list.length - 1;
    while (i > 0 && list[i]!.block - list[i - 1]!.block < gap) i--;
    return list.slice(i);
  };
  const jobs = events.filter((e) => e.kind !== "vouch");
  const run = jobs.length ? cluster(jobs) : [];
  const from = run[0]?.block ?? Infinity;
  const sybil = cluster(events.filter((e) => e.kind === "vouch" && e.block < from));
  const inRun = events.filter((e) => e.block >= from); // reviews posted during the run play in it
  const segments = [...(sybil.length ? [{ kind: "sybil" as const, firstKey: sybil[0]!.key, block: sybil[0]!.block }] : []), ...(run.length ? [{ kind: "run" as const, firstKey: run[0]!.key, block: from }] : [])];
  return { keys: [...sybil, ...inRun].map((e) => e.key), segments };
}

/**
 * Firewall refusals from the decisions topic (D-024): a refusal moves no money, so it has no escrow event. Messages
 * that are not a refusal of one of our sellers are skipped. `link` opens the message on HashScan.
 */
export function townRefusals(messages: { seq: number; text: string }[], sellers: Address[], link: (seq: number) => string): TownEvent[] {
  const ours = new Set(sellers.map((a) => getAddress(a)));
  const out: TownEvent[] = [];
  for (const m of messages) {
    let r: { kind?: unknown; buyer?: unknown; seller?: unknown; block?: unknown; refusedBy?: unknown };
    try {
      r = JSON.parse(m.text) as typeof r;
    } catch {
      continue;
    }
    if (r.kind !== "refusal" || typeof r.buyer !== "string" || typeof r.seller !== "string" || typeof r.block !== "number" || !isAddress(r.seller) || !isAddress(r.buyer)) continue;
    if (!ours.has(getAddress(r.seller))) continue;
    const by = Array.isArray(r.refusedBy) ? r.refusedBy.join(", ") : "firewall";
    out.push({ key: `refusal:${m.seq}`, kind: "refusal", block: r.block, buyer: getAddress(r.buyer), seller: getAddress(r.seller), reason: `refused by ${by}`, link: link(m.seq) });
  }
  return out;
}

const at2 = (before: { score: number; label: string }, after: { score: number; label: string }) => ({
  scoreBefore: before.score,
  labelBefore: before.label,
  scoreAfter: after.score,
  labelAfter: after.label,
});

/** `sellers`: our agents; reviews of anyone else's agent (the ERC-8004 registry is shared) are left out. */
export function townEvents(jobs: JobView[], rows: Classified[], feedback: ExplainedFeedback[], o: { token: Address; params: ScoreParams; sellers: Address[]; refusals?: TownEvent[] }): TownEvent[] {
  const token = getAddress(o.token);
  const ours = new Set(o.sellers.map((a) => getAddress(a)));
  const at = new Map(rows.map((r) => [r.jobId.toLowerCase(), r.at]));
  const scoreAt = (seller: Address, t: number, inclusive: boolean) => {
    const g = computeScores(
      rows.filter((r) => (inclusive ? r.at <= t : r.at < t)),
      o.params,
      t,
    ).scoreOf(seller);
    return { score: Number(g.score.toFixed(1)), label: g.label };
  };
  const out: TownEvent[] = [];
  for (const j of jobs) {
    if (getAddress(j.token) !== token) continue;
    const base = { buyer: j.buyer, seller: j.seller, jobId: j.jobId, amount: j.amount.toString() };
    out.push({ key: `created:${j.jobId}`, kind: "created", block: Number(j.created.block), tx: j.created.tx, ...base });
    if (j.delivered) out.push({ key: `delivered:${j.jobId}`, kind: "delivered", block: Number(j.delivered.block), tx: j.delivered.tx, ...base });
    const s = j.settled;
    if (!s) continue;
    const released = s.outcome === Outcome.Released;
    const t = at.get(j.jobId.toLowerCase());
    out.push({
      key: `settled:${j.jobId}`,
      kind: released ? "released" : "refunded",
      block: Number(s.block),
      tx: s.tx,
      ...base,
      ...(released ? {} : { reason: REFUND_REASON[s.outcome] ?? `outcome ${s.outcome}` }),
      ...(t === undefined ? {} : at2(scoreAt(j.seller, t, false), scoreAt(j.seller, t, true))),
    });
  }
  // Raw score after each review: the plain mean of every review of that agent so far, counted or not (rawScore).
  const tally = new Map<Address, { sum: number; n: number }>();
  for (const f of [...feedback].sort((a, b) => a.row.order - b.row.order)) {
    const agent = getAddress(f.row.agent);
    if (!ours.has(agent)) continue;
    const t = tally.get(agent) ?? { sum: 0, n: 0 };
    const rawBefore = t.n ? t.sum / t.n : null;
    t.sum += f.row.value;
    t.n++;
    tally.set(agent, t);
    if (f.counts) continue;
    out.push({ key: `vouch:${f.row.order}`, kind: "vouch", block: Math.floor(f.row.order / 1e6), buyer: f.row.client, seller: f.row.agent, value: f.row.value, reason: f.reason, rawBefore, rawAfter: t.sum / t.n, reviewsAfter: t.n });
  }
  out.push(...(o.refusals ?? []));
  return out.sort((a, b) => a.block - b.block || PHASE[a.kind] - PHASE[b.kind] || a.key.localeCompare(b.key));
}
