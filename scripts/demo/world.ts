// The local demo world shared by demo:local and sybil:local: anvil, contracts, funded agents with ERC-8004
// identities, the combined agents service, a scorer and buyer factories. Local only (PE-D-020).
import { createServer } from "node:net";
import { buyerPolicy, startAgents } from "@recourse/agents";
import { Scorer, defaultParams, logFunders, type ChainSource } from "@recourse/scorer";
import { createLogger, mockIdentityRegistryAbi, StaticDirectory, type AgentRecord } from "@recourse/shared";
import { startLocalWorld, type Role } from "@recourse/testkit";
import { BuyerClient, MemoryIntentStore } from "@recourse/x402-escrow";
import { parseEventLogs } from "viem";

export function expect(ok: boolean, what: string): void {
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

const FUNDING: [Role, bigint][] = [
  ["buyer", 5_000_000n],
  ["otherBuyer", 5_000_000n],
  ["thirdBuyer", 5_000_000n],
  ["diligence", 1_000_000n],
  // Sellers and the verifier get a little too: on testnet the deployer first-funds every agent (PE-D-030).
  ["prober", 100_000n],
  ["shady", 100_000n],
  ["judge", 100_000n],
];

export async function startDemoWorld() {
  if ((process.env.RECOURSE_MODE ?? "local") !== "local") throw new Error("the local demos run on anvil only (RECOURSE_MODE=local)");
  const log = createLogger("demo", (process.env.LOG_LEVEL as "warn" | undefined) ?? "warn");
  const world = await startLocalWorld({ feeBps: 100 });
  const stops: (() => Promise<void>)[] = [() => world.stop()];
  const stop = async () => {
    for (const s of stops) await s().catch(() => {});
  };
  try {
    const a = world.accounts;
    for (const [role, amount] of FUNDING) await world.fund(a[role].address, amount);

    // ERC-8004 identities for the sellers (mock registry, local only).
    const agentIds: Partial<Record<"diligence" | "prober" | "shady", bigint>> = {};
    for (const role of ["diligence", "prober", "shady"] as const) {
      const w = world.wallet(role);
      const hash = await w.writeContract({ address: world.identity, abi: mockIdentityRegistryAbi, functionName: "register", args: [`local://${role}`] });
      const [ev] = parseEventLogs({ abi: mockIdentityRegistryAbi, eventName: "Registered", logs: (await world.reader.waitForTransactionReceipt({ hash })).logs });
      agentIds[role] = ev!.args.agentId;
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
    return { world, base, directory, scorer, params, agentIds, buyer, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}

export type DemoWorld = Awaited<ReturnType<typeof startDemoWorld>>;

export function scoreTable(rows: { name: string; grounded: number; confidence: number; label: string; raw: number | null; groundedUsd: number | null; rawUsd: number | null }[]) {
  const money = (v: number | null) => (v === null ? "n/a" : `$${v.toFixed(2)}`);
  console.log("  agent      grounded  confidence  label                  raw    cost to fake (grounded / raw)");
  for (const r of rows) {
    console.log(
      `  ${r.name.padEnd(10)} ${r.grounded.toFixed(1).padStart(8)}  ${r.confidence.toFixed(2).padStart(10)}  ${r.label.padEnd(21)}  ${(r.raw?.toFixed(1) ?? "none").padStart(5)}  ${money(r.groundedUsd)} / ${money(r.rawUsd)}`,
    );
  }
}

export async function printScores(d: DemoWorld, roles: ("diligence" | "prober" | "shady")[] = ["diligence", "prober", "shady"]) {
  const rows = [];
  for (const role of roles) {
    const s = await d.scorer.score(d.world.accounts[role].address);
    rows.push({ name: role, grounded: s.grounded.score, confidence: s.grounded.confidence, label: s.grounded.label, raw: s.raw.score, groundedUsd: s.costToFake.groundedUsd, rawUsd: s.costToFake.rawUsd });
  }
  scoreTable(rows);
}
