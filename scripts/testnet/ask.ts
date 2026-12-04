// pnpm testnet:ask <subject> [--execute] [--gemini] [--demo-token]: ask the buyer brain "is <subject> safe to hire?"
// against the hosted agents (AGENTS_PUBLIC_URL, https checks on). Deterministic brain by default; --gemini uses
// Gemini (GEMINI_API_KEY, GEMINI_MODEL) with the deterministic brain as fallback. resolveAgent reads ENS on Sepolia
// (address and agent-endpoint[web]) and refuses a name whose ENS address is not that agent's recorded wallet, so the
// payee is pinned by ENS and the world config together. Without --execute nothing is paid.
import { join } from "node:path";
import { geminiModel, runBrain, type BrainTools, type ChatModel } from "@recourse/agents";
import { need, sepoliaChain } from "@recourse/shared";
import { readWorld } from "@recourse/shared/world";
import { BuyerClient, FileIntentStore } from "@recourse/x402-escrow";
import { createPublicClient, getAddress, http } from "viem";
import { testnetBuyerSide } from "./agents";
import { assertHedera, banner, DEMO_TOKEN, EXECUTE, link, ROOT, testnet, TOKEN_LABEL } from "./common";

async function main() {
  const subject = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!subject) throw new Error("usage: pnpm testnet:ask <agent name or address> [--execute] [--gemini] [--demo-token]");
  const t = testnet();
  banner("testnet:ask");
  await assertHedera(t);
  const recorded = readWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!recorded) throw new Error(".recourse/world.testnet.json is missing");
  const world = DEMO_TOKEN ? { ...recorded, token: t.token, tokenSymbol: TOKEN_LABEL } : recorded;
  const publicUrl = need(t.env, "AGENTS_PUBLIC_URL");
  if (!publicUrl.startsWith("https://")) throw new Error("AGENTS_PUBLIC_URL must be https");
  const { scorer, policy, directory, log } = testnetBuyerSide(t, world, { publicUrl, local: false, logLevel: "warn" });
  const sepolia = createPublicClient({ chain: sepoliaChain(need(t.env, "SEPOLIA_RPC_URL")), transport: http() });
  const parent = t.env.ENS_PARENT_NAME;
  const buyer = new BuyerClient({
    wallet: t.wallet("BUYER"),
    reader: t.reader,
    policy,
    intents: new FileIntentStore(join(ROOT, t.env.DATA_DIR, "ask", "buyer", "intents")),
    directory,
    scoreOf: (a) => scorer.scoreOf(a),
    medianPriceOf: (a) => scorer.medianPriceOf(a),
    canReceive: t.canReceive,
    log: log.child("brain-buyer"),
  });

  const tools: BrainTools = {
    async resolveAgent(name) {
      const ens = name.includes(".") ? name : `${name}.${parent}`;
      const short = ens.split(".")[0]!;
      const known = world.agents.find((a) => a.name === short);
      const [address, endpoint] = await Promise.all([sepolia.getEnsAddress({ name: ens }), sepolia.getEnsText({ name: ens, key: "agent-endpoint[web]" })]);
      if (!known || !address || getAddress(address) !== getAddress(known.address)) return null; // ENS and the world config must agree
      return { name: short, address, endpoint: endpoint ?? null };
    },
    async getScore(name) {
      const a = world.agents.find((x) => x.name === name);
      if (!a) return null;
      const s = await scorer.score(a.address);
      return { grounded: Number(s.grounded.score.toFixed(1)), label: s.grounded.label, raw: s.raw.score, reviews: s.raw.feedbackCount };
    },
    requestService: (url, seller) => (EXECUTE ? buyer.buy(url, seller) : Promise.resolve({ status: "unavailable", reason: `dry run: would pay ${url} here` })),
  };

  const useGemini = process.argv.includes("--gemini");
  const gemini = useGemini ? geminiModel({ apiKey: need(t.env, "GEMINI_API_KEY"), model: need(t.env, "GEMINI_MODEL") }) : null;
  // Time each model step, so slow turns show up next to the tool calls.
  const model: ChatModel | null = gemini && {
    async step(transcript) {
      const t0 = Date.now();
      const out = await gemini.step(transcript);
      console.log(`  (model step ${transcript.filter((m) => m.role === "model").length + 1}: ${((Date.now() - t0) / 1000).toFixed(1)} s, ${out.calls.map((c) => c.name).join(", ") || "answer"})`);
      return out;
    },
  };
  console.log(`brain: ${useGemini ? `Gemini (${t.env.GEMINI_MODEL}), deterministic fallback` : "deterministic"}; hosted agents ${publicUrl}`);
  const run = await runBrain(subject, tools, model);
  for (const s of run.steps) console.log(`  ${s.tool}(${JSON.stringify(s.args)}) -> ${JSON.stringify(s.result, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v)).slice(0, 220)}`);
  if (run.fallbackReason) console.log(`  (fell back to the deterministic brain: ${run.fallbackReason.slice(0, 160)})`);
  const i = run.purchase?.intent;
  if (i?.createTx) console.log(`  paid: job ${i.jobId}, status ${run.purchase?.status}: createJob ${link.tx(i.createTx)}${i.settleTx ? `, settle ${link.tx(i.settleTx)}` : ""}`);
  console.log(`\n[${run.brain}] ${run.answer}`);
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
