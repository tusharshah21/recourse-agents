// Diligence: the paid trust report (brief 3.7), the entrant for "Most Profitable Agent". It pays its own inputs: a
// liveness probe bought from the prober through the same escrow, plus escrow fees.
import { proberCheck, SCHEMA, type DiligenceReport, type Directory, type Logger, type ProberCheck } from "@recourse/shared";
import { DEMO_AGENT_LABEL, type AgentScore, type Grounded } from "@recourse/scorer";
import { matchPath, sendJson, type BuyerClient, type Handler, type PaidRoute, type Reader } from "@recourse/x402-escrow";
import { erc20Abi, getAddress, isAddress, type Address } from "viem";

export interface DiligenceDeps {
  directory: Directory;
  scorer: { score(agent: Address): Promise<AgentScore> };
  /** Diligence's own buyer client: it buys probes like any other buyer, firewall included. */
  buyer: BuyerClient;
  proberName: string;
  basePrice: bigint;
  /** Refuse work below this token balance (it could not pay for its probe). */
  balanceFloor: bigint;
  reader: Reader;
  token: Address;
  log: Logger;
  now?: () => number;
}

const PREVIEW_TTL_MS = 30_000;

export function riskOf(g: Grounded, liveness: ProberCheck | null): DiligenceReport["risk"] {
  const refunds = g.refundedRejected + g.refundedNoDelivery;
  if (g.score < 35 || (refunds > g.released && g.score < 50)) return "high";
  if (liveness && (!liveness.live || liveness.payeeMatches === false)) return "high";
  if (g.countedReceipts === 0) return "unknown";
  if (g.score >= 60 && (g.label === "medium" || g.label === "high")) return "low";
  return "medium";
}

export function evidenceNote(g: Grounded): string | null {
  if (!g.sameOperatorReceipts) return null;
  const all = g.sameOperatorReceipts === g.countedReceipts;
  return `${g.sameOperatorReceipts} of ${g.countedReceipts} counted receipts are between ${DEMO_AGENT_LABEL}; ${all ? "read this score as a demonstration, not as reputation" : "they are labelled and give no buyer standing"}.`;
}

export function createDiligence(d: DiligenceDeps) {
  const now = d.now ?? Date.now;
  let inflight = 0;
  const previews = new Map<string, { at: number; body: unknown }>();

  async function resolve(query: string): Promise<{ address: Address; name: string | null }> {
    const rec = await d.directory.resolve(query);
    if (rec) return { address: rec.address, name: rec.name };
    if (isAddress(query, { strict: false })) return { address: getAddress(query), name: null };
    throw new Error(`unknown agent ${query}`);
  }

  async function probe(query: string): Promise<ProberCheck | null> {
    const prober = await d.directory.resolve(d.proberName);
    if (!prober?.endpoint) return null;
    const res = await d.buyer.buy(`${prober.endpoint.replace(/\/$/, "")}/check/${encodeURIComponent(query)}`, d.proberName);
    if (res.status !== "released" || !res.body) {
      d.log.warn("probe not bought", { query, status: res.status, reason: res.reason });
      return null;
    }
    return proberCheck.parse(JSON.parse(new TextDecoder().decode(res.body)));
  }

  async function report(query: string): Promise<DiligenceReport> {
    const agent = await resolve(query);
    const s = await d.scorer.score(agent.address);
    const liveness = await probe(query).catch((e: unknown) => {
      d.log.warn("probe failed", { query, error: (e as Error).message });
      return null;
    });
    const g = s.grounded;
    return {
      schema: SCHEMA.diligenceReport,
      query,
      agent,
      grounded: {
        score: g.score,
        confidence: g.confidence,
        label: g.label,
        countedReceipts: g.countedReceipts,
        excludedReceipts: g.excludedReceipts,
        independentCounterparties: g.independentCounterparties,
        sameOperatorReceipts: g.sameOperatorReceipts,
      },
      raw: s.raw,
      costToFake: { groundedUsd: s.costToFake.groundedUsd, rawUsd: s.costToFake.rawUsd, requirement: s.costToFake.requirement },
      liveness,
      risk: riskOf(g, liveness),
      evidenceNote: evidenceNote(g),
      generatedAt: Math.floor(now() / 1000),
    };
  }

  const route: PaidRoute = {
    path: "/report/:agent",
    schema: SCHEMA.diligenceReport,
    description: "Trust report: grounded score, raw score, cost to fake, liveness probe, risk",
    // Adaptive pricing: up to twice the base price while reports are in progress.
    price: () => d.basePrice + (d.basePrice * BigInt(Math.min(inflight, 4))) / 4n,
    minPrice: d.basePrice,
    handle: async ({ params }) => {
      inflight++;
      try {
        return await report(params.agent!);
      } finally {
        inflight--;
      }
    },
  };

  async function refuseWork(): Promise<string | null> {
    const balance = await d.reader.readContract({ address: d.token, abi: erc20Abi, functionName: "balanceOf", args: [d.buyer.address] });
    return balance < d.balanceFloor ? `balance ${balance} is below the floor ${d.balanceFloor}; cannot pay for probes` : null;
  }

  /** Free preview (PE-D-029): score, confidence and label only, re-read at most every 30 s per agent. */
  const preview: Handler = async (req, res, path) => {
    const params = req.method === "GET" ? matchPath("/preview/:agent", path) : null;
    if (!params) return false;
    const key = params.agent!.toLowerCase();
    const hit = previews.get(key);
    if (hit && now() - hit.at < PREVIEW_TTL_MS) {
      sendJson(res, 200, hit.body);
      return true;
    }
    let agent: { address: Address; name: string | null };
    try {
      agent = await resolve(params.agent!);
    } catch (e) {
      sendJson(res, 404, { error: (e as Error).message });
      return true;
    }
    const g = (await d.scorer.score(agent.address)).grounded;
    const body = { query: params.agent, agent, score: g.score, confidence: g.confidence, label: g.label, evidenceNote: evidenceNote(g), paidReport: `/report/${params.agent}` };
    previews.set(key, { at: now(), body });
    sendJson(res, 200, body);
    return true;
  };

  return { route, refuseWork, preview, report };
}
