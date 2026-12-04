// pnpm testnet:first-proof [--execute]: one real happy path and one real refund on Hedera testnet, straight from a
// script (no agents yet), with HashScan links. The earliest public proof that the escrow works with real USDC.
import { randomBytes } from "node:crypto";
import { recourseEscrowAbi } from "@recourse/shared";
import { erc20Abi, keccak256, parseEventLogs, stringToBytes, type Hex } from "viem";
import { assertHedera, banner, EXECUTE, link, testnet, usd, usdcBalance, type RoleKey } from "./common";

const AMOUNT = 10_000n; // 0.01 USDC per job
const OUTCOME = ["Released", "RefundedNoDelivery", "RefundedRejected"] as const;

async function main() {
  const t = testnet();
  banner("testnet:first-proof");
  await assertHedera(t);
  const escrow = t.env.HEDERA_ESCROW_ADDRESS;
  if (!escrow) throw new Error("HEDERA_ESCROW_ADDRESS is empty: run pnpm testnet:bootstrap --execute first");
  const [buyer, seller, judge] = (["BUYER", "DILIGENCE", "JUDGE"] as RoleKey[]).map((r) => t.account(r).address) as [Hex, Hex, Hex];

  // Preflight: everyone exists, the buyer has the money, every payout can land.
  for (const [name, a] of [["buyer", buyer], ["seller", seller], ["verifier", judge]] as const) {
    if (!(await t.mirror.account(a))) throw new Error(`${name} ${a} has no Hedera account: run the bootstrap`);
  }
  const have = await usdcBalance(t, buyer);
  if (have < 2n * AMOUNT) throw new Error(`buyer has ${usd(have)}, needs ${usd(2n * AMOUNT)}`);
  const feeRecipient = await t.reader.readContract({ address: escrow, abi: recourseEscrowAbi, functionName: "feeRecipient" });
  for (const a of [escrow, seller, feeRecipient]) {
    const r = await t.canReceive(a, t.usdc);
    if (!r.ok) throw new Error(`${a} cannot receive USDC (${r.reason}); refusing to fund a job that could get stuck`);
  }
  console.log(`buyer ${buyer} (${usd(have)}), seller ${seller}, verifier ${judge}, escrow ${escrow}`);
  if (!EXECUTE) {
    console.log("would run: approve, createJob, submitDelivery, release (happy path); createJob with a 45 s deadline, wait, claimRefund");
    return;
  }

  const b = t.wallet("BUYER");
  const s = t.wallet("DILIGENCE");
  const send = async (what: string, hash: Hex) => {
    const r = await t.reader.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`${what} reverted: ${link.tx(hash)}`);
    console.log(`  ${what.padEnd(16)} ${link.tx(hash)}`);
    return r;
  };
  const receiptOf = (r: Awaited<ReturnType<typeof send>>) => {
    const [ev] = parseEventLogs({ abi: recourseEscrowAbi, eventName: "Receipt", logs: r.logs });
    if (!ev) throw new Error("no Receipt event");
    return `Receipt: ${OUTCOME[ev.args.outcome]}, amount ${usd(ev.args.amount)}, fee ${usd(ev.args.fee)}`;
  };
  const now = async () => (await t.reader.getBlock()).timestamp;

  await send("approve", await b.writeContract({ address: t.usdc, abi: erc20Abi, functionName: "approve", args: [escrow, 2n * AMOUNT] }));

  console.log("\nHappy path");
  const n1 = `0x${randomBytes(32).toString("hex")}`;
  const spec1 = keccak256(stringToBytes(`recourse first proof: happy path ${new Date().toISOString()}`));
  await send("createJob", await b.writeContract({ address: escrow, abi: recourseEscrowAbi, functionName: "createJob", args: [seller, t.usdc, AMOUNT, spec1, (await now()) + 600n, 120, judge, n1] }));
  const job1 = await t.reader.readContract({ address: escrow, abi: recourseEscrowAbi, functionName: "jobIdFor", args: [buyer, n1] });
  await send("submitDelivery", await s.writeContract({ address: escrow, abi: recourseEscrowAbi, functionName: "submitDelivery", args: [job1, keccak256(stringToBytes("first proof delivery"))] }));
  console.log(`  ${receiptOf(await send("release", await b.writeContract({ address: escrow, abi: recourseEscrowAbi, functionName: "release", args: [job1] })))}`);

  console.log("\nRefund path (seller never delivers)");
  const n2 = `0x${randomBytes(32).toString("hex")}`;
  const spec2 = keccak256(stringToBytes(`recourse first proof: refund ${new Date().toISOString()}`));
  const deadline = (await now()) + 45n;
  await send("createJob", await b.writeContract({ address: escrow, abi: recourseEscrowAbi, functionName: "createJob", args: [seller, t.usdc, AMOUNT, spec2, deadline, 120, judge, n2] }));
  const job2 = await t.reader.readContract({ address: escrow, abi: recourseEscrowAbi, functionName: "jobIdFor", args: [buyer, n2] });
  process.stdout.write("  waiting for the deadline");
  while ((await now()) <= deadline) {
    process.stdout.write(".");
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log("");
  console.log(`  ${receiptOf(await send("claimRefund", await b.writeContract({ address: escrow, abi: recourseEscrowAbi, functionName: "claimRefund", args: [job2] })))}`);

  console.log(`\njob ids: happy ${job1}, refund ${job2}`);
  console.log(`buyer now ${usd(await usdcBalance(t, buyer))}, seller ${usd(await usdcBalance(t, seller))}; escrow ${link.contract(escrow)}`);
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
