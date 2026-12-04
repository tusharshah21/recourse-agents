import { recourseEscrowAbi } from "@recourse/shared";
import { getAddress, type Address } from "viem";
import { costToFake, type CostToFake } from "./cost";
import { readChain, type ChainSource, type FunderLookup } from "./indexer";
import { classify, computeScores, rawScore, type FeedbackRow, type Grounded, type ScoreBook, type ScoreParams } from "./score";

export * from "./score";
export * from "./cost";
export * from "./indexer";
export * from "./pnl";

export interface AgentScore {
  agent: Address;
  grounded: Grounded;
  raw: { score: number | null; feedbackCount: number };
  costToFake: CostToFake;
  feeBps: number;
}

export interface Snapshot {
  at: number;
  book: ScoreBook;
  feedback: FeedbackRow[];
  feeBps: number;
}

/** Chain to scores, cached for `cacheMs` (2 s for the dashboard, PE-D-033). Shared by Diligence, the buyer and the dashboard. */
export class Scorer {
  private snap: Promise<Snapshot> | null = null;
  private snapAt = 0;

  constructor(
    private readonly src: ChainSource,
    private readonly params: ScoreParams,
    private readonly funders: FunderLookup,
    private readonly cacheMs = 2000,
    private readonly now: () => number = () => Math.floor(Date.now() / 1000),
  ) {}

  snapshot(): Promise<Snapshot> {
    if (!this.snap || Date.now() - this.snapAt > this.cacheMs) {
      this.snapAt = Date.now();
      this.snap = this.build().catch((e: unknown) => {
        this.snap = null; // never cache a failure
        throw e;
      });
    }
    return this.snap;
  }

  private async build(): Promise<Snapshot> {
    const [data, feeBps] = await Promise.all([
      readChain(this.src),
      this.src.reader.readContract({ address: this.src.escrow, abi: recourseEscrowAbi, functionName: "feeBps" }),
    ]);
    const parties = [...new Set(data.receipts.flatMap((r) => [r.buyer, r.seller]))];
    const firstFunder = await this.funders(parties);
    const rows = classify(data.receipts, data.feedback, firstFunder, this.params);
    return { at: Date.now(), book: computeScores(rows, this.params, this.now()), feedback: data.feedback, feeBps };
  }

  async score(agent: Address): Promise<AgentScore> {
    return this.scoreIn(await this.snapshot(), agent);
  }

  /** score() against a given snapshot (the dashboard serves a cached one). */
  scoreIn(s: Snapshot, agent: Address): AgentScore {
    const a = getAddress(agent);
    const raw = rawScore(s.feedback, a);
    return { agent: a, grounded: s.book.scoreOf(a), raw, costToFake: costToFake(a, s.book, raw, s.feeBps, this.params), feeBps: s.feeBps };
  }

  /** For the buyer firewall: grounded score and its label. */
  async scoreOf(agent: Address): Promise<{ score: number; label: string }> {
    const g = (await this.snapshot()).book.scoreOf(getAddress(agent));
    return { score: g.score, label: g.label };
  }

  /** Median released amount for a seller, for the firewall's quote sanity check. */
  async medianPriceOf(seller: Address): Promise<bigint | null> {
    const a = getAddress(seller);
    const amounts = (await this.snapshot()).book.rows
      .filter((r) => r.seller === a && r.counted && r.outcome === 0)
      .map((r) => r.amount)
      .sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
    return amounts.length ? amounts[Math.floor(amounts.length / 2)]! : null;
  }
}
