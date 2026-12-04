// pnpm testnet:hcs [--execute]: the HCS ledger (brief 4.2). Creates the topic once (Diligence pays and holds the
// submit key; no admin key, so it is immutable), records HCS_TOPIC_ID in .env, then mirrors every escrow Receipt in
// the scored token and every Diligence P&L line that the topic does not hold yet. Safe to rerun. Without --execute it
// only counts what it would submit.
import { join } from "node:path";
import { ledgerEntries, ledgerKey, worldScorer } from "@recourse/hedera";
import { createTopic, hcsClient, ledgerKeysOn, syncLedger } from "@recourse/hedera/hcs";
import { readJobs } from "@recourse/scorer";
import { need } from "@recourse/shared";
import { readWorld } from "@recourse/shared/world";
import { assertHedera, banner, EXECUTE, hbar, ROOT, setEnvLines, testnet, type Testnet } from "./common";

async function main() {
  const t = testnet();
  banner("testnet:hcs");
  await assertHedera(t);
  const world = readWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!world) throw new Error(".recourse/world.testnet.json is missing");
  if (process.argv.includes("--decisions")) return decisionsTopic(t);
  const diligence = world.agents.find((a) => a.role === "diligence");
  if (!diligence) throw new Error("no Diligence in the world");
  const account = (await t.mirror.account(diligence.address))?.account;
  if (!account) throw new Error(`Diligence ${diligence.address} has no Hedera account`);
  console.log(`Diligence ${account}: ${hbar(await t.mirror.hbarBalance(account))}`);

  const entries = ledgerEntries(await readJobs(worldScorer(world, t.reader, t.mirror).src), { token: world.token, diligence: diligence.address, demoAgents: world.agents.filter((a) => a.demoAgent).map((a) => a.address) });
  console.log(`ledger: ${entries.filter((e) => e.kind === "receipt").length} receipts and ${entries.filter((e) => e.kind === "pnl").length} Diligence P&L lines in ${world.tokenSymbol}`);

  let topicId = t.env.HCS_TOPIC_ID;
  if (!EXECUTE) {
    const have = topicId ? await ledgerKeysOn(t.mirror, topicId) : new Set<string>();
    console.log(`dry run: topic ${topicId ?? "(none yet, would create)"} holds ${have.size}; would submit ${entries.length - entries.filter((e) => have.has(ledgerKey(e))).length}`);
    return;
  }
  const client = hcsClient(account, need(t.env, "DILIGENCE_PRIVATE_KEY"));
  try {
    if (!topicId) {
      const created = await createTopic(client, "Recourse ledger: escrow receipts and Diligence P&L (Hedera testnet)");
      topicId = created.topicId;
      setEnvLines({ HCS_TOPIC_ID: topicId });
      console.log(`created topic ${topicId} (tx ${created.tx}); HCS_TOPIC_ID written to .env`);
    }
    const r = await syncLedger(client, t.mirror, topicId, entries);
    for (const s of r.submitted) console.log(`  #${s.seq} ${s.key} (tx ${s.tx})`);
    console.log(`topic ${topicId}: ${r.already} already there, ${r.submitted.length} submitted`);
    console.log(`https://hashscan.io/testnet/topic/${topicId}`);
    console.log(`Diligence ${account}: ${hbar(await t.mirror.hbarBalance(account))}`);
  } finally {
    client.close();
  }
}

/**
 * --decisions: the topic for buyer decisions that leave no escrow event (a firewall refusing before it pays, D-024).
 * The deployer, who runs the demo buyers, pays and holds the submit key. testnet:demo writes to it.
 */
async function decisionsTopic(t: Testnet) {
  if (t.env.HCS_DECISIONS_TOPIC_ID) return console.log(`decisions topic ${t.env.HCS_DECISIONS_TOPIC_ID} (https://hashscan.io/testnet/topic/${t.env.HCS_DECISIONS_TOPIC_ID})`);
  if (!EXECUTE) return console.log("dry run: would create the decisions topic (deployer pays, deployer's submit key)");
  const account = (await t.mirror.account(t.account("DEPLOYER").address))?.account;
  if (!account) throw new Error("the deployer has no Hedera account");
  const client = hcsClient(account, need(t.env, "DEPLOYER_PRIVATE_KEY"));
  try {
    const created = await createTopic(client, "Recourse buyer decisions: firewall refusals by the demo buyers (Hedera testnet)");
    setEnvLines({ HCS_DECISIONS_TOPIC_ID: created.topicId });
    console.log(`created decisions topic ${created.topicId} (tx ${created.tx}); HCS_DECISIONS_TOPIC_ID written to .env`);
  } finally {
    client.close();
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
