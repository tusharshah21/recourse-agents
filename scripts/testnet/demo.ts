// pnpm testnet:demo [--execute]: the demo story on Hedera testnet with real USDC: one happy path (a report from
// Diligence, which buys a probe from the Prober) and one refund (Shady's junk rejected by the verifier). The agents
// run on this machine, so for this run only the https checks are relaxed (Q20); the run says so.
import { join } from "node:path";
import { buyerPolicy, checkAgent, startAgents } from "@recourse/agents";
import { mirrorFunders } from "@recourse/hedera";
import { Scorer, defaultParams, type ChainSource } from "@recourse/scorer";
import { createLogger, StaticDirectory } from "@recourse/shared";
import { readWorld } from "@recourse/shared/world";
import { BuyerClient, FileIntentStore, type PurchaseResult } from "@recourse/x402-escrow";
import { parseUnits } from "viem";
import { assertHedera, banner, EXECUTE, link, ROOT, testnet, usd, usdcBalance } from "./common";

const PORT = 8787;
const NEEDS = { BUYER: 200_000n, DILIGENCE: 200_000n }; // 0.2 USDC each

async function main() {
  const t = testnet();
  banner("testnet:demo");
  await assertHedera(t);
  const world = readWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!world) throw new Error(".recourse/world.testnet.json is missing: run pnpm testnet:bootstrap --execute first");
  const byRole = (role: string) => world.agents.find((a) => a.role === role)!;

  for (const [role, need] of Object.entries(NEEDS) as ["BUYER" | "DILIGENCE", bigint][]) {
    const have = await usdcBalance(t, t.account(role).address);
    console.log(`${role}: ${usd(have)} (needs ${usd(need)})`);
    if (have < need) throw new Error(`${role} is short of USDC: run the bootstrap again`);
  }
  for (const a of [world.escrow, byRole("diligence").address, byRole("prober").address, byRole("shady").address]) {
    const r = await t.canReceive(a, world.token);
    if (!r.ok) throw new Error(`${a} cannot receive USDC (${r.reason})`);
  }
  console.log("Q20: agents run locally over http; the buyer's https check and the verifier's private-address block are relaxed for this run only.");
  if (!EXECUTE) {
    console.log("would run: buyer -> Diligence report on the Prober (Diligence buys a probe), then buyer -> Shady (verifier rejects, refund)");
    return;
  }

  const log = createLogger("testnet-demo", "warn");
  const base = `http://127.0.0.1:${PORT}`;
  const directory = new StaticDirectory(world.agents.filter((a) => a.role !== "buyer").map((a) => ({ name: a.name, address: a.address, endpoint: `${base}/${a.name}` })));
  const src: ChainSource = {
    reader: t.reader,
    escrow: world.escrow,
    token: world.token,
    identityRegistry: world.identityRegistry,
    reputationRegistry: world.reputationRegistry,
    fromBlock: BigInt(world.fromBlock),
    logChunk: 1000n, // the Hedera JSON-RPC relay caps eth_getLogs ranges
  };
  const params = defaultParams(6, {
    trustedEvaluators: world.trustedEvaluators,
    ignoreFunders: world.ignoreFunders,
    demoAgentExemptions: world.agents.filter((a) => a.demoAgent).map((a) => a.address),
  });
  const scorer = new Scorer(src, params, mirrorFunders(t.mirror, world.token, world.escrow), 5000);
  const policy = buyerPolicy({
    mode: "testnet",
    chainId: 296,
    escrow: world.escrow,
    token: world.token,
    evaluators: world.trustedEvaluators,
    perCallCap: parseUnits(t.env.BUYER_PER_CALL_CAP, 6),
    dailyCap: parseUnits(t.env.BUYER_DAILY_CAP, 6),
    minGroundedScore: t.env.BUYER_MIN_GROUNDED_SCORE,
    quoteMedianMultiplier: t.env.BUYER_QUOTE_MEDIAN_MULTIPLIER,
    allowInsecureHttp: true, // Q20
  });
  const dataDir = join(ROOT, t.env.DATA_DIR, "testnet-demo");
  const agents = await startAgents({
    port: PORT,
    chainId: 296,
    reader: t.reader,
    escrow: world.escrow,
    token: world.token,
    wallets: { diligence: t.wallet("DILIGENCE"), prober: t.wallet("PROBER"), shady: t.wallet("SHADY"), judge: t.wallet("JUDGE") },
    directory,
    scorer,
    dataDir,
    canReceive: t.canReceive,
    allowLocal: true, // Q20
    prices: { diligence: parseUnits(t.env.DILIGENCE_PRICE, 6), prober: parseUnits(t.env.PROBER_PRICE, 6), shady: 30_000n },
    maxSanePrice: 1_000_000n,
    balanceFloor: parseUnits(t.env.DILIGENCE_BALANCE_FLOOR, 6),
    diligencePolicy: policy,
    log,
  });
  try {
    const buyer = new BuyerClient({
      wallet: t.wallet("BUYER"),
      reader: t.reader,
      policy,
      intents: new FileIntentStore(join(dataDir, "buyer", "intents")),
      directory,
      scoreOf: (a) => scorer.scoreOf(a),
      medianPriceOf: (a) => scorer.medianPriceOf(a),
      canReceive: t.canReceive,
      log: log.child("buyer"),
    });
    const show = (what: string, r: PurchaseResult) => {
      console.log(`\n${what}: ${r.status}${r.reason ? ` (${r.reason})` : ""}`);
      if (r.intent?.createTx) console.log(`  createJob  ${link.tx(r.intent.createTx)}`);
      if (r.intent?.settleTx) console.log(`  settle     ${link.tx(r.intent.settleTx)}`);
      const v = r.verdict as { tx?: string; verdict?: string } | undefined;
      if (v?.tx) console.log(`  verifier   ${v.verdict} ${link.tx(v.tx)}`);
      if (r.intent) console.log(`  job        ${r.intent.jobId}`);
    };
    const happy = await checkAgent(buyer, directory, "diligence", "prober");
    show("Happy path (buyer -> Diligence, report on the Prober)", happy);
    const scam = await checkAgent(buyer, directory, "shady", "prober");
    show("Scam path (buyer -> Shady)", scam);
    for (const name of ["diligence", "prober", "shady"]) {
      const s = await scorer.score(byRole(name).address);
      console.log(`${name.padEnd(10)} grounded ${s.grounded.score.toFixed(1)} (${s.grounded.label}), ${s.grounded.countedReceipts} receipts`);
    }
    console.log(`\nescrow ${link.contract(world.escrow)}`);
    if (happy.status !== "released" || scam.status !== "refunded") process.exitCode = 1;
  } finally {
    await agents.close();
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
