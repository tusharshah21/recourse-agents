// pnpm testnet:publish [--execute]: one publishing pass, the same one agents:serve runs every PUBLISH_MINUTES.
//  1. HCS ledger (D-023): submit the receipts and Diligence P&L lines the topic lacks (Diligence's key).
//  2. ENS (brief 3.5): write `recourse.score` and `recourse.updated` on each agent's name with the scorer's own key,
//     which ENSv2 Enhanced Access Control limits to exactly those two text records (D-020). Only changed scores.
// Each part runs only when its keys and addresses are configured, and logs why it was skipped otherwise.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { scoreText, scoreUpdates } from "@recourse/agents";
import { ledgerEntries, worldScorer } from "@recourse/hedera";
import { hcsClient, syncLedger } from "@recourse/hedera/hcs";
import { readJobs } from "@recourse/scorer";
import { sepoliaChain, type Logger } from "@recourse/shared";
import { loadWorld, type WorldConfig } from "@recourse/shared/world";
import { concat, createPublicClient, createWalletClient, encodeFunctionData, http, numberToHex, parseAbi, stringToBytes, toHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { assertHedera, EXECUTE, ROOT, testnet, type Testnet } from "./common";

const resolverAbi = parseAbi(["function setText(bytes name, string key, string value)", "function multicall(bytes[] calls) returns (bytes[])"]);
/** DNS wire format, as ENSv2 setters take names (same as scripts/ens/app.ts). */
export const dns = (name: string): Hex => concat([...name.split(".").map((l) => concat([numberToHex(stringToBytes(l).length, { size: 1 }), toHex(l)])), "0x00"]);

export function publisher(t: Testnet, world: WorldConfig, log: Pick<Logger, "info" | "warn">) {
  const { scorer, src } = worldScorer(world, t.reader, t.mirror, 0);
  const diligence = world.agents.find((a) => a.role === "diligence");
  const named = world.agents.filter((a) => a.role !== "buyer");
  const sent = new Set<string>(); // HCS keys this process already submitted (the mirror node lags a few seconds)
  const sepoliaRpc = t.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
  const sepolia = createPublicClient({ chain: sepoliaChain(sepoliaRpc), transport: http(sepoliaRpc, { timeout: 30_000 }) });

  async function hcs(execute: boolean) {
    const key = t.env.DILIGENCE_PRIVATE_KEY;
    if (!world.hcsTopic || !key || !diligence) return log.info("hcs: skipped (no hcsTopic in the world config, or no Diligence key)");
    const entries = ledgerEntries(await readJobs(src), { token: world.token, diligence: diligence.address, demoAgents: world.agents.filter((a) => a.demoAgent).map((a) => a.address) });
    if (!execute) return log.info("hcs: dry run", { topic: world.hcsTopic, entries: entries.length });
    const account = (await t.mirror.account(diligence.address))?.account;
    if (!account) throw new Error("Diligence has no Hedera account");
    const client = hcsClient(account, key);
    try {
      const r = await syncLedger(client, t.mirror, world.hcsTopic, entries, sent);
      log.info("hcs: synced", { topic: world.hcsTopic, already: r.already, submitted: r.submitted.map((s) => `#${s.seq} ${s.key}`) });
    } finally {
      client.close();
    }
  }

  async function ens(execute: boolean) {
    const key = t.env.SCORER_PRIVATE_KEY;
    const resolver = t.env.ENS_APP_RESOLVER_ADDRESS;
    if (!key || !resolver) return log.info("ens: skipped (no SCORER_PRIVATE_KEY or ENS_APP_RESOLVER_ADDRESS)");
    const snap = await scorer.snapshot();
    const rows = await Promise.all(
      named.map(async (a) => {
        const name = `${a.name}.${t.env.ENS_PARENT_NAME}`;
        const current = await sepolia.getEnsText({ name, key: "recourse.score" });
        return { name, current, next: scoreText(snap.book.scoreOf(a.address)) };
      }),
    );
    const updates = scoreUpdates(rows, new Date().toISOString());
    if (!updates.length) return log.info("ens: unchanged, nothing written");
    const scorerAccount = privateKeyToAccount(key);
    const calls = updates.map((u) => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dns(u.name), u.key, u.value] }));
    const { request } = await sepolia.simulateContract({ account: scorerAccount, address: resolver, abi: resolverAbi, functionName: "multicall", args: [calls] });
    const changes = updates.filter((u) => u.key === "recourse.score").map((u) => `${u.name}: ${u.value}`);
    if (!execute) return log.info("ens: dry run (simulation ok)", { changes });
    const wallet = createWalletClient({ chain: sepolia.chain, transport: http(sepoliaRpc), account: scorerAccount });
    const hash = await wallet.writeContract(request);
    const receipt = await sepolia.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`ens: publish reverted: https://sepolia.etherscan.io/tx/${hash}`);
    log.info("ens: published", { tx: `https://sepolia.etherscan.io/tx/${hash}`, changes });
  }

  /** One pass; a failure in one part is logged and does not stop the other. */
  return async (execute: boolean) => {
    for (const [what, part] of [["hcs", hcs], ["ens", ens]] as const) {
      await part(execute).catch((e: unknown) => log.warn(`${what}: failed`, { error: (e as Error).message.split("\n")[0] }));
    }
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const t = testnet();
  await assertHedera(t);
  const world = loadWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!world) throw new Error("no world config");
  const log = { info: (m: string, d?: object) => console.log(m, d ? JSON.stringify(d, null, 1) : ""), warn: (m: string, d?: object) => console.warn(m, d ? JSON.stringify(d) : "") };
  console.log(`== testnet:publish ${EXECUTE ? "(EXECUTE: sends transactions)" : "(dry run)"}`);
  await publisher(t, world, log)(EXECUTE);
}
