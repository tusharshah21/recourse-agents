// pnpm demo:local: the demo story on anvil, end to end, with assertions (it doubles as an integration test in CI).
// 1. A buyer hires Diligence for a report on the Prober; Diligence buys a probe from the Prober; both release.
// 2. Two buyers hire Shady at the same time (Q17); the verifier rejects both junk deliveries; both are refunded.
// 3. A third buyer asks for Shady: its firewall refuses on the grounded score, before any money moves.
import { createServer } from "node:net";
import { buyerPolicy, checkAgent, startAgents } from "@recourse/agents";
import { Scorer, defaultParams, logFunders, type ChainSource } from "@recourse/scorer";
import { createLogger, mockIdentityRegistryAbi, StaticDirectory, type AgentRecord } from "@recourse/shared";
import { startLocalWorld, type Role } from "@recourse/testkit";
import { BuyerClient, MemoryIntentStore, type PurchaseResult } from "@recourse/x402-escrow";
import { erc20Abi, formatUnits, parseEventLogs } from "viem";

const usd = (v: bigint) => `${formatUnits(v, 6)} tUSD`;
function expect(ok: boolean, what: string): void {
  if (!ok) throw new Error(`DEMO ASSERTION FAILED: ${what}`);
  console.log(`  ok: ${what}`);
}
async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  const { port } = s.address() as { port: number };
  await new Promise((r) => s.close(r));
  return port;
}

