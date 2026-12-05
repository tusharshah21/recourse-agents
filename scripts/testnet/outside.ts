// pnpm testnet:outside: read-only. Every escrow job whose buyer is not one of ours (the world's agents and the fee
// recipient), and every failed call to the escrow from an outside address (an outside buyer's broken attempt), with
// HashScan links, for the tracker's real revenue log. Never sends anything.
import { join } from "node:path";
import { worldScorer } from "@recourse/hedera";
import { readJobs } from "@recourse/scorer";
import { recourseEscrowAbi } from "@recourse/shared";
import { loadWorld } from "@recourse/shared/world";
import { formatUnits } from "viem";
import { assertHedera, link, ROOT, testnet } from "./common";

const OUTCOME = ["released", "refunded: nothing delivered", "refunded: rejected by the verifier"];

const t = testnet();
await assertHedera(t);
const world = loadWorld(join(ROOT, ".recourse", "world.testnet.json"));
if (!world) throw new Error("no world config");
const feeRecipient = await t.reader.readContract({ address: world.escrow, abi: recourseEscrowAbi, functionName: "feeRecipient" });
const ours = new Set([...world.agents.map((a) => a.address), feeRecipient].map((a) => a.toLowerCase()));
const name = (a: string) => world.agents.find((x) => x.address.toLowerCase() === a.toLowerCase())?.name ?? a;
const money = (v: bigint, token: string) => (token.toLowerCase() === world.token.toLowerCase() ? `${formatUnits(v, world.tokenDecimals)} ${world.tokenSymbol}` : `${v} units of ${token}`);

const jobs = (await readJobs(worldScorer(world, t.reader, t.mirror).src)).filter((j) => !ours.has(j.buyer.toLowerCase()));
console.log(`== Outside jobs (buyer not ours): ${jobs.length}`);
for (const j of jobs) {
  const state = j.settled ? OUTCOME[j.settled.outcome] : j.rejected ? "rejected, refund pending" : j.delivered ? "delivered, awaiting release" : "created, awaiting delivery";
  console.log(`${j.buyer} -> ${name(j.seller)} ${money(j.amount, j.token)}: ${state}`);
  console.log(`  job ${j.jobId}\n  createJob ${link.tx(j.created.tx)}${j.settled ? `\n  settle    ${link.tx(j.settled.tx)}` : ""}`);
}

// Reverted calls never emit events, so they come from the mirror node's contract results (newest 100), which name the
// caller by its long-zero address (0x000...<account number>), so ours are matched in that form too.
for (const a of [...ours]) {
  const id = (await t.mirror.account(a))?.account;
  if (id) ours.add(`0x${BigInt(id.split(".")[2]!).toString(16).padStart(40, "0")}`);
}
const res = await fetch(`${t.env.HEDERA_MIRROR_URL}/api/v1/contracts/${world.escrow}/results?limit=100&order=desc`);
if (!res.ok) throw new Error(`mirror ${res.status}`);
const { results } = (await res.json()) as { results: { from: string; error_message: string | null; hash: string; timestamp: string }[] };
const outside = results.filter((r) => !ours.has(r.from.toLowerCase()));
const failed = outside.filter((r) => r.error_message);
console.log(`\n== Escrow calls from outside addresses (newest 100 calls): ${outside.length}, failed: ${failed.length}`);
for (const r of failed) console.log(`${r.from} ${new Date(Number(r.timestamp.split(".")[0]) * 1000).toISOString()} ${r.error_message}\n  ${link.tx(r.hash)}`);
