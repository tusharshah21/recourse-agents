// pnpm demo:local: the demo story on anvil, end to end, with assertions (it doubles as an integration test in CI).
// 1. A buyer hires Diligence for a report on the Prober; Diligence buys a probe from the Prober; both release.
//    Then an outside buyer does the same with the published viem example client (PE-D-029).
// 2. Two buyers hire Shady at the same time (Q17); the verifier rejects both junk deliveries; both are refunded.
// 3. A third buyer asks for Shady: its firewall refuses on the grounded score, before any money moves.
import { checkAgent } from "@recourse/agents";
import { erc20Abi, formatUnits } from "viem";
import { buyReport } from "../examples/buy-report";
import { expect, printScores, startDemoWorld } from "./world";

async function main() {
  const d = await startDemoWorld();
  try {
    const { world, directory, scorer, buyer } = d;
    const a = world.accounts;
    const startBalance = await world.reader.readContract({ address: world.token, abi: erc20Abi, functionName: "balanceOf", args: [a.diligence.address] });
    console.log(`\nLocal world: escrow ${world.escrow} (100 bps), agents at ${d.base}\n`);
    const ucp = (await (await fetch(`${d.base}/.well-known/ucp`)).json()) as { services: unknown[]; payment_handlers: { escrow: string }[] };
    expect(ucp.services.length === 4 && ucp.payment_handlers[0]?.escrow === world.escrow, "/.well-known/ucp lists the 4 agents and this escrow");

    console.log("1. Happy path: the buyer asks Diligence whether the Prober is safe to hire");
    const happy = await checkAgent(buyer("buyer"), directory, "diligence", "prober");
    expect(happy.status === "released", `buyer released payment to Diligence (${happy.status})`);
    const report = JSON.parse(new TextDecoder().decode(happy.body)) as { grounded: { score: number; label: string }; liveness: { live: boolean } | null; risk: string };
    expect(report.liveness?.live === true, "the report includes a live probe Diligence bought from the Prober");
    console.log(`  report: Prober grounded ${report.grounded.score.toFixed(1)} (${report.grounded.label}), risk ${report.risk}`);

    console.log("\n1b. An outside buyer uses the published viem example (scripts/examples/buy-report.ts)");
    const outsider = world.extraAccount(40);
    await world.fund(outsider.address, 1_000_000n);
    const diligenceUrl = (await directory.resolve("diligence"))!.endpoint!;
    const bought = await buyReport(`${diligenceUrl}/report/prober`, world.wallet(outsider), world.reader, { maxAmount: 100_000n, escrow: world.escrow, evaluator: a.judge.address });
    expect(bought.hashMatches && bought.releaseTx !== null, "the example client paid, got a body matching the onchain commitment, and released");

    console.log("\n2. Scam path: two buyers hire Shady at the same time");
    const scams = await Promise.all([checkAgent(buyer("buyer"), directory, "shady", "prober"), checkAgent(buyer("otherBuyer"), directory, "shady", "prober")]);
    for (const [i, s] of scams.entries()) expect(s.status === "refunded", `buyer ${i + 1} was refunded after the verifier rejected Shady's junk (${s.status})`);
    const shady = await scorer.score(a.shady.address);
    expect(shady.grounded.score < 35, `Shady's grounded score fell below 35 (${shady.grounded.score.toFixed(1)}, ${shady.grounded.label})`);

    console.log("\n3. A third buyer asks for Shady");
    const third = await checkAgent(buyer("thirdBuyer"), directory, "shady", "prober");
    expect(third.status === "refused" && (third.decision?.refusedBy ?? []).includes("min-grounded-score"), `the firewall refused before paying (${third.reason})`);

    const diligence = await scorer.score(a.diligence.address);
    expect(diligence.grounded.sameOperatorReceipts === diligence.grounded.countedReceipts && diligence.grounded.countedReceipts > 0, "every Diligence receipt is counted and labelled demo agents (same operator)");

    console.log("\nScores");
    await printScores(d);
    const endBalance = await world.reader.readContract({ address: world.token, abi: erc20Abi, functionName: "balanceOf", args: [a.diligence.address] });
    console.log(`\nDiligence P&L ${formatUnits(endBalance - startBalance, 6)} tUSD (revenue from demo agents (same operator), not external revenue; costs: one probe and escrow fees)`);
    console.log("\nDEMO OK");
  } finally {
    await d.stop();
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).stack ?? String(e)}`);
  process.exit(1);
});
