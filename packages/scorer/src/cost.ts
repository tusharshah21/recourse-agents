// Cost to fake +10 points (PE-D-018, PE-D-023; SCORE.md "Cost to fake"). Computed from the current book every time.
import type { Address } from "viem";
import { amountWeight, type Grounded, type ScoreBook, type ScoreParams } from "./score";

/** Hedera mainnet reference prices, docs.hedera.com fee table read 2026-12-03 (lower bounds, see SCORE.md). */
export const PRICES = { cryptoCreate: 0.05, tokenAssociate: 0.05, htsTransfer: 0.001, gasUsd: 0.0000000852 };
/** Measured gas: approve + create + deliver + release per fake receipt; one giveFeedback. */
export const GAS = { receipt: 370_000, feedback: 71_000 };
export const DELTA = 10;

const AMOUNTS_USD = [0.01, 0.1, 1, 10, 100];
const PER_WALLET = [1, 2, 3, 4, 5, 8, 10, 20, 50];
const WALLET_SETUP = PRICES.cryptoCreate + PRICES.tokenAssociate;
const PER_RECEIPT_OVERHEAD = GAS.receipt * PRICES.gasUsd + PRICES.htsTransfer;

export interface CostToFake {
  groundedUsd: number | null;
  rawUsd: number | null;
  requirement: string;
  fresh: { usd: number; wallets: number; perWallet: number; amountUsd: number; volumeUsd: number } | null;
  established: { usd: number; buyers: number; amountUsd: number } | null;
}

/** Evidence weight X of successes that moves a score from (S, F) to `target` (0..100). */
function weightNeeded(g: Grounded, target: number, p: ScoreParams): number | null {
  const t = target / 100;
  if (t >= 1) return null;
  return Math.max(0, (t * (g.S + g.F + p.priorA + p.priorB) - (g.S + p.priorA)) / (1 - t));
}

const usdToUnits = (usd: number, p: ScoreParams) => BigInt(Math.round(usd * 10 ** p.decimals));
const fmt = (n: number) => n.toFixed(2);

export function costToFake(agent: Address, book: ScoreBook, raw: { score: number | null; feedbackCount: number }, feeBps: number, p: ScoreParams): CostToFake {
  const g = book.scoreOf(agent);
  const X = weightNeeded(g, g.score + DELTA, p);
  const fee = (usd: number) => (usd * feeBps) / 10_000;

  // Plan 1: fresh wallets at the standing floor, each paying the agent r times.
  let fresh: CostToFake["fresh"] = null;
  if (X !== null) {
    for (const amountUsd of AMOUNTS_USD) {
      const w = amountWeight(usdToUnits(amountUsd, p), p) * p.standingFloor;
      for (const r of PER_WALLET) {
        const wallets = Math.max(1, Math.ceil(X / (Math.sqrt(r) * w)));
        const usd = wallets * WALLET_SETUP + wallets * r * (fee(amountUsd) + PER_RECEIPT_OVERHEAD);
        if (!fresh || usd < fresh.usd) fresh = { usd, wallets, perWallet: r, amountUsd, volumeUsd: wallets * r * amountUsd };
      }
    }
  }

  // Plan 2: buyers with standing 1, each built by buying from reputable sellers on chain (money gone) and waiting 7 days.
  let established: CostToFake["established"] = null;
  const lifters = [...book.scores.values()]
    .filter((s) => s.agent !== agent && s.score > 50)
    .sort((a, b) => b.score - a.score);
  let lift = 0;
  let liftCost = 0;
  for (const s of lifters) {
    if (lift >= p.fullLift) break;
    lift += (s.score - 50) / 50;
    liftCost += medianUsd(book, s.agent, p) * (1 + feeBps / 10_000) + PER_RECEIPT_OVERHEAD;
  }
  if (X !== null && lift >= p.fullLift) {
    for (const amountUsd of AMOUNTS_USD) {
      const buyers = Math.max(1, Math.ceil(X / amountWeight(usdToUnits(amountUsd, p), p)));
      const usd = buyers * (WALLET_SETUP + liftCost + fee(amountUsd) + PER_RECEIPT_OVERHEAD);
      if (!established || usd < established.usd) established = { usd, buyers, amountUsd };
    }
  }

  const groundedUsd = [fresh?.usd, established?.usd].filter((v): v is number => v !== undefined).reduce<number | null>((m, v) => (m === null ? v : Math.min(m, v)), null);
  const parts: string[] = [];
  if (fresh) parts.push(`${fresh.wallets} fresh wallet${fresh.wallets === 1 ? "" : "s"} (standing ${p.standingFloor.toFixed(2)}) paying ${fmt(fresh.amountUsd)} x ${fresh.perWallet} each`);
  parts.push(
    established
      ? `${established.buyers} buyer${established.buyers === 1 ? "" : "s"} with standing 1.00 and ${p.fullHistoryDays} days of history`
      : "buyers with standing 1.00 need reputable sellers that do not exist on chain yet",
  );
  return {
    groundedUsd,
    rawUsd: rawCost(raw),
    requirement: X === null ? `already within ${DELTA} points of 100` : `needs ${parts.join("; or ")}`,
    fresh,
    established,
  };
}

/** One wallet posting k feedbacks of 100 until the plain mean rises by DELTA. */
export function rawCost(raw: { score: number | null; feedbackCount: number }): number | null {
  const { score, feedbackCount: n } = raw;
  let k = 1;
  if (score !== null) {
    if (score + DELTA > 100) return null;
    k = Math.max(1, Math.ceil((DELTA * n) / (100 - score - DELTA)));
    if (!Number.isFinite(k)) return null;
  }
  return PRICES.cryptoCreate + k * GAS.feedback * PRICES.gasUsd;
}

function medianUsd(book: ScoreBook, seller: Address, p: ScoreParams): number {
  const amounts = book.rows
    .filter((r) => r.seller === seller && r.counted)
    .map((r) => Number(r.amount) / 10 ** p.decimals)
    .sort((a, b) => a - b);
  return amounts.length ? amounts[Math.floor(amounts.length / 2)]! : 0.01;
}
