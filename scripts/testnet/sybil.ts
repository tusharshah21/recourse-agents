// pnpm testnet:sybil [--execute] [--demo-token] [--count N]: the Sybil attack on Hedera testnet, on the live ERC-8004 v2.0.0
// Reputation registry (PE-D-031, architect 2026-12-04). N fresh reviewer wallets (default 10), funded with a little HBAR by the
// deployer, each post 100/100 for Shady (demo adversary), with the Recourse tag and a made-up job id. The raw score
// jumps; the grounded score must not move, because no review names a real receipt. Reviewer keys are derived from the
// deployer key (keccak256(deployerKey, "recourse:sybil:<i>")): nothing to store, and a rerun skips reviewers that
// already posted. Refuses to start if the deployer would end below 10 HBAR (architect's floor).
import { join } from "node:path";
import { GROUNDING_TAG } from "@recourse/scorer";
import { mockReputationRegistryAbi, need } from "@recourse/shared";
import { readWorld } from "@recourse/shared/world";
import { concat, createWalletClient, formatEther, http, keccak256, stringToBytes, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { testnetBuyerSide } from "./agents";
import { assertHedera, banner, DEMO_TOKEN, EXECUTE, link, ROOT, testnet, TOKEN_LABEL } from "./common";

// Architect (2026-12-04): 10 reviewers; `--count 20` only if HBAR is plentiful afterwards. Reviewer i is the same wallet
// on every run, so a larger count adds reviewers 10 to 19 and skips the ones that already posted.
const countArg = process.argv.indexOf("--count");
const REVIEWERS = countArg > 0 ? Number(process.argv[countArg + 1]) : 10;
const DEPLOYER_FLOOR = 10n * 10n ** 18n; // weibar: 10 HBAR
const STEP = 10n ** 16n; // round HBAR amounts up to 0.01 HBAR (the relay needs whole tinybars)
const roundUp = (wei: bigint) => ((wei + STEP - 1n) / STEP) * STEP;

async function main() {
  const t = testnet();
  banner("testnet:sybil");
  await assertHedera(t);
  const recorded = readWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!recorded) throw new Error(".recourse/world.testnet.json is missing");
  const world = DEMO_TOKEN ? { ...recorded, token: t.token, tokenSymbol: TOKEN_LABEL } : recorded;
  const shady = world.agents.find((a) => a.role === "shady")!;
  if (shady.erc8004Id === null) throw new Error("Shady has no ERC-8004 id: run pnpm testnet:register --execute");
  const { scorer } = testnetBuyerSide(t, world, { publicUrl: "http://unused", local: false, logLevel: "warn" });
  const deployer = t.wallet("DEPLOYER");
  const transport = http(t.env.HEDERA_RPC_URL, { timeout: 60_000 });
  const reviewers = Array.from({ length: REVIEWERS }, (_, i) =>
    privateKeyToAccount(keccak256(concat([need(t.env, "DEPLOYER_PRIVATE_KEY"), toHex(`recourse:sybil:${i}`)]))),
  );
  const review = (i: number) => {
    const fakeJob = keccak256(stringToBytes(`recourse:sybil fake job ${i}`)); // names no receipt
    return {
      address: world.reputationRegistry,
      abi: mockReputationRegistryAbi,
      functionName: "giveFeedback",
      args: [BigInt(shady.erc8004Id!), 100n, 0, GROUNDING_TAG, fakeJob, "", "", keccak256(stringToBytes(`${fakeJob}:100`))],
    } as const;
  };

  // Cost: a review's gas (estimated from the deployer, which may review Shady too) and a transfer that creates an account.
  const price = await t.reader.getGasPrice();
  const reviewGas = await t.reader.estimateContractGas({ ...review(0), account: deployer.account });
  const fund = roundUp((reviewGas * price * 15n) / 10n); // 1.5x the estimate: Hedera bills at least 80% of the gas limit
  const createGas = await t.reader.estimateGas({ account: deployer.account, to: reviewers[0]!.address, value: fund });
  const todo: number[] = [];
  for (let i = 0; i < REVIEWERS; i++) if ((await t.reader.getTransactionCount({ address: reviewers[i]!.address })) === 0) todo.push(i);
  const spend = BigInt(todo.length) * (fund + createGas * price);
  const balance = await t.reader.getBalance({ address: deployer.account.address });
  console.log(`review gas ${reviewGas}, gas price ${price} weibar: ${formatEther(fund)} HBAR per reviewer, ${todo.length} of ${REVIEWERS} still to post`);
  console.log(`deployer ${formatEther(balance)} HBAR; this run spends about ${formatEther(spend)} HBAR, leaving ${formatEther(balance - spend)}`);
  if (balance - spend < DEPLOYER_FLOOR) throw new Error("the deployer would end below 10 HBAR: ask the architect before spending more");

  const before = await scorer.score(shady.address);
  console.log(`Shady before: grounded ${before.grounded.score.toFixed(4)} (${before.grounded.label}), raw ${before.raw.score?.toFixed(1) ?? "none"} (${before.raw.feedbackCount} feedback)`);
  if (!EXECUTE) return console.log(`would fund ${todo.length} reviewers and post ${todo.length} reviews of agentId ${shady.erc8004Id} (100/100, tag ${GROUNDING_TAG}, made-up job ids)`);

  for (const i of todo) {
    const r = reviewers[i]!;
    if ((await t.reader.getBalance({ address: r.address })) < fund) {
      const h = await deployer.sendTransaction({ to: r.address, value: fund });
      if ((await t.reader.waitForTransactionReceipt({ hash: h })).status !== "success") throw new Error(`funding reviewer ${i} failed: ${link.tx(h)}`);
    }
    // One transaction per reviewer, so no send lane is needed (D-013).
    const hash = await createWalletClient({ chain: t.chain, transport, account: r }).writeContract({ ...review(i), gas: (reviewGas * 12n) / 10n });
    const rc = await t.reader.waitForTransactionReceipt({ hash });
    if (rc.status !== "success") throw new Error(`reviewer ${i} feedback reverted: ${link.tx(hash)}`);
    console.log(`  reviewer ${String(i).padStart(2)} ${r.address}: 100/100 for Shady ${link.tx(hash)}`);
  }

  await new Promise((res) => setTimeout(res, 6000)); // let the relay's log index catch up
  const after = await scorer.score(shady.address);
  console.log(`Shady after:  grounded ${after.grounded.score.toFixed(4)} (${after.grounded.label}), raw ${after.raw.score?.toFixed(1) ?? "none"} (${after.raw.feedbackCount} feedback)`);
  // Every new review reached the raw score (it can already sit at 100 from an earlier run).
  const jumped = after.raw.feedbackCount >= before.raw.feedbackCount + todo.length && (after.raw.score ?? 0) >= (before.raw.score ?? 0);
  // Same evidence, and a score that moved only by age decay between the two reads (weights halve every 14 days).
  const flat = after.grounded.countedReceipts === before.grounded.countedReceipts && Math.abs(after.grounded.score - before.grounded.score) < 0.01;
  console.log(`raw score jumped: ${!todo.length ? "n/a (no new reviews this run)" : jumped ? "yes" : "NO"}; grounded score unchanged: ${flat ? "yes" : "NO"}`);
  if ((todo.length && !jumped) || !flat) process.exitCode = 1;
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
