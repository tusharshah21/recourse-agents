import type { PurchaseResult } from "@recourse/x402-escrow";
import { describe, expect, it } from "vitest";
import { runBrain, type BrainTools, type ChatModel, type ToolCall } from "../src/brain";

const DILIGENCE = { name: "diligence", address: "0x511Fde877b4A133b976F9AF9cB5cF2c9960dF47B" as const, endpoint: "https://agents.example/diligence" };
const report = { schema: "diligence-report/v1", risk: "high", grounded: { score: 24.6, label: "medium" }, raw: { score: 100, feedbackCount: 20 } };

function fakeTools() {
  const bought: string[] = [];
  const tools: BrainTools = {
    resolveAgent: (name) => Promise.resolve(name.startsWith("diligence") ? DILIGENCE : null),
    getScore: () => Promise.resolve({ grounded: 53.4, label: "insufficient evidence", raw: null, reviews: 0 }),
    requestService: (url): Promise<PurchaseResult> => {
      bought.push(url);
      return Promise.resolve({ status: "released", body: new TextEncoder().encode(JSON.stringify(report)) });
    },
  };
  return { tools, bought };
}

/** A scripted model: returns the given turns in order, recording what it was shown. */
function scripted(turns: { calls?: ToolCall[]; text?: string }[]): ChatModel & { seen: number } {
  let i = 0;
  return {
    seen: 0,
    step(transcript) {
      this.seen = transcript.length;
      const t = turns[i++];
      if (!t) return Promise.reject(new Error("script exhausted"));
      return Promise.resolve({ calls: t.calls ?? [], text: t.text ?? null, raw: null });
    },
  };
}

describe("buyer brain", () => {
  it("deterministic: resolves Diligence, reads its score, buys one report, answers from it", async () => {
    const { tools, bought } = fakeTools();
    const run = await runBrain("shady", tools, null);
    expect(run.brain).toBe("deterministic");
    expect(run.steps.map((s) => s.tool)).toEqual(["resolveAgent", "getScore", "requestService"]);
    expect(bought).toEqual(["https://agents.example/diligence/report/shady"]);
    expect(run.answer).toContain("high");
  });

  it("model: its tool calls drive the run, and its final text is the answer", async () => {
    const { tools, bought } = fakeTools();
    const model = scripted([
      { calls: [{ name: "resolveAgent", args: { name: "diligence.recourse-agents.eth" } }] },
      { calls: [{ name: "getScore", args: { name: "diligence" } }] },
      { calls: [{ name: "requestService", args: { url: "https://agents.example/diligence/report/shady" } }] },
      { text: "Do not hire shady: high risk." },
    ]);
    const run = await runBrain("shady", tools, model);
    expect(run.brain).toBe("gemini");
    expect(bought).toHaveLength(1);
    expect(run.purchase?.status).toBe("released");
    expect(run.answer).toBe("Do not hire shady: high risk.");
  });

  it("model: cannot pay a URL outside a resolved agent's endpoint, nor pay twice", async () => {
    const { tools, bought } = fakeTools();
    const model = scripted([
      { calls: [{ name: "requestService", args: { url: "https://evil.example/pay-me" } }] },
      { calls: [{ name: "resolveAgent", args: { name: "diligence" } }] },
      { calls: [{ name: "requestService", args: { url: "https://agents.example/diligence/report/shady" } }] },
      { calls: [{ name: "requestService", args: { url: "https://agents.example/diligence/report/prober" } }] },
      { text: "done" },
    ]);
    const run = await runBrain("shady", tools, model);
    expect(bought).toEqual(["https://agents.example/diligence/report/shady"]);
    const error = (i: number) => (run.steps[i]!.result as { error?: string }).error ?? "";
    expect(error(0)).toContain("not under a resolved agent");
    expect(error(3)).toContain("already bought");
  });

  it("falls back to the deterministic brain when the model fails before buying", async () => {
    const { tools, bought } = fakeTools();
    const run = await runBrain("shady", tools, { step: () => Promise.reject(new Error("429 rate limited")) });
    expect(run.brain).toBe("deterministic");
    expect(run.fallbackReason).toContain("429");
    expect(bought).toHaveLength(1);
  });

  it("never falls back (and so never pays twice) once the model has bought", async () => {
    const { tools, bought } = fakeTools();
    const model = scripted([
      { calls: [{ name: "resolveAgent", args: { name: "diligence" } }] },
      { calls: [{ name: "requestService", args: { url: "https://agents.example/diligence/report/shady" } }] },
      // then the script runs out: the model errors after paying
    ]);
    const run = await runBrain("shady", tools, model);
    expect(run.brain).toBe("gemini");
    expect(bought).toHaveLength(1);
    expect(run.answer).toContain("high");
  });
});
