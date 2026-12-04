import type { JobView } from "@recourse/scorer";
import type { Address, Hex } from "viem";
import { describe, expect, it } from "vitest";
import { ledgerEntries, ledgerKey } from "../src/ledger";

const A = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;
const H = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex;
const USDC = A(0x68cda);
const [buyer, diligence, prober, shady, outsider, judge] = [A(1), A(2), A(3), A(4), A(5), A(6)];
const job = (id: number, b: Address, s: Address, amount: bigint, outcome: number | null, token = USDC): JobView => ({
  jobId: H(id),
  buyer: b,
  seller: s,
  token,
  amount,
  evaluator: judge,
  created: { tx: H(100 + id), block: BigInt(id) },
  delivered: null,
  rejected: null,
  settled: outcome === null ? null : { tx: H(200 + id), block: BigInt(id), outcome, fee: outcome === 0 ? amount / 100n : 0n },
});

describe("ledgerEntries", () => {
  // readJobs returns newest first; the ledger is written oldest first.
  const jobs = [
    job(6, outsider, diligence, 50_000n, 0),
    job(5, buyer, diligence, 50_000n, null), // not settled: nothing yet
    job(4, buyer, shady, 30_000n, 2),
    job(3, diligence, prober, 10_000n, 0),
    job(2, buyer, diligence, 50_000n, 0),
    job(1, buyer, diligence, 10_000n, 0, A(0xdead)), // other token: never scored, never in the ledger
  ];
  const entries = ledgerEntries(jobs, { token: USDC, diligence, demoAgents: [buyer, diligence, prober, shady] });

  it("writes one receipt per settled job in the scored token, oldest first, with its settle transaction", () => {
    const receipts = entries.filter((e) => e.kind === "receipt");
    expect(receipts.map((e) => e.jobId)).toEqual([H(2), H(3), H(4), H(6)]);
    expect(receipts[2]).toMatchObject({ v: 1, outcome: "refunded-rejected", amount: "30000", fee: "0", buyer, seller: shady, tx: H(204) });
  });

  it("writes Diligence's P&L lines exactly as pnl() counts them: kept revenue, demo flag, full cost", () => {
    const lines = entries.filter((e) => e.kind === "pnl");
    expect(lines).toEqual([
      expect.objectContaining({ jobId: H(2), line: "revenue", counterparty: buyer, amount: "49500", sameOperator: true }),
      expect.objectContaining({ jobId: H(3), line: "cost", counterparty: prober, amount: "10000", sameOperator: true }),
      expect.objectContaining({ jobId: H(6), line: "revenue", counterparty: outsider, amount: "49500", sameOperator: false }),
    ]);
  });

  it("keys entries by kind and job, so a resync submits only what is missing", () => {
    expect(new Set(entries.map(ledgerKey)).size).toBe(entries.length);
    expect(ledgerKey(entries[0]!)).toBe(`receipt:${H(2)}`);
  });

  it("keeps every message under one HCS chunk (1024 bytes)", () => {
    for (const e of entries) expect(Buffer.byteLength(JSON.stringify(e))).toBeLessThan(1024);
  });
});