async function main() {
  if ((process.env.RECOURSE_MODE ?? "local") !== "local") throw new Error("demo:local runs on anvil only (RECOURSE_MODE=local)");
  const log = createLogger("demo", (process.env.LOG_LEVEL as "warn" | undefined) ?? "warn");
  const world = await startLocalWorld({ feeBps: 100 });
  const stops: (() => Promise<void>)[] = [() => world.stop()];
  try {
    const a = world.accounts;
    // The deployer funds every agent by transfer, as on testnet (PE-D-030).
    for (const [role, amount] of [["buyer", 5_000_000n], ["otherBuyer", 5_000_000n], ["thirdBuyer", 5_000_000n], ["diligence", 1_000_000n]] as [Role, bigint][]) {
      await world.fund(a[role].address, amount);
    }
    // ERC-8004 identities for the sellers (mock registry, local only).
    for (const role of ["diligence", "prober", "shady"] as const) {
      const w = world.wallet(role);
      const hash = await w.writeContract({ address: world.identity, abi: mockIdentityRegistryAbi, functionName: "register", args: [`local://${role}`] });
      const [ev] = parseEventLogs({ abi: mockIdentityRegistryAbi, eventName: "Registered", logs: (await world.reader.waitForTransactionReceipt({ hash })).logs });
      await world.reader.waitForTransactionReceipt({
        hash: await w.writeContract({ address: world.identity, abi: mockIdentityRegistryAbi, functionName: "setAgentWallet", args: [ev!.args.agentId, a[role].address] }),
      });
    }

    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const records: AgentRecord[] = (["diligence", "prober", "shady", "judge"] as const).map((n) => ({ name: n, address: a[n].address, endpoint: `${base}/${n}` }));
    const directory = new StaticDirectory(records);
    const src: ChainSource = { reader: world.reader, escrow: world.escrow, token: world.token, identityRegistry: world.identity, reputationRegistry: world.reputation, fromBlock: world.deployBlock };
    const demoAgents = (["buyer", "otherBuyer", "thirdBuyer", "diligence", "prober", "shady", "judge"] as const).map((r) => a[r].address);
    const params = defaultParams(6, { trustedEvaluators: [a.judge.address], demoAgentExemptions: demoAgents });
    const scorer = new Scorer(src, params, logFunders(src), 0);
    const policy = buyerPolicy({
      mode: "local",
      chainId: world.chain.id,
      escrow: world.escrow,
      token: world.token,
      evaluators: [a.judge.address],
      perCallCap: 500_000n,
      dailyCap: 5_000_000n,
      minGroundedScore: 40,
      quoteMedianMultiplier: 5,
    });

    const agents = await startAgents({
      port,
      chainId: world.chain.id,
      reader: world.reader,
      escrow: world.escrow,
      token: world.token,
      wallets: { diligence: world.wallet("diligence"), prober: world.wallet("prober"), shady: world.wallet("shady"), judge: world.wallet("judge") },
      directory,
      scorer,
      allowLocal: true,
      prices: { diligence: 50_000n, prober: 10_000n, shady: 30_000n },
      maxSanePrice: 1_000_000n,
      balanceFloor: 200_000n,
      diligencePolicy: policy,
      log,
    });
    stops.unshift(() => agents.close());
    const buyer = (role: Role) =>
      new BuyerClient({
        wallet: world.wallet(role),
        reader: world.reader,
        policy,
        intents: new MemoryIntentStore(),
        directory,
        scoreOf: (x) => scorer.scoreOf(x),
        medianPriceOf: (x) => scorer.medianPriceOf(x),
        log: log.child(role),
      });

    console.log(`\nLocal world: escrow ${world.escrow} (100 bps), agents at ${base}\n`);
    console.log("1. Happy path: the buyer asks Diligence whether the Prober is safe to hire");
    const happy = await checkAgent(buyer("buyer"), directory, "diligence", "prober");
    expect(happy.status === "released", `buyer released payment to Diligence (${happy.status})`);
    const report = JSON.parse(new TextDecoder().decode(happy.body)) as { grounded: { score: number; label: string }; liveness: { live: boolean } | null; risk: string };
    expect(report.liveness?.live === true, "the report includes a live probe Diligence bought from the Prober");
    console.log(`  report: Prober grounded ${report.grounded.score.toFixed(1)} (${report.grounded.label}), risk ${report.risk}`);

    console.log("\n2. Scam path: two buyers hire Shady at the same time");
    const scams: PurchaseResult[] = await Promise.all([
      checkAgent(buyer("buyer"), directory, "shady", "prober"),
      checkAgent(buyer("otherBuyer"), directory, "shady", "prober"),
    ]);
    for (const [i, s] of scams.entries()) expect(s.status === "refunded", `buyer ${i + 1} was refunded after the verifier rejected Shady's junk (${s.status})`);
    const shady = await scorer.score(a.shady.address);
    expect(shady.grounded.score < 35, `Shady's grounded score fell below 35 (${shady.grounded.score.toFixed(1)}, ${shady.grounded.label})`);

    console.log("\n3. A third buyer asks for Shady");
    const third = await checkAgent(buyer("thirdBuyer"), directory, "shady", "prober");
    expect(third.status === "refused" && (third.decision?.refusedBy ?? []).includes("min-grounded-score"), `the firewall refused before paying (${third.reason})`);

    console.log("\nScores");
    console.log("  agent      grounded  confidence  label                  raw    cost to fake (grounded / raw)");
    for (const role of ["diligence", "prober", "shady"] as const) {
      const s = await scorer.score(a[role].address);
      const g = s.grounded;
      const money = (v: number | null) => (v === null ? "n/a" : `$${v.toFixed(2)}`);
      console.log(
        `  ${role.padEnd(10)} ${g.score.toFixed(1).padStart(8)}  ${g.confidence.toFixed(2).padStart(10)}  ${g.label.padEnd(21)}  ${(s.raw.score?.toFixed(1) ?? "none").padStart(5)}  ${money(s.costToFake.groundedUsd)} / ${money(s.costToFake.rawUsd)}`,
      );
    }
    const dilBal = await world.reader.readContract({ address: world.token, abi: erc20Abi, functionName: "balanceOf", args: [a.diligence.address] });
    console.log(`\nDiligence balance ${usd(dilBal)} (started at 1 tUSD; revenue from demo agents (same operator), not external revenue)`);
    console.log("\nDEMO OK");
  } finally {
    for (const stop of stops) await stop().catch(() => {});
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).stack ?? String(e)}`);
  process.exit(1);
});
