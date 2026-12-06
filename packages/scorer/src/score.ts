// Grounded score (docs/process/pre-event/SCORE.md; PE-D-014, PE-D-018, PE-D-023, PE-D-027, PE-D-030). Pure: chain data in,
// numbers out, so every rule is unit-testable and the dashboard, Diligence and the buyer share one implementation.
import { getAddress, type Address, type Hex } from "viem";

export const Outcome = { Released: 0, RefundedNoDelivery: 1, RefundedRejected: 2 } as const;
export const DEMO_AGENT_LABEL = "demo agents (same operator)";
export const GROUNDING_TAG = "recourse:v1";

export interface ReceiptRow {
  jobId: Hex;
  buyer: Address;
  seller: Address;
  evaluator: Address;
  amount: bigint; // token base units
  fee: bigint;
  outcome: number;
  at: number; // unix seconds of the Receipt
}

export interface FeedbackRow {
  agent: Address; // the agent's registered wallet
  client: Address;
  value: number; // 0..100
  tag1: string;
  tag2: string;
  order: number; // global log order, for "first feedback for this job"
}

export interface ScoreParams {
  decimals: number;
  priorA: number;
  priorB: number;
  /** 0.01 USD in base units: amount weight is ln(1 + amount / unit). */
  unit: bigint;
  minCounted: bigint;
  dustFactor: number;
  halfLifeDays: number;
  standingFloor: number;
  fullLift: number;
  fullHistoryDays: number;
  rounds: number;
  trustedEvaluators: Address[];
  ignoreFunders: Address[];
  demoAgentExemptions: Address[];
}

export function defaultParams(decimals = 6, over: Partial<ScoreParams> = {}): ScoreParams {
  const unit = 10n ** BigInt(decimals) / 100n;
  return {
    decimals,
    priorA: 2,
    priorB: 2,
    unit,
    minCounted: unit,
    dustFactor: 0.05,
    halfLifeDays: 14,
    standingFloor: 0.1,
    fullLift: 2,
    fullHistoryDays: 7,
    rounds: 3,
    trustedEvaluators: [],
    ignoreFunders: [],
    demoAgentExemptions: [],
    ...over,
  };
}

export type Exclusion = "self-dealing" | "funding-linked";
export interface Classified extends ReceiptRow {
  counted: boolean;
  excludedBy: Exclusion | null;
  sameOperator: boolean;
  /** 1 released, a grounded feedback value / 100, or 0 refunded. */
  observation: number;
  feedback: FeedbackRow | null;
}

export type ConfidenceLabel = "insufficient evidence" | "low" | "medium" | "high";
export interface Grounded {
  agent: Address;
  score: number;
  confidence: number;
  label: ConfidenceLabel;
  S: number;
  F: number;
  countedReceipts: number;
  excludedReceipts: number;
  sameOperatorReceipts: number;
  independentCounterparties: number;
  released: number;
  refundedRejected: number;
  refundedNoDelivery: number;
}

export function labelFor(confidence: number): ConfidenceLabel {
  if (confidence < 0.2) return "insufficient evidence";
  if (confidence < 0.5) return "low";
  if (confidence < 0.8) return "medium";
  return "high";
}

const ZERO = "0x0000000000000000000000000000000000000000";
const DAY = 86_400;

export interface ExplainedFeedback {
  row: FeedbackRow;
  counts: boolean;
  reason: string;
}

/**
 * Why each review counts toward a grounded score or not (D-014 grounding; the dashboard's Sybil view). A review counts
 * when it carries the Recourse tag, names a receipt, comes from that receipt's buyer, is about its seller, and is the
 * buyer's first review of the job. Firsts are per buyer: a stranger reviewing someone else's job first blocks nothing.
 */
