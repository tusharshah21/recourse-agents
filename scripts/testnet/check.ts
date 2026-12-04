// pnpm testnet:check: read-only readiness report for Hedera testnet. Never sends anything.
import { recourseEscrowAbi } from "@recourse/shared";
import { AGENT_ROLES, assertHedera, hbar, link, testnet, usd, usdcBalance, type RoleKey } from "./common";
import { associationOf } from "./hts";

const MIN_DEPLOYER_HBAR = 60n * 10n ** 8n; // tinybars
const MIN_DEPLOYER_USDC = 3_000_000n; // 3 USDC (buyer 2 + diligence 0.5 + proof jobs)

async function main() {
  const t = testnet();
  await assertHedera(t);
  console.log(`Hedera testnet via ${t.env.HEDERA_RPC_URL}; mirror ${t.env.HEDERA_MIRROR_URL}; USDC ${t.token}`);

  let ready = true;
  for (const role of ["DEPLOYER", ...AGENT_ROLES] as RoleKey[]) {
    const a = t.account(role).address;
    const acc = await t.mirror.account(a);
    const tinybars = acc ? await t.mirror.hbarBalance(acc.account) : null;
    const bal = acc ? await usdcBalance(t, a) : 0n;
    const recv = acc ? await t.canReceive(a, t.token) : { ok: false, reason: "no account yet" };
    const funder = acc ? await t.mirror.firstTokenSender(acc.account, "0.0.429274") : null;
    // Circle's faucet delivers only to explicitly associated accounts; "automatic" or "none" means it will not arrive.
    const assoc = await associationOf(t, a, t.token);
    console.log(
      `${role.padEnd(9)} ${a} ${acc?.account ?? "NOT FOUND"} | ${hbar(tinybars)} | ${usd(bal)} | USDC association: ${assoc}${assoc === "explicit" ? "" : " (faucet will not deliver)"} | can receive USDC: ${recv.ok ? "yes" : "no"} (${recv.reason})${funder ? ` | first USDC from ${funder}` : ""}`,
    );
    if (role === "DEPLOYER") {
      const enough = tinybars !== null && tinybars >= MIN_DEPLOYER_HBAR && bal >= MIN_DEPLOYER_USDC;
      if (!enough) ready = false;
      console.log(`          needs >= ${hbar(MIN_DEPLOYER_HBAR)} and >= ${usd(MIN_DEPLOYER_USDC)}: ${enough ? "OK" : "NOT YET"}`);
      if (acc) console.log(`          ${link.account(acc.account)}`);
    }
  }

  const escrow = t.env.HEDERA_ESCROW_ADDRESS;
  if (escrow) {
    const [feeBps, feeRecipient] = await Promise.all([
      t.reader.readContract({ address: escrow, abi: recourseEscrowAbi, functionName: "feeBps" }),
      t.reader.readContract({ address: escrow, abi: recourseEscrowAbi, functionName: "feeRecipient" }),
    ]);
    const [e, f] = await Promise.all([t.canReceive(escrow, t.token), t.canReceive(feeRecipient, t.token)]);
    console.log(`\nEscrow ${escrow}: fee ${feeBps} bps to ${feeRecipient}`);
    console.log(`  escrow can receive USDC: ${e.ok} (${e.reason}); fee recipient: ${f.ok} (${f.reason})`);
    console.log(`  ${link.contract(escrow)}`);
  } else {
    console.log("\nEscrow: not deployed yet (HEDERA_ESCROW_ADDRESS is empty)");
  }
  console.log(`\nDeployer ${ready ? "READY" : "NOT READY"} for testnet:bootstrap`);
}

main().catch((e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
});
