// pnpm testnet:demo [--execute] [--hosted]: the demo story on Hedera testnet with real USDC: one happy path (a report
// from Diligence, which buys a probe from the Prober; with --hosted, buyer and buyer2 each buy one at the same time, so
// Diligence buys two probes) and one refund (Shady's junk rejected by the verifier). Q17: two buyers are scammed by
// Shady at once, then a third buyer is refused on the grounded score.
// Default: the agents run on this machine, so for this run only the https checks are relaxed (Q20); the run says so.
// --hosted: the agents are the hosted service at AGENTS_PUBLIC_URL (https, no Q20 relaxation). The hosted service owns
// the Diligence key then (one sender per account on Hedera, D-013), so the second scammed buyer is buyer2, a demo
// wallet of its own (until Dec 5 it was the deployer, which judges could read as the operator paying the scammer).
import { join } from "node:path";
import { checkAgent } from "@recourse/agents";
import type { RefusalRecord } from "@recourse/hedera";
import { hcsClient, submitMessage } from "@recourse/hedera/hcs";
import { need } from "@recourse/shared";
import { readWorld } from "@recourse/shared/world";
import { BuyerClient, FileIntentStore, MemoryIntentStore, type BuyerConfig, type IntentStore, type PurchaseResult } from "@recourse/x402-escrow";
import { createWalletClient, http, parseUnits } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { startTestnetAgents, testnetBuyerSide } from "./agents";
import { assertHedera, banner, DEMO_TOKEN, EXECUTE, link, ROOT, testnet, TOKEN_LABEL, usd, usdcBalance, type RoleKey } from "./common";

const PORT = 8787;
const HOSTED = process.argv.includes("--hosted");
const SECOND: RoleKey = HOSTED ? "BUYER2" : "DILIGENCE";
const SHADY_PRICE = 30_000n; // as in agents.ts
// --pace=<seconds> (pnpm video:run): pause between the acts so the live town plays each one on its own; the dashboard
// reads the chain every 45 s and the town polls every 10 s, so 60 s keeps the acts apart on screen.
const PACE = Number(process.argv.find((a) => a.startsWith("--pace="))?.slice(7) ?? 0);
const pause = async (next: string) => {
  if (!PACE) return;
  console.log(`\n... next: ${next}, in ${PACE} s`);
  await new Promise((r) => setTimeout(r, PACE * 1000));
};

