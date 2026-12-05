import { defaultParams, type Classified, type ExplainedFeedback, type JobView } from "@recourse/scorer";
import type { Address, Hex } from "viem";
import { describe, expect, it } from "vitest";
import { cardEnsName, devicePx, replayPlan, townEvents, townLayout, townRefusals, townStart, type TownAgent, type TownEvent } from "../lib/town";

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
    expect(refund.labelBefore).toBe("insufficient evidence");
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
  const agents = [{ address: shady, score: 29.5, label: "medium", raw: 100, reviews: 2 }] as TownAgent[];
  const events = [
    { key: "a", kind: "refunded", block: 1, buyer, seller: shady, scoreBefore: 50, labelBefore: "insufficient evidence", scoreAfter: 40 },
    { key: "b", kind: "vouch", block: 2, buyer: ghost, seller: shady, rawBefore: 100, rawAfter: 100, reviewsAfter: 2 },
    { key: "c", kind: "refunded", block: 3, buyer, seller: shady, scoreBefore: 40, scoreAfter: 29.5 },
  ] as TownEvent[];
  const at = (q: TownEvent[] | null) => townStart({ agents }, q).standing[shady.toLowerCase()];

  it("live: every agent as it is now and nothing queued, so only new events play", () => {
    expect(townStart({ agents }, null)).toEqual({ standing: { [shady.toLowerCase()]: { score: 29.5, label: "medium", raw: 100, reviews: 2 } }, queue: [] });
  });

  it("replay: grounded score before the first replayed settlement, raw score and review count before the first replayed review", () => {
    expect(at(events)).toEqual({ score: 50, label: "insufficient evidence", raw: 100, reviews: 1 });
    expect(at(events.slice(1))).toEqual({ score: 40, label: "medium", raw: 100, reviews: 1 });
    expect(at(events.slice(2))).toEqual({ score: 40, label: "medium", raw: 100, reviews: 2 });
  });
});

describe("townEvents raw score on reviews", () => {
  const review = (order: number, value: number, counts: boolean): ExplainedFeedback => ({ row: { agent: shady, client: ghost, value, tag1: "", tag2: H(0), order: order * 1e6 }, counts, reason: counts ? "" : "no receipt" });
  // A counted 0/100 review, then two ignored 100/100 ones: raw is the plain mean of all of them, as rawScore computes it.
  const events = townEvents([], [], [review(3, 100, false), review(1, 0, true), review(5, 100, false)], { token: USDC, params, sellers: [shady] });

  it("carries the raw score and review count before and after each ignored review", () => {
    expect(events.map((e) => [e.rawBefore, e.rawAfter, e.reviewsAfter])).toEqual([
      [0, 50, 2],
      [50, 200 / 3, 3],
    ]);
  });
});

describe("replayPlan", () => {
  const ev = (key: string, kind: TownEvent["kind"], block: number) => ({ key, kind, block, buyer, seller: shady }) as TownEvent;

  it("replays the latest run, after the latest Sybil attack that came before it", () => {
    const events = [ev("old-run", "created", 10), ev("v-old", "vouch", 500), ev("v1", "vouch", 5000), ev("v2", "vouch", 5010), ev("r1", "created", 9000), ev("r2", "released", 9100), ev("v3", "vouch", 9150), ev("r3", "refusal", 9300)];
    const plan = replayPlan(events, 900);
    expect(plan.keys).toEqual(["v1", "v2", "r1", "r2", "v3", "r3"]);
    expect(plan.segments).toEqual([
      { kind: "sybil", firstKey: "v1", block: 5000 },
      { kind: "run", firstKey: "r1", block: 9000 },
    ]);
  });

  it("has no Sybil segment when no review came before the run, and nothing at all with no events", () => {
    expect(replayPlan([ev("r1", "created", 1), ev("r2", "released", 2)]).segments).toEqual([{ kind: "run", firstKey: "r1", block: 1 }]);
    expect(replayPlan([])).toEqual({ keys: [], segments: [] });
  });
});

describe("cardEnsName (ENSIP-25, the registry half)", () => {
  const uri = (card: unknown) => `data:application/json;base64,${Buffer.from(JSON.stringify(card)).toString("base64")}`;
  it("reads the ENS service of an ERC-8004 card", () => {
    expect(cardEnsName(uri({ name: "x", services: [{ name: "web", endpoint: "https://a" }, { name: "ENS", endpoint: "shady.recourse-agents.eth", version: "v1" }] }))).toBe("shady.recourse-agents.eth");
  });
  it("is null without an ENS service, a data URI or valid JSON (a bare name field does not count)", () => {
    expect(cardEnsName(uri({ name: "shady.recourse-agents.eth", services: [] }))).toBeNull();
    expect(cardEnsName("https://example.com/card.json")).toBeNull();
    expect(cardEnsName("data:application/json;base64,bm90IGpzb24=")).toBeNull();
  });
});

describe("townLayout (full-screen town)", () => {
  it("picks the largest whole zoom that fits under the top bar, and centres the map", () => {
    const sizes: [number, number, number][] = [
      [1920, 1080, 4],
      [1366, 768, 3],
      [1536, 864, 3],
      [2560, 1440, 6],
      [1280, 720, 3],
    ];
    for (const [vw, vh, k] of sizes) {
      const l = townLayout(vw, vh);
      expect(l.k, `${vw}x${vh}`).toBe(k);
      expect(l.ox + 320 * k).toBeLessThanOrEqual(vw);
      expect(l.oy).toBeGreaterThanOrEqual(44);
      expect(l.oy + 208 * k).toBeLessThanOrEqual(vh);
      expect(Math.abs(vw - 320 * k - 2 * l.ox)).toBeLessThanOrEqual(1);
    }
  });

  it("works in device pixels, so a 125% or 150% screen still gets whole device pixels per art pixel", () => {
    // A 1920 x 1080 laptop at 125%: the CSS viewport is 1536 x 864, the canvas 1920 x 1080 device pixels.
    expect(devicePx(1536, 1.25)).toBe(1920);
    expect(townLayout(1920, 1080, 1.25)).toEqual({ k: 4, ox: 320, oy: 55 + 96 });
    // 1366 x 768 at 150%: a 2049 x 1152 canvas, a 66-pixel top bar; zoom 5 (1600 x 1040) fits under it.
    const l = townLayout(devicePx(1366, 1.5), devicePx(768, 1.5), 1.5);
    expect(l.k).toBe(5);
    expect(l.oy).toBeGreaterThanOrEqual(66);
    expect(l.oy + 208 * l.k).toBeLessThanOrEqual(1152);
  });
});
