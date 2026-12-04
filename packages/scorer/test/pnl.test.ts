import { getAddress, type Address } from "viem";
import { describe, expect, it } from "vitest";
import { Outcome, pnl, type ReceiptRow } from "../src";

const A = (n: number) => getAddress(`0x${n.toString(16).padStart(40, "0")}`);
const DILIGENCE = A(1);
const PROBER = A(2);
const DEMO_BUYER = A(3);
const OUTSIDE = A(4);
let seq = 0;
const r = (buyer: Address, seller: Address, amount: bigint, fee: bigint, outcome: number): ReceiptRow => ({
  jobId: `0x${(++seq).toString(16).padStart(64, "0")}`,
  buyer,
  seller,
  evaluator: A(9),
  amount,
  fee,
  outcome,
  at: 0,
});

describe("Diligence P&L", () => {
  it("splits outside and same-operator revenue, nets fees, and counts only released purchases as costs", () => {
    const p = pnl(DILIGENCE, [DILIGENCE, PROBER, DEMO_BUYER], [
      r(OUTSIDE, DILIGENCE, 50_000n, 500n, Outcome.Released), // outside sale
      r(DEMO_BUYER, DILIGENCE, 50_000n, 500n, Outcome.Released), // our own demo buyer: not external revenue
      r(OUTSIDE, DILIGENCE, 50_000n, 0n, Outcome.RefundedRejected), // refunded sale: no revenue
      r(DILIGENCE, PROBER, 10_000n, 100n, Outcome.Released), // probe bought: a cost
      r(DILIGENCE, A(5), 30_000n, 0n, Outcome.RefundedRejected), // junk refunded: no cost
      r(OUTSIDE, PROBER, 10_000n, 100n, Outcome.Released), // not Diligence's: ignored
    ]);
    expect(p.outsideRevenue).toBe(49_500n);
    expect(p.demoRevenue).toBe(49_500n);
    expect(p.fees).toBe(1_000n);
    expect(p.costs).toBe(10_000n);
    expect(p.outsideNet).toBe(39_500n); // outside revenue minus every cost
    expect(p.net).toBe(89_000n);
    expect(p.refundedSales).toBe(1);
    expect(p.refundedPurchases).toBe(1);
    expect(p.revenueByBuyer).toEqual([
      { buyer: OUTSIDE, sameOperator: false, jobs: 1, net: 49_500n },
      { buyer: DEMO_BUYER, sameOperator: true, jobs: 1, net: 49_500n },
    ]);
    expect(p.costBySeller).toEqual([{ seller: PROBER, jobs: 1, paid: 10_000n }]);
  });
});