async function main() {
  const t = testnet();
  banner(`testnet:demo${HOSTED ? " --hosted" : ""}`);
  await assertHedera(t);
  const recorded = readWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!recorded) throw new Error(".recourse/world.testnet.json is missing: run pnpm testnet:bootstrap --execute first");
  // D-012: the demo token is allowlisted for this run only (the buyer policy and sellers take the world's token).
  const world = DEMO_TOKEN ? { ...recorded, token: t.token, tokenSymbol: TOKEN_LABEL } : recorded;
  const byRole = (role: string) => world.agents.find((a) => a.role === role)!;
  // Its jobs must carry the "demo agents" label everywhere the world config is read (scorer, dashboard, testnet:outside).
  if (HOSTED && !world.agents.some((a) => a.address === t.account(SECOND).address))
    throw new Error("buyer2 is not in the world config: run pnpm testnet:bootstrap --execute, then put the new world JSON on Render and Vercel");

  // buyer2 (hosted) pays for a report and for one scam (refunded later), both before any refund lands.
  const NEEDS: Partial<Record<RoleKey, bigint>> = { BUYER: 200_000n, DILIGENCE: 200_000n, ...(HOSTED ? { BUYER2: parseUnits(t.env.DILIGENCE_PRICE, 6) + SHADY_PRICE } : {}) };
  for (const [role, want] of Object.entries(NEEDS) as [RoleKey, bigint][]) {
    const have = await usdcBalance(t, t.account(role).address);
    console.log(`${role}: ${usd(have)} (needs ${usd(want)})`);
    if (have < want) throw new Error(`${role} is short of ${TOKEN_LABEL}: run the bootstrap again`);
  }
  for (const a of [world.escrow, byRole("diligence").address, byRole("prober").address, byRole("shady").address]) {
    const r = await t.canReceive(a, world.token);
    if (!r.ok) throw new Error(`${a} cannot receive ${TOKEN_LABEL} (${r.reason})`);
  }
  let publicUrl = `http://127.0.0.1:${PORT}`;
  if (HOSTED) {
    publicUrl = need(t.env, "AGENTS_PUBLIC_URL").replace(/\/$/, "");
    if (!publicUrl.startsWith("https://")) throw new Error("AGENTS_PUBLIC_URL must be https for --hosted");
    const health = await fetch(`${publicUrl}/health`, { signal: AbortSignal.timeout(60_000) }); // a sleeping free service wakes in ~30 s
    if (!health.ok) throw new Error(`${publicUrl}/health answered ${health.status}`);
    console.log(`hosted agents at ${publicUrl}: /health ${health.status}; https checks on (no Q20 relaxation)`);
  } else {
    console.log("Q20: agents run locally over http; the buyer's https check and the verifier's private-address block are relaxed for this run only.");
  }
  if (!EXECUTE) {
    console.log(`would run: ${HOSTED ? "buyer and buyer2 -> Diligence reports on the Prober at the same time (Diligence buys a probe for each)" : "buyer -> Diligence report on the Prober (Diligence buys a probe)"}; two naive buyers (no minimum score set; buyer and ${SECOND} wallets) -> Shady at once (verifier rejects, two refunds); a third buyer with the minimum score refused`);
    return;
  }

  const dataDir = join(ROOT, t.env.DATA_DIR, HOSTED ? "testnet-demo-hosted" : "testnet-demo");
  const opts = { port: PORT, publicUrl, local: !HOSTED, dataDir, logLevel: "warn" as const };
  const side = HOSTED ? { ...testnetBuyerSide(t, world, opts), agents: null } : await startTestnetAgents(t, world, opts);
  const { directory, scorer, policy, log } = side;
  try {
    // D-019: once Shady's grounded score is low, any buyer with the score floor refuses it, so the two scammed buyers
    // are naive ones (no score floor; every other firewall check stays on). The escrow and the verifier still refund
    // them in full; the third buyer has the full firewall and never pays.
    const naive = { ...policy, minGroundedScore: 0 };
    const buyerFor = (wallet: BuyerConfig["wallet"], intents: IntentStore, name: string, p = policy) =>
      new BuyerClient({
        wallet,
        reader: t.reader,
        policy: p,
        intents,
        directory,
        scoreOf: (a) => scorer.scoreOf(a),
        medianPriceOf: (a) => scorer.medianPriceOf(a),
        canReceive: t.canReceive,
        log: log.child(name),
      });
    const buyer = buyerFor(t.wallet("BUYER"), new FileIntentStore(join(dataDir, "buyer", "intents")), "buyer");
    // Same process as the local agents, so a shared wallet still goes through one send lane (D-013).
    const naiveBuyer = buyerFor(t.wallet("BUYER"), new FileIntentStore(join(dataDir, "naive-buyer", "intents")), "naive-buyer", naive);
    const second = buyerFor(t.wallet(SECOND), new FileIntentStore(join(dataDir, "second", "intents")), "second-buyer", naive);
    const show = (what: string, r: PurchaseResult) => {
      console.log(`\n${what}: ${r.status}${r.reason ? ` (${r.reason})` : ""}`);
      if (r.intent?.createTx) console.log(`  createJob  ${link.tx(r.intent.createTx)}`);
      if (r.intent?.settleTx) console.log(`  settle     ${link.tx(r.intent.settleTx)}`);
      const v = r.verdict as { tx?: string; verdict?: string } | undefined;
      if (v?.tx) console.log(`  verifier   ${v.verdict} ${link.tx(v.tx)}`);
      if (r.intent) console.log(`  job        ${r.intent.jobId}`);
    };
    // Hosted: buyer2, with the full firewall, buys a report at the same moment, so two jobs (and two probes) overlap.
    const reportBuyers = HOSTED ? [buyer, buyerFor(t.wallet(SECOND), new FileIntentStore(join(dataDir, "second-report", "intents")), "second-report-buyer")] : [buyer];
    const happies = await Promise.all(reportBuyers.map((b) => checkAgent(b, directory, "diligence", "prober")));
    happies.forEach((h, i) => show(i ? `Happy path, concurrent (${SECOND.toLowerCase()} -> Diligence, report on the Prober)` : "Happy path (buyer -> Diligence, report on the Prober)", h));
    await pause("two naive buyers hire Shady at once");
    // Q17: two buyers hire Shady at the same time; then a third, fresh and unfunded, buyer must be refused by its
    // firewall before paying.
    const scams = await Promise.all([checkAgent(naiveBuyer, directory, "shady", "prober"), checkAgent(second, directory, "shady", "prober")]);
    show("Scam path (naive buyer (no minimum score set), buyer wallet -> Shady)", scams[0]);
    show(`Scam path, concurrent (naive buyer (no minimum score set), ${SECOND.toLowerCase()} wallet -> Shady)`, scams[1]);
    await pause("a third buyer, with a minimum score, asks for Shady");
    const fresh = createWalletClient({ chain: t.chain, transport: http(t.env.HEDERA_RPC_URL), account: privateKeyToAccount(generatePrivateKey()) });
    const third = await checkAgent(buyerFor(fresh, new MemoryIntentStore(), "third-buyer"), directory, "shady", "prober");
    const refused = third.status === "refused" && (third.decision?.refusedBy ?? []).includes("min-grounded-score");
    console.log(`\nThird buyer (minimum score ${policy.minGroundedScore} set) -> Shady: ${third.status} (${third.reason ?? ""}): ${refused ? "refused on the grounded score before paying" : "NOT REFUSED"}`);
    // D-024: a refusal moves no money, so it leaves no escrow event; record the decision on HCS for the ledger and town.
    const decisions = t.env.HCS_DECISIONS_TOPIC_ID;
    if (refused && third.decision && decisions) {
      const record: RefusalRecord = {
        v: 1,
        kind: "refusal",
        buyer: fresh.account.address,
        seller: byRole("shady").address,
        refusedBy: third.decision.refusedBy,
        detail: third.decision.checks
          .filter((c) => !c.ok)
          .map((c) => c.detail)
          .join("; "),
        block: Number(await t.reader.getBlockNumber()),
      };
      const operator = (await t.mirror.account(t.account("DEPLOYER").address))?.account;
      if (!operator) throw new Error("the deployer has no Hedera account");
      const client = hcsClient(operator, need(t.env, "DEPLOYER_PRIVATE_KEY"));
      try {
        const r = await submitMessage(client, decisions, JSON.stringify(record));
        console.log(`  decision recorded on HCS topic ${decisions}, message #${r.seq} (tx ${r.tx})`);
      } finally {
        client.close();
      }
    }
    for (const name of ["diligence", "prober", "shady"]) {
      const s = await scorer.score(byRole(name).address);
      console.log(`${name.padEnd(10)} grounded ${s.grounded.score.toFixed(1)} (${s.grounded.label}), ${s.grounded.countedReceipts} receipts`);
    }
    console.log(`\nescrow ${link.contract(world.escrow)}`);
    if (happies.some((h) => h.status !== "released") || scams.some((s) => s.status !== "refunded") || !refused) process.exitCode = 1;
  } finally {
    await side.agents?.close();
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
