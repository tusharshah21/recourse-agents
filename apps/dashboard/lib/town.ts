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
}

/** How the escrow's fee recipient (our deployer) is named wherever it appears. */
export const OPERATOR_LABEL = "Recourse operator (deployer, fee recipient)";
/** The operator wallet only ever buys as the hosted demo's second naive scam victim (testnet:demo --hosted, D-019). */
export const OPERATOR_BUYER_LABEL = "naive demo buyer 2 (operator wallet)";
/** Only our demo writes refusals (D-024): its third buyer, a fresh wallet each run with the minimum score set. */
export const REFUSED_BUYER_LABEL = "demo buyer 3 (minimum score set)";

export interface TownAgent {
  name: string;
  role: string;
  address: Address;
  ens: string | null;
  ensResolves: boolean | null;
  score: number;
  label: string;
  links: { account: string; ens: string | null };
}

/** What GET /town/data returns. */
export interface TownData {
  at: number;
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

/**
 * What the town starts from. Live: every agent's current score, nothing queued (only new events play). Replay: the
 * last `n` events, and each seller's badge at its score just before its first settlement in that window.
 */
export function townStart(d: Pick<TownData, "agents" | "events">, replay: number | null): { scores: Record<string, number>; queue: TownEvent[] } {
  const scores = Object.fromEntries(d.agents.map((a) => [a.address.toLowerCase(), a.score]));
  if (replay === null) return { scores, queue: [] };
  const queue = d.events.slice(-replay);
  for (const e of [...queue].reverse()) if (e.scoreBefore !== undefined) scores[e.seller.toLowerCase()] = e.scoreBefore;
  return { scores, queue };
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

/** `sellers`: our agents; reviews of anyone else's agent (the ERC-8004 registry is shared) are left out. */
export function townEvents(jobs: JobView[], rows: Classified[], feedback: ExplainedFeedback[], o: { token: Address; params: ScoreParams; sellers: Address[]; refusals?: TownEvent[] }): TownEvent[] {
  const token = getAddress(o.token);
  const ours = new Set(o.sellers.map((a) => getAddress(a)));
  const at = new Map(rows.map((r) => [r.jobId.toLowerCase(), r.at]));
  const scoreAt = (seller: Address, t: number, inclusive: boolean) =>
    Number(
      computeScores(
        rows.filter((r) => (inclusive ? r.at <= t : r.at < t)),
        o.params,
        t,
      )
        .scoreOf(seller)
        .score.toFixed(1),
    );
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
      ...(t === undefined ? {} : { scoreBefore: scoreAt(j.seller, t, false), scoreAfter: scoreAt(j.seller, t, true) }),
    });
  }
  for (const f of feedback) {
    if (f.counts || !ours.has(getAddress(f.row.agent))) continue;
    out.push({ key: `vouch:${f.row.order}`, kind: "vouch", block: Math.floor(f.row.order / 1e6), buyer: f.row.client, seller: f.row.agent, value: f.row.value, reason: f.reason });
  }
  out.push(...(o.refusals ?? []));
  return out.sort((a, b) => a.block - b.block || PHASE[a.kind] - PHASE[b.kind] || a.key.localeCompare(b.key));
}
