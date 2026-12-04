// pnpm testnet:refund <jobId>... [--execute]: claim the refund of undelivered jobs past their deadline. Anyone may call
// claimRefund and the money can only go back to the job's buyer, so the deployer pays the gas.
import { need, recourseEscrowAbi } from "@recourse/shared";
import { parseEventLogs, type Hex } from "viem";
import { assertHedera, banner, EXECUTE, link, testnet } from "./common";

const STATUS = ["none", "funded", "delivered", "released", "refunded"];

async function main() {
  const t = testnet();
  banner("testnet:refund");
  await assertHedera(t);
  const escrow = need(t.env, "HEDERA_ESCROW_ADDRESS");
  const now = (await t.reader.getBlock()).timestamp;
  for (const jobId of process.argv.slice(2).filter((a) => a.startsWith("0x")) as Hex[]) {
    const job = await t.reader.readContract({ address: escrow, abi: recourseEscrowAbi, functionName: "getJob", args: [jobId] });
    const due = job.status === 1 && now > job.deadline;
    console.log(`${jobId}: ${STATUS[job.status]}, buyer ${job.buyer}, deadline ${now > job.deadline ? "passed" : "not yet"}${due ? "" : ": nothing to do"}`);
    if (!due || !EXECUTE) continue;
    const hash = await t.wallet("DEPLOYER").writeContract({ address: escrow, abi: recourseEscrowAbi, functionName: "claimRefund", args: [jobId] });
    const r = await t.reader.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`claimRefund reverted: ${link.tx(hash)}`);
    const [ev] = parseEventLogs({ abi: recourseEscrowAbi, eventName: "Receipt", logs: r.logs });
    console.log(`  refunded (outcome ${ev?.args.outcome}): ${link.tx(hash)}`);
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
