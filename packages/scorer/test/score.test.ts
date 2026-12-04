import { getAddress, type Address, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { classify, computeScores, costToFake, defaultParams, explainFeedback, GROUNDING_TAG, Outcome, rawCost, rawScore, type FeedbackRow, type ReceiptRow, type ScoreParams } from "../src";

const A = (n: number) => getAddress(`0x${n.toString(16).padStart(40, "0")}`);
const VERIFIER = A(0x99);
const NOW = 1_800_000_000;
const DAY = 86_400;
let seq = 0;
const job = (): Hex => `0x${(++seq).toString(16).padStart(64, "0")}`;

function r(buyer: Address, seller: Address, outcome: number, over: Partial<ReceiptRow> = {}): ReceiptRow {
  return { jobId: job(), buyer, seller, evaluator: VERIFIER, amount: 1_000_000n, fee: 10_000n, outcome, at: NOW, ...over };
}
const P = (over: Partial<ScoreParams> = {}) => defaultParams(6, { trustedEvaluators: [VERIFIER], ...over });
function book(receipts: ReceiptRow[], opts: { funders?: [Address, Address][]; feedback?: FeedbackRow[]; p?: ScoreParams } = {}) {
  const p = opts.p ?? P();
  return computeScores(classify(receipts, opts.feedback ?? [], new Map(opts.funders ?? []), p), p, NOW);
}

const SELLER = A(1);
const B1 = A(11);
const B2 = A(12);

describe("grounded score", () => {
  it("starts at 50 with no evidence, labelled insufficient", () => {
    const g = book([]).scoreOf(SELLER);
    expect(g).toMatchObject({ score: 50, confidence: 0, label: "insufficient evidence" });
  });

  it("excludes self-dealing and one-hop funding links; mints and faucets do not link", () => {
    const FAUCET = A(0x77);
    const b = book([r(SELLER, SELLER, Outcome.Released), r(B1, SELLER, Outcome.Released), r(B2, SELLER, Outcome.Released), r(A(13), SELLER, Outcome.Released)], {
      funders: [
        [B1, SELLER], // seller funded its own buyer
        [B2, A(50)],
        [SELLER, A(50)], // same funder
        [A(13), FAUCET],
      ],
      p: P({ ignoreFunders: [FAUCET] }),
    });
    expect(b.rows.map((x) => x.excludedBy)).toEqual(["self-dealing", "funding-linked", "funding-linked", null]);
    const unlinked = book([r(A(13), SELLER, Outcome.Released)], { funders: [[A(13), FAUCET], [SELLER, FAUCET]], p: P({ ignoreFunders: [FAUCET] }) });
    expect(unlinked.rows[0]!.counted).toBe(true);
  });

  it("demo-agent exemption needs both sides listed and is labelled same-operator", () => {
    const DEPLOYER = A(0xd0);
    const funders: [Address, Address][] = [[B1, DEPLOYER], [SELLER, DEPLOYER], [A(13), DEPLOYER]];
    const b = book([r(B1, SELLER, Outcome.Released), r(A(13), SELLER, Outcome.Released)], { funders, p: P({ demoAgentExemptions: [B1, SELLER] }) });
    expect(b.rows[0]).toMatchObject({ counted: true, sameOperator: true });
    expect(b.rows[1]).toMatchObject({ counted: false, excludedBy: "funding-linked" }); // a deployer-funded sock puppet stays excluded
    expect(b.scoreOf(SELLER)).toMatchObject({ sameOperatorReceipts: 1, independentCounterparties: 0 });
    expect(b.standing.get(B1)).toBeUndefined(); // same-operator pairs give no standing
  });

  it("a trusted verifier's rejection weighs fully; a non-delivery refund weighs the buyer's standing", () => {
    const rejected = book([r(B1, SELLER, Outcome.RefundedRejected)]).scoreOf(SELLER);
    const noDelivery = book([r(B1, SELLER, Outcome.RefundedNoDelivery)]).scoreOf(SELLER);
    const untrusted = book([r(B1, SELLER, Outcome.RefundedRejected, { evaluator: A(0x98) })]).scoreOf(SELLER);
    expect(rejected.score).toBeLessThan(35);
    expect(rejected.label).toBe("medium"); // 1 USD: confidence ln(101) / (ln(101) + 4) = 0.54
    expect(noDelivery.score).toBeGreaterThan(44); // standing 0.1: 100 x 2 / (0.1 ln 101 + 4) = 44.8
    expect(untrusted.score).toBeCloseTo(noDelivery.score, 6);
  });

  it("only feedback tied to a receipt (tag, job, buyer, seller, first) refines it", () => {
    const rec = r(B1, SELLER, Outcome.Released);
    const fb = (client: Address, value: number, order: number, tag1 = GROUNDING_TAG): FeedbackRow => ({ agent: SELLER, client, value, tag1, tag2: rec.jobId, order });
    expect(book([rec], { feedback: [fb(B1, 40, 1), fb(B1, 100, 2)] }).rows[0]!.observation).toBe(0.4);
    expect(book([rec], { feedback: [fb(B2, 0, 1)] }).rows[0]!.observation).toBe(1);
    expect(book([rec], { feedback: [fb(B1, 0, 1, "other")] }).rows[0]!.observation).toBe(1);
  });

  it("a stranger reviewing the job first does not block the buyer's grounded review", () => {
    const rec = r(B1, SELLER, Outcome.Released);
    const fb = (client: Address, value: number, order: number): FeedbackRow => ({ agent: SELLER, client, value, tag1: GROUNDING_TAG, tag2: rec.jobId, order });
    // The seller's sock puppet posts 100 on the buyer's job first; the buyer's own 20 must still refine the release.
    expect(book([rec], { feedback: [fb(B2, 100, 1), fb(B1, 20, 2)] }).rows[0]!.observation).toBe(0.2);
  });

  it("explains why each review counts or not", () => {
    const rec = r(B1, SELLER, Outcome.Released);
    const other = r(B2, A(2), Outcome.Released);
    const fb = (client: Address, tag2: Hex, order: number, tag1 = GROUNDING_TAG, agent = SELLER): FeedbackRow => ({ agent, client, value: 90, tag1, tag2, order });
    const rows = [fb(B1, rec.jobId, 1), fb(B1, rec.jobId, 2), fb(B2, rec.jobId, 3), fb(A(300), job(), 4), fb(B1, rec.jobId, 5, "starred"), fb(B2, other.jobId, 6)];
    expect(explainFeedback(rows, [rec, other]).map((e) => [e.counts, e.reason])).toEqual([
      [true, "grounded: the buyer of a settled job"],
      [false, "the buyer already reviewed this job"],
      [false, "the reviewer did not pay for this job"],
      [false, "names no receipt"],
      [false, "no Recourse receipt tag"],
      [false, "the receipt is for another seller"],
    ]);
  });

  it("Sybil feedback moves the raw score and leaves the grounded score alone", () => {
    const receipts = [r(B1, SELLER, Outcome.RefundedRejected)];
    const sybil: FeedbackRow[] = Array.from({ length: 20 }, (_, i) => ({ agent: SELLER, client: A(200 + i), value: 100, tag1: GROUNDING_TAG, tag2: job(), order: i }));
    expect(book(receipts, { feedback: sybil }).scoreOf(SELLER).score).toBe(book(receipts).scoreOf(SELLER).score);
    expect(rawScore(sybil, SELLER)).toEqual({ score: 100, feedbackCount: 20 });
  });

  it("standing needs lift from reputable sellers and 7 days; paying a sock puppet lifts nothing", () => {
    const GOOD = [A(2), A(3)];
    const crowd = Array.from({ length: 30 }, (_, i) => A(300 + i));
    const reputation = GOOD.flatMap((s) => crowd.map((c) => r(c, s, Outcome.Released, { evaluator: A(0x98) })));
    // Make the crowd established first, so the GOOD sellers rise above 50 with weight behind them.
    const oldBuy = (b: Address, s: Address) => r(b, s, Outcome.Released, { at: NOW - 8 * DAY });
    const veteran = book([...reputation, ...GOOD.map((s) => oldBuy(B1, s)), r(B1, SELLER, Outcome.Released)]);
    const fresh = book([...reputation, ...GOOD.map((s) => r(B1, s, Outcome.Released)), r(B1, SELLER, Outcome.Released)]);
    expect(veteran.standing.get(B1)!).toBeGreaterThan(fresh.standing.get(B1)!);
    const puppet = book([oldBuy(B2, A(4)), r(B2, SELLER, Outcome.Released)]);
    expect(puppet.standing.get(B2)).toBe(0.1);
  });

  it("divides one buyer's receipts by the square root of their count, decays with age, and discounts dust", () => {
    const one = book([r(B1, SELLER, Outcome.Released)]).scoreOf(SELLER);
    const four = book(Array.from({ length: 4 }, () => r(B1, SELLER, Outcome.Released))).scoreOf(SELLER);
    expect(four.S).toBeCloseTo(2 * one.S, 9);
    const old = book([r(B1, SELLER, Outcome.Released, { at: NOW - 14 * DAY })]).scoreOf(SELLER);
    expect(old.S).toBeCloseTo(one.S / 2, 9);
    const dust = book([r(B1, SELLER, Outcome.Released, { amount: 5_000n })]).scoreOf(SELLER);
    expect(dust.S).toBeCloseTo(Math.log1p(0.5) * 0.05 * 0.1, 9);
  });
});

describe("cost to fake", () => {
  it("is computed: the grounded plan costs more than the raw one, and the established plan needs reputable sellers", () => {
    const b = book([r(B1, SELLER, Outcome.Released)]);
    const c = costToFake(SELLER, b, rawScore([], SELLER), 100, P());
    expect(c.fresh).not.toBeNull();
    expect(c.groundedUsd!).toBeGreaterThan(c.rawUsd!);
    expect(c.established).toBeNull();
    expect(c.requirement).toMatch(/fresh wallet/);
    expect(c.requirement).toMatch(/do not exist on chain yet/);
  });

  it("the raw score moves +10 with one feedback from one wallet, about 0.06 USD", () => {
    expect(rawCost({ score: null, feedbackCount: 0 })).toBeCloseTo(0.05 + 71_000 * 0.0000000852, 9);
    expect(rawCost({ score: 95, feedbackCount: 3 })).toBeNull();
  });
});
