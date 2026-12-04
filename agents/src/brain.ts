// The buyer's brain (brief 3.7): decide whom to hire for "is <subject> safe to hire?", using three tools:
// resolveAgent(name), getScore(name), requestService(url). The model never moves money: requestService goes through
// the BuyerClient, whose firewall has the final say, and the brain itself allows one paid call per run, only to a URL
// under an endpoint that resolveAgent returned. The deterministic brain is the default (and the fallback).
import type { PurchaseResult } from "@recourse/x402-escrow";
import type { Address } from "viem";

export interface ResolvedAgent {
  name: string;
  address: Address;
  endpoint: string | null;
}

export interface BrainTools {
  resolveAgent(name: string): Promise<ResolvedAgent | null>;
  getScore(name: string): Promise<{ grounded: number; label: string; raw: number | null; reviews: number } | null>;
  /** Pays through the BuyerClient (firewall decides); `seller` is the resolved agent the URL belongs to. */
  requestService(url: string, seller: string): Promise<PurchaseResult>;
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}
export type Message =
  | { role: "user"; text: string }
  | { role: "model"; calls: ToolCall[]; text: string | null; raw: unknown }
  | { role: "tool"; name: string; result: unknown };

/** One model step: given the transcript, call tools or answer. `raw` is the provider's own turn, sent back as is. */
export interface ChatModel {
  step(transcript: Message[]): Promise<{ calls: ToolCall[]; text: string | null; raw: unknown }>;
}

export interface BrainStep {
  tool: string;
  args: Record<string, unknown>;
  result: unknown;
}
export interface BrainRun {
  brain: "gemini" | "deterministic";
  steps: BrainStep[];
  answer: string;
  purchase: PurchaseResult | null;
  fallbackReason?: string;
}

export const BRAIN_INSTRUCTIONS =
  "You are a careful buyer agent. Task: decide whether an AI agent is safe to hire. Use resolveAgent to find the " +
  "Diligence agent (diligence.recourse-agents.eth), getScore to check that Diligence itself is trustworthy, then " +
  "requestService with <diligence endpoint>/report/<subject> to buy one trust report (paid through an escrow; a " +
  "firewall may refuse). Buy at most one report. Then answer in two sentences: hire or not, and why, citing the " +
  "report's risk and grounded score. Never invent numbers.";

const reportOf = (p: PurchaseResult | null): Record<string, unknown> | null => {
  if (!p?.body) return null;
  try {
    return JSON.parse(new TextDecoder().decode(p.body)) as Record<string, unknown>;
  } catch {
    return null;
  }
};

/** A plain-words answer from the purchase alone (deterministic path, and when a model stops early). */
function summarize(subject: string, p: PurchaseResult | null): string {
  const r = reportOf(p) as { risk?: string; grounded?: { score?: number; label?: string }; raw?: { score?: number | null; feedbackCount?: number } } | null;
  if (!p) return `No report bought on ${subject}.`;
  if (!r) return `No report on ${subject}: ${p.status}${p.reason ? ` (${p.reason})` : ""}.`;
  const hire = r.risk === "low" ? "Looks safe to hire" : r.risk === "unknown" ? "Not enough evidence to decide" : "Do not hire";
  return `${hire} ${subject}: risk ${r.risk}, grounded score ${r.grounded?.score?.toFixed(1)} (${r.grounded?.label}), raw ERC-8004 score ${r.raw?.score ?? "none"} from ${r.raw?.feedbackCount ?? 0} reviews.`;
}

async function deterministic(subject: string, tools: BrainTools): Promise<BrainRun> {
  const steps: BrainStep[] = [];
  const agent = await tools.resolveAgent("diligence");
  steps.push({ tool: "resolveAgent", args: { name: "diligence" }, result: agent });
  if (!agent?.endpoint) return { brain: "deterministic", steps, answer: "Diligence is not reachable.", purchase: null };
  const score = await tools.getScore(agent.name);
  steps.push({ tool: "getScore", args: { name: agent.name }, result: score });
  const url = `${agent.endpoint.replace(/\/$/, "")}/report/${encodeURIComponent(subject)}`;
  const purchase = await tools.requestService(url, agent.name);
  steps.push({ tool: "requestService", args: { url }, result: { status: purchase.status, reason: purchase.reason } });
  return { brain: "deterministic", steps, answer: summarize(subject, purchase), purchase };
}

async function withModel(subject: string, tools: BrainTools, model: ChatModel, maxTurns: number): Promise<BrainRun & { partial?: Error }> {
  const steps: BrainStep[] = [];
  const resolved = new Map<string, ResolvedAgent>();
  let purchase: PurchaseResult | null = null;
  const transcript: Message[] = [{ role: "user", text: `${BRAIN_INSTRUCTIONS}\nSubject: ${subject}` }];

  const call = async ({ name, args }: ToolCall): Promise<unknown> => {
    const str = (k: string) => (typeof args[k] === "string" ? args[k] : "");
    if (name === "resolveAgent") {
      const a = await tools.resolveAgent(str("name"));
      if (a) resolved.set(a.name, a);
      return a ?? { error: `no agent named ${str("name")}` };
    }
    if (name === "getScore") return (await tools.getScore(str("name").split(".")[0]!)) ?? { error: "no score" };
    if (name === "requestService") {
      const url = str("url");
      const seller = [...resolved.values()].find((a) => a.endpoint && url.startsWith(`${a.endpoint.replace(/\/$/, "")}/`));
      if (!seller) return { error: "url is not under a resolved agent's endpoint: call resolveAgent first" };
      if (purchase) return { error: "already bought one report in this run" };
      purchase = await tools.requestService(url, seller.name);
      return { status: purchase.status, reason: purchase.reason ?? null, report: reportOf(purchase) };
    }
    return { error: `unknown tool ${name}` };
  };

  try {
    for (let turn = 0; turn < maxTurns; turn++) {
      const out = await model.step(transcript);
      transcript.push({ role: "model", ...out });
      if (!out.calls.length) return { brain: "gemini", steps, answer: out.text?.trim() || summarize(subject, purchase), purchase };
      for (const c of out.calls) {
        const result = await call(c);
        steps.push({ tool: c.name, args: c.args, result });
        transcript.push({ role: "tool", name: c.name, result });
      }
    }
    return { brain: "gemini", steps, answer: summarize(subject, purchase), purchase };
  } catch (e) {
    return { brain: "gemini", steps, answer: summarize(subject, purchase), purchase, partial: e as Error };
  }
}

/** Run the brain on `subject`. With no model, or if the model fails before buying, the deterministic brain runs. */
export async function runBrain(subject: string, tools: BrainTools, model: ChatModel | null, maxTurns = 8): Promise<BrainRun> {
  if (!model) return deterministic(subject, tools);
  const { partial, ...run } = await withModel(subject, tools, model, maxTurns);
  if (!partial) return run;
  if (run.purchase) return run; // already paid: answer from what was bought, never buy again
  return { ...(await deterministic(subject, tools)), fallbackReason: partial.message };
}