export function explainFeedback(feedback: FeedbackRow[], receipts: ReceiptRow[]): ExplainedFeedback[] {
  const byJob = new Map(receipts.map((r) => [r.jobId.toLowerCase(), r]));
  const reviewed = new Set<string>();
  const out = new Map<FeedbackRow, ExplainedFeedback>();
  for (const f of [...feedback].sort((a, b) => a.order - b.order)) {
    const r = byJob.get(f.tag2.toLowerCase());
    const reason =
      f.tag1 !== GROUNDING_TAG
        ? "no Recourse receipt tag"
        : !r
          ? "names no receipt"
          : getAddress(f.client) !== getAddress(r.buyer)
            ? "the reviewer did not pay for this job"
            : getAddress(f.agent) !== getAddress(r.seller)
              ? "the receipt is for another seller"
              : reviewed.has(r.jobId.toLowerCase())
                ? "the buyer already reviewed this job"
                : null;
    if (!reason) reviewed.add(r!.jobId.toLowerCase());
    out.set(f, { row: f, counts: !reason, reason: reason ?? "grounded: the buyer of a settled job" });
  }
  return feedback.map((f) => out.get(f)!);
}

/**
 * Apply the counting rules: self-dealing and one-hop funding links are excluded, unless both sides are declared demo
 * agents (then counted and labelled). The buyer's first grounded review of a released job refines it.
 */
export function classify(receipts: ReceiptRow[], feedback: FeedbackRow[], firstFunder: Map<Address, Address | null>, p: ScoreParams): Classified[] {
  const ignore = new Set([ZERO, ...p.ignoreFunders].map((a) => getAddress(a)));
  const demo = new Set(p.demoAgentExemptions.map((a) => getAddress(a)));
  const funder = (a: Address) => {
    const f = firstFunder.get(a);
    return f && !ignore.has(getAddress(f)) ? getAddress(f) : null;
  };
  const groundedByJob = new Map(
    explainFeedback(feedback, receipts)
      .filter((e) => e.counts)
      .map((e) => [e.row.tag2.toLowerCase(), e.row]),
  );
  return receipts.map((r) => {
    const grounded = groundedByJob.get(r.jobId.toLowerCase()) ?? null;
    const observation = r.outcome === Outcome.Released ? (grounded ? Math.min(100, Math.max(0, grounded.value)) / 100 : 1) : 0;
    const base = { ...r, observation, feedback: grounded, sameOperator: false };
    if (getAddress(r.buyer) === getAddress(r.seller)) return { ...base, counted: false, excludedBy: "self-dealing" as const };
    const fb_ = funder(r.buyer);
    const fs = funder(r.seller);
    const linked = fb_ === getAddress(r.seller) || fs === getAddress(r.buyer) || (fb_ !== null && fb_ === fs);
    if (!linked) return { ...base, counted: true, excludedBy: null };
    if (demo.has(getAddress(r.buyer)) && demo.has(getAddress(r.seller))) return { ...base, counted: true, excludedBy: null, sameOperator: true };
    return { ...base, counted: false, excludedBy: "funding-linked" as const };
  });
}

export function amountWeight(amount: bigint, p: ScoreParams): number {
  const w = Math.log1p(Number(amount) / Number(p.unit));
  return amount < p.minCounted ? w * p.dustFactor : w;
}

