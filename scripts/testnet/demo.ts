// pnpm testnet:demo [--execute]: the demo story on Hedera testnet with real USDC: one happy path (a report from
// Diligence, which buys a probe from the Prober) and one refund (Shady's junk rejected by the verifier). The agents
// run on this machine, so for this run only the https checks are relaxed (Q20); the run says so. Q17: two buyers are
// scammed by Shady at once, then a third buyer is refused on the grounded score.
import { join } from "node:path";
import { checkAgent } from "@recourse/agents";
import { readWorld } from "@recourse/shared/world";
import { BuyerClient, FileIntentStore, MemoryIntentStore, type PurchaseResult } from "@recourse/x402-escrow";
import { createWalletClient, http } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { startTestnetAgents } from "./agents";
import { assertHedera, banner, DEMO_TOKEN, EXECUTE, link, ROOT, testnet, TOKEN_LABEL, usd, usdcBalance } from "./common";

const PORT = 8787;
const NEEDS = { BUYER: 200_000n, DILIGENCE: 200_000n }; // 0.2 USDC each

async function main() {
  const t = testnet();
  banner("testnet:demo");
  await assertHedera(t);
  const recorded = readWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!recorded) throw new Error(".recourse/world.testnet.json is missing: run pnpm testnet:bootstrap --execute first");
  // D-012: the demo token is allowlisted for this run only (the buyer policy and sellers take the world's token).
  const world = DEMO_TOKEN ? { ...recorded, token: t.token, tokenSymbol: TOKEN_LABEL } : recorded;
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
    console.log("would run: buyer -> Diligence report on the Prober (Diligence buys a probe); buyer and Diligence -> Shady at once (verifier rejects, two refunds); a third buyer refused");
    return;
  }

  const dataDir = join(ROOT, t.env.DATA_DIR, "testnet-demo");
  const { agents, directory, scorer, policy, log } = await startTestnetAgents(t, world, {
    port: PORT,
    publicUrl: `http://127.0.0.1:${PORT}`,
    local: true,
    dataDir,
    logLevel: "warn",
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
    // Q17: two buyers hire Shady at the same time (the second is the Diligence agent's own buyer client, so no extra
    // funded key is needed); then a third, fresh and unfunded, buyer must be refused by its firewall before paying.
    const scams = await Promise.all([checkAgent(buyer, directory, "shady", "prober"), checkAgent(agents.diligenceBuyer, directory, "shady", "prober")]);
    show("Scam path (buyer -> Shady)", scams[0]);
    show("Scam path, concurrent (Diligence's wallet -> Shady)", scams[1]);
    const third = await checkAgent(
      new BuyerClient({
        wallet: createWalletClient({ chain: t.chain, transport: http(t.env.HEDERA_RPC_URL), account: privateKeyToAccount(generatePrivateKey()) }),
        reader: t.reader,
        policy,
        intents: new MemoryIntentStore(),
        directory,
        scoreOf: (a) => scorer.scoreOf(a),
        medianPriceOf: (a) => scorer.medianPriceOf(a),
        canReceive: t.canReceive,
        log: log.child("third-buyer"),
      }),
      directory,
      "shady",
      "prober",
    );
    const refused = third.status === "refused" && (third.decision?.refusedBy ?? []).includes("min-grounded-score");
    console.log(`\nThird buyer -> Shady: ${third.status} (${third.reason ?? ""}): ${refused ? "refused on the grounded score before paying" : "NOT REFUSED"}`);
    for (const name of ["diligence", "prober", "shady"]) {
      const s = await scorer.score(byRole(name).address);
      console.log(`${name.padEnd(10)} grounded ${s.grounded.score.toFixed(1)} (${s.grounded.label}), ${s.grounded.countedReceipts} receipts`);
    }
    console.log(`\nescrow ${link.contract(world.escrow)}`);
    if (happy.status !== "released" || scams.some((s) => s.status !== "refunded") || !refused) process.exitCode = 1;
  } finally {
    await agents.close();
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
