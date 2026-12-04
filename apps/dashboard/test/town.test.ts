import { defaultParams, type Classified, type ExplainedFeedback, type JobView } from "@recourse/scorer";
import type { Address, Hex } from "viem";
import { describe, expect, it } from "vitest";
import { townEvents, townRefusals, townStart, type TownAgent, type TownEvent } from "../lib/town";

const A = (n: number): Address => `0x${n.toString(16).padStart(40, "0")}`;
const H = (n: number): Hex => `0x${n.toString(16).padStart(64, "0")}`;
const USDC = A(0x68cda);
const [buyer, shady, judge, ghost] = [A(1), A(4), A(6), A(9)];
const params = defaultParams(6, { trustedEvaluators: [judge], ignoreFunders: [], demoAgentExemptions: [] });

const job = (id: number, block: number, outcome: number | null, token = USDC): JobView => ({
  jobId: H(id),
  buyer,
  seller: shady,
  token,
  amount: 30_000n,
  evaluator: judge,
  created: { tx: H(100 + id), block: BigInt(block) },
  delivered: { tx: H(200 + id), block: BigInt(block + 1) },
  rejected: outcome === 2 ? { tx: H(300 + id), block: BigInt(block + 2) } : null,
  settled: outcome === null ? null : { tx: H(300 + id), block: BigInt(block + 2), outcome, fee: 0n },
});
const row = (id: number, at: number, outcome: number): Classified =>
  ({ jobId: H(id), buyer, seller: shady, evaluator: judge, amount: 30_000n, fee: 0n, outcome, at, counted: true, sameOperator: false, excludedBy: null, observation: outcome === 0 ? 1 : 0, feedback: null });

describe("townEvents", () => {
  const jobs = [job(2, 20, 2), job(1, 10, null), job(3, 5, 0, A(0xdead))]; // newest first, as readJobs returns them
  const rows = [row(2, 1_000, 2)];
  const vouch: ExplainedFeedback = { row: { agent: shady, client: ghost, value: 100, tag1: "recourse", tag2: H(77), order: 15 * 1e6 + 3 }, counts: false, reason: "names no receipt" };
  const counted: ExplainedFeedback = { ...vouch, row: { ...vouch.row, order: 16 * 1e6 }, counts: true };
  const otherTeam: ExplainedFeedback = { ...vouch, row: { ...vouch.row, agent: A(0xbeef), order: 17 * 1e6 } }; // the registry is shared
  const events = townEvents(jobs, rows, [vouch, counted, otherTeam], { token: USDC, params, sellers: [shady] });

  it("orders every step of every scored job and every ignored review by block", () => {
    expect(events.map((e) => `${e.kind}@${e.block}`)).toEqual(["created@10", "delivered@11", "vouch@15", "created@20", "delivered@21", "refunded@22"]);
  });

  it("never shows a job in another token, a review that counts, or a review of another team's agent", () => {
    expect(events.some((e) => e.jobId === H(3))).toBe(false);
    expect(events.filter((e) => e.kind === "vouch")).toHaveLength(1);
  });

  it("gives a settlement the seller's grounded score just before and after it, from the receipts", () => {
    const refund = events.find((e) => e.kind === "refunded")!;
    expect(refund).toMatchObject({ tx: H(302), reason: "rejected by the verifier", amount: "30000" });
    expect(refund.scoreBefore).toBe(50);
    expect(refund.scoreAfter).toBeLessThan(50);
  });

  it("keys events uniquely, so a poll can tell what is new", () => {
    expect(new Set(events.map((e) => e.key)).size).toBe(events.length);
  });
});

describe("townRefusals", () => {
  const msg = (seq: number, o: object) => ({ seq, text: JSON.stringify(o) });
  const refusal = { v: 1, kind: "refusal", buyer, seller: shady, refusedBy: ["min-grounded-score"], detail: "", block: 20 };

  it("keeps refusals of our sellers and skips anything else on the topic", () => {
    const got = townRefusals([msg(1, refusal), msg(2, { ...refusal, seller: A(0xbeef) }), { seq: 3, text: "not json" }, msg(4, { kind: "receipt" })], [shady], (s) => `topic#${s}`);
    expect(got).toEqual([{ key: "refusal:1", kind: "refusal", block: 20, buyer, seller: shady, reason: "refused by min-grounded-score", link: "topic#1" }]);
  });
});

describe("townStart", () => {
  const agents = [{ address: shady, score: 29.5 }] as TownAgent[];
  const events = [
    { key: "a", kind: "refunded", block: 1, buyer, seller: shady, scoreBefore: 50, scoreAfter: 40 },
    { key: "b", kind: "vouch", block: 2, buyer: ghost, seller: shady },
    { key: "c", kind: "refunded", block: 3, buyer, seller: shady, scoreBefore: 40, scoreAfter: 29.5 },
  ] as TownEvent[];

  it("live: current scores and nothing queued, so only new events play", () => {
    expect(townStart({ agents, events }, null)).toEqual({ scores: { [shady.toLowerCase()]: 29.5 }, queue: [] });
  });

  it("replay: the last n events, badges at the score before the first replayed settlement", () => {
    expect(townStart({ agents, events }, 3).scores[shady.toLowerCase()]).toBe(50);
    expect(townStart({ agents, events }, 2)).toEqual({ scores: { [shady.toLowerCase()]: 40 }, queue: events.slice(1) });
  });
});