/** One seller's score from its counted receipts, given buyer standings. */
function grounded(agent: Address, rows: Classified[], standing: (b: Address) => number, p: ScoreParams, now: number): Grounded {
  const trusted = new Set(p.trustedEvaluators.map((a) => getAddress(a)));
  const counted = rows.filter((r) => r.counted);
  const perBuyer = new Map<Address, number>();
  for (const r of counted) perBuyer.set(getAddress(r.buyer), (perBuyer.get(getAddress(r.buyer)) ?? 0) + 1);
  let S = 0;
  let F = 0;
  for (const r of counted) {
    const buyer = getAddress(r.buyer);
    // Who vouches for the outcome (PE-D-027): a trusted verifier's rejection is certified; everything else is the buyer's word.
    const vouch = r.outcome === Outcome.RefundedRejected && trusted.has(getAddress(r.evaluator)) ? 1 : standing(buyer);
    const decay = Math.pow(0.5, Math.max(0, now - r.at) / (p.halfLifeDays * DAY));
    const w = (amountWeight(r.amount, p) * decay * vouch) / Math.sqrt(perBuyer.get(buyer)!);
    S += w * r.observation;
    F += w * (1 - r.observation);
  }
  const W = S + F;
  const confidence = W / (W + p.priorA + p.priorB);
  return {
    agent,
    score: (100 * (S + p.priorA)) / (W + p.priorA + p.priorB),
    confidence,
    label: labelFor(confidence),
    S,
    F,
    countedReceipts: counted.length,
    excludedReceipts: rows.length - counted.length,
    sameOperatorReceipts: counted.filter((r) => r.sameOperator).length,
    independentCounterparties: new Set(counted.filter((r) => !r.sameOperator).map((r) => getAddress(r.buyer))).size,
    released: counted.filter((r) => r.outcome === Outcome.Released).length,
    refundedRejected: counted.filter((r) => r.outcome === Outcome.RefundedRejected).length,
    refundedNoDelivery: counted.filter((r) => r.outcome === Outcome.RefundedNoDelivery).length,
  };
}

export interface ScoreBook {
  rows: Classified[];
  standing: Map<Address, number>;
  scores: Map<Address, Grounded>;
  scoreOf(agent: Address): Grounded;
}

/**
 * Buyer standing in rounds (PE-D-023): everyone starts at the floor; each round recomputes seller scores with the
 * previous standings, leaving the buyer's own receipts out, then each buyer's standing from the sellers it paid.
 */
export function computeScores(rows: Classified[], p: ScoreParams, now: number): ScoreBook {
  const bySeller = new Map<Address, Classified[]>();
  for (const r of rows) {
    const s = getAddress(r.seller);
    bySeller.set(s, [...(bySeller.get(s) ?? []), r]);
  }
  // Standing comes only from independent paid purchases (same-operator pairs give no standing, PE-D-030).
  const paid = rows.filter((r) => r.counted && !r.sameOperator && r.outcome === Outcome.Released);
  const buyers = [...new Set(paid.map((r) => getAddress(r.buyer)))];
  let standing = new Map<Address, number>();
  const st = (m: Map<Address, number>) => (b: Address) => m.get(b) ?? p.standingFloor;

  // ponytail: O(rounds x buyers x receipts); index per buyer if this ever sees thousands of buyers.
  for (let round = 0; round < p.rounds; round++) {
    const next = new Map<Address, number>();
    for (const b of buyers) {
      const mine = paid.filter((r) => getAddress(r.buyer) === b);
      let lift = 0;
      for (const s of new Set(mine.map((r) => getAddress(r.seller)))) {
        const others = (bySeller.get(s) ?? []).filter((r) => getAddress(r.buyer) !== b);
        lift += (grounded(s, others, st(standing), p, now).score - 50) / 50;
      }
      const age = (now - Math.min(...mine.map((r) => r.at))) / DAY;
      next.set(b, p.standingFloor + (1 - p.standingFloor) * Math.min(1, Math.max(0, lift) / p.fullLift) * Math.min(1, age / p.fullHistoryDays));
    }
    standing = next;
  }
  const scores = new Map<Address, Grounded>();
  for (const [s, list] of bySeller) scores.set(s, grounded(s, list, st(standing), p, now));
  return {
    rows,
    standing,
    scores,
    scoreOf: (a) => scores.get(getAddress(a)) ?? grounded(getAddress(a), [], st(standing), p, now),
  };
}

/** Raw ERC-8004 score: the plain mean of every feedback value for the agent, whoever posted it. */
export function rawScore(feedback: FeedbackRow[], agent: Address): { score: number | null; feedbackCount: number } {
  const mine = feedback.filter((f) => getAddress(f.agent) === getAddress(agent));
  if (!mine.length) return { score: null, feedbackCount: 0 };
  return { score: mine.reduce((s, f) => s + f.value, 0) / mine.length, feedbackCount: mine.length };
}
