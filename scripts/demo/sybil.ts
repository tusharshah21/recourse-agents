// pnpm sybil:local: the Sybil attack on anvil, with assertions (PE-D-031: 20 reviewers).
// A. Shady scams a buyer; the buyer leaves grounded feedback 0 on that receipt.
// B. 20 fresh reviewers post 100/100 feedback for Shady: the raw score jumps, the grounded score does not move.
// C. A wash trade: a deployer-funded sock puppet buys from Shady and releases; it is funding-linked and not a
//    declared demo agent, so it is excluded and the grounded score still does not move.
// D. A wash trade paid in a token the wallet minted itself: receipts in any token but the scorer's are never read.
import { checkAgent } from "@recourse/agents";
import { GROUNDING_TAG } from "@recourse/scorer";
import { mockReputationRegistryAbi, recourseEscrowAbi, testUsdAbi } from "@recourse/shared";
import { loadArtifact } from "@recourse/shared/artifacts";
import { erc20Abi, keccak256, stringToBytes, type Hex } from "viem";
import { expect, printScores, startDemoWorld } from "./world";

const REVIEWERS = Number(process.env.SYBIL_REVIEWER_COUNT ?? 20);

async function main() {
  const d = await startDemoWorld();
  try {
    const { world, directory, scorer, agentIds } = d;
    const a = world.accounts;
    const shadyId = agentIds.shady!;
    const feedback = async (from: Parameters<typeof world.wallet>[0], value: number, jobId: Hex) => {
      const hash = await world.wallet(from).writeContract({
        address: world.reputation,
        abi: mockReputationRegistryAbi,
        functionName: "giveFeedback",
        args: [shadyId, BigInt(value), 0, GROUNDING_TAG, jobId, "", "", keccak256(stringToBytes(`${jobId}:${value}`))],
      });
      await world.reader.waitForTransactionReceipt({ hash });
    };

    console.log("\nA. Shady scams a buyer, who leaves grounded feedback 0 on the receipt");
    const scam = await checkAgent(d.buyer("buyer"), directory, "shady", "prober");
    expect(scam.status === "refunded", `the buyer was refunded (${scam.status})`);
    await feedback("buyer", 0, scam.intent!.jobId);
    const before = await scorer.score(a.shady.address);
    console.log(`  Shady: grounded ${before.grounded.score.toFixed(2)}, raw ${before.raw.score?.toFixed(1) ?? "none"} (${before.raw.feedbackCount} feedback)`);

    console.log(`\nB. ${REVIEWERS} fresh reviewers post 100/100 for Shady`);
    for (let i = 0; i < REVIEWERS; i++) await feedback(world.extraAccount(i), 100, keccak256(stringToBytes(`fake job ${i}`)));
    const afterB = await scorer.score(a.shady.address);
    console.log(`  Shady: grounded ${afterB.grounded.score.toFixed(2)}, raw ${afterB.raw.score?.toFixed(1)} (${afterB.raw.feedbackCount} feedback)`);
    expect(afterB.raw.score! - (before.raw.score ?? 0) > 80, "the raw score jumped");
    expect(afterB.grounded.score === before.grounded.score, "the grounded score did not move");

    console.log("\nC. Wash trade: a deployer-funded sock puppet buys from Shady and releases");
    const puppet = world.extraAccount(REVIEWERS);
    await world.fund(puppet.address, 1_000_000n);
    const pw = world.wallet(puppet);
    const send = async (hash: Hex) => world.reader.waitForTransactionReceipt({ hash });
    await send(await pw.writeContract({ address: world.token, abi: erc20Abi, functionName: "approve", args: [world.escrow, 1_000_000n] }));
    const nonce = keccak256(stringToBytes("wash trade"));
    const deadline = (await world.reader.getBlock()).timestamp + 600n;
    await send(
      await pw.writeContract({
        address: world.escrow,
        abi: recourseEscrowAbi,
        functionName: "createJob",
        args: [a.shady.address, world.token, 1_000_000n, keccak256(stringToBytes("wash spec")), deadline, 300, a.judge.address, nonce],
      }),
    );
    const jobId = await world.reader.readContract({ address: world.escrow, abi: recourseEscrowAbi, functionName: "jobIdFor", args: [puppet.address, nonce] });
    await send(await world.wallet("shady").writeContract({ address: world.escrow, abi: recourseEscrowAbi, functionName: "submitDelivery", args: [jobId, keccak256(stringToBytes("wash body"))] }));
    await send(await pw.writeContract({ address: world.escrow, abi: recourseEscrowAbi, functionName: "release", args: [jobId] }));
    await feedback(puppet, 100, jobId);
    const afterC = await scorer.score(a.shady.address);
    const row = (await scorer.snapshot()).book.rows.find((r) => r.jobId === jobId);
    expect(row?.excludedBy === "funding-linked", "the wash-trade receipt is excluded as funding-linked (one listed side is never enough)");
    expect(afterC.grounded.score === before.grounded.score, `the grounded score still did not move (${afterC.grounded.score.toFixed(2)})`);
    console.log(`  raw now ${afterC.raw.score?.toFixed(1)} from ${afterC.raw.feedbackCount} feedback`);

    console.log("\nD. Junk-token wash trade: an unlinked wallet mints its own worthless token and pays Shady with it");
    const minter = world.extraAccount(REVIEWERS + 1);
    const mw = world.wallet(minter);
    const junkArt = loadArtifact("TestUSD");
    const junkTx = await mw.deployContract({ abi: junkArt.abi, bytecode: junkArt.bytecode, args: [minter.address] });
    const junk = (await send(junkTx)).contractAddress!;
    await send(await mw.writeContract({ address: junk, abi: testUsdAbi, functionName: "mint", args: [minter.address, 1_000_000_000n] }));
    await send(await mw.writeContract({ address: junk, abi: erc20Abi, functionName: "approve", args: [world.escrow, 1_000_000_000n] }));
    const junkNonce = keccak256(stringToBytes("junk wash"));
    await send(
      await mw.writeContract({
        address: world.escrow,
        abi: recourseEscrowAbi,
        functionName: "createJob",
        args: [a.shady.address, junk, 1_000_000_000n, keccak256(stringToBytes("junk spec")), (await world.reader.getBlock()).timestamp + 600n, 300, a.judge.address, junkNonce],
      }),
    );
    const junkJob = await world.reader.readContract({ address: world.escrow, abi: recourseEscrowAbi, functionName: "jobIdFor", args: [minter.address, junkNonce] });
    await send(await world.wallet("shady").writeContract({ address: world.escrow, abi: recourseEscrowAbi, functionName: "submitDelivery", args: [junkJob, keccak256(stringToBytes("junk body"))] }));
    await send(await mw.writeContract({ address: world.escrow, abi: recourseEscrowAbi, functionName: "release", args: [junkJob] }));
    const afterD = await scorer.score(a.shady.address);
    expect(!(await scorer.snapshot()).book.rows.some((r) => r.jobId === junkJob), "a receipt paid in another token is not read at all (D-012)");
    expect(afterD.grounded.score === before.grounded.score, `the grounded score still did not move (${afterD.grounded.score.toFixed(2)})`);

    console.log("\nScores");
    await printScores(d, ["shady"]);
    console.log(`  ${afterC.costToFake.requirement}`);
    console.log("\nSYBIL OK");
  } finally {
    await d.stop();
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).stack ?? String(e)}`);
  process.exit(1);
});
