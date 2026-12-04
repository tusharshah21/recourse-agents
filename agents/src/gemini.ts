// Gemini as the buyer brain's ChatModel (brief 4.4): @google/genai with function calling, the model name from config,
// retries with backoff on rate limits and server errors. The model's own turns go back exactly as received, so
// thought signatures survive between steps.
import { GoogleGenAI, type Content, type FunctionDeclaration } from "@google/genai";
import type { ChatModel, Message } from "./brain";

const TOOLS: FunctionDeclaration[] = [
  {
    name: "resolveAgent",
    description: "Find an agent by ENS name (e.g. diligence.recourse-agents.eth) or short name: its wallet address and HTTP endpoint.",
    parametersJsonSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
  },
  {
    name: "getScore",
    description: "An agent's Recourse grounded score (from paid escrow receipts), its confidence label, and its raw ERC-8004 review score.",
    parametersJsonSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
  },
  {
    name: "requestService",
    description: "Buy one service over HTTP 402 with escrow. The URL must be under a resolved agent's endpoint. A spend firewall may refuse.",
    parametersJsonSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
  },
];

function toContents(transcript: Message[]): Content[] {
  const out: Content[] = [];
  for (const m of transcript) {
    if (m.role === "user") out.push({ role: "user", parts: [{ text: m.text }] });
    else if (m.role === "model") out.push((m.raw as Content | null) ?? { role: "model", parts: m.calls.map((c) => ({ functionCall: { name: c.name, args: c.args } })) });
    else {
      const part = { functionResponse: { name: m.name, response: { result: m.result } } };
      const last = out[out.length - 1];
      if (last?.role === "user" && last.parts?.every((p) => p.functionResponse)) last.parts.push(part); // one turn's responses together
      else out.push({ role: "user", parts: [part] });
    }
  }
  return out;
}

const retryable = (e: unknown) => /\b(429|500|502|503|504)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|fetch failed|abort|timed? ?out/i.test(String((e as Error)?.message ?? e));

export function geminiModel(o: { apiKey: string; model: string; attempts?: number; timeoutMs?: number; sleep?: (ms: number) => Promise<void> }): ChatModel {
  // A stalled request must end, or the deterministic fallback never runs: 30 s per call, at most 3 attempts.
  const ai = new GoogleGenAI({ apiKey: o.apiKey, httpOptions: { timeout: o.timeoutMs ?? 30_000 } });
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  return {
    async step(transcript) {
      const contents = toContents(transcript); // the first message carries the instructions and the subject
      for (let attempt = 1; ; attempt++) {
        try {
          const res = await ai.models.generateContent({
            model: o.model,
            contents,
            config: { tools: [{ functionDeclarations: TOOLS }], temperature: 0 },
          });
          const calls = (res.functionCalls ?? []).map((c) => ({ name: c.name ?? "", args: c.args ?? {} }));
          // Read the text only when the model calls no tool (the SDK warns when .text skips functionCall parts).
          return { calls, text: calls.length ? null : (res.text ?? null), raw: res.candidates?.[0]?.content ?? null };
        } catch (e) {
          if (attempt >= (o.attempts ?? 3) || !retryable(e)) throw e;
          await sleep(1000 * 2 ** (attempt - 1));
        }
      }
    },
  };
}
