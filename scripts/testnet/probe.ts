// pnpm testnet:probe [--execute]: before the real deployment, prove on a throwaway escrow that (a) a fresh contract
// cannot receive USDC and the mirror check says so, and (b) owner-only association makes it receivable (PE-D-032).
import { assertHedera, banner, EXECUTE, testnet } from "./common";
import { associateEscrow, deploy, waitReceivable } from "./hts";

async function main() {
  const t = testnet();
  banner("testnet:probe");
  await assertHedera(t);
  const deployer = t.account("DEPLOYER").address;
  if (!(await t.mirror.account(deployer))) throw new Error(`deployer ${deployer} has no Hedera account yet: fund it first`);
  if (!EXECUTE) {
    console.log("would deploy a throwaway RecourseEscrowHedera, assert it cannot receive USDC, associate it, assert it can");
    return;
  }
  const { address } = await deploy(t, "RecourseEscrowHedera", [deployer, 100, deployer]);
  const before = await waitReceivable(t, address, t.usdc, false, 20_000);
  console.log(`fresh contract can receive USDC: ${before.ok} (${before.reason})`);
  if (before.ok) throw new Error("PROBE FAILED: a fresh contract reads as receivable; the mirror check is wrong");
  const path = await associateEscrow(t, address, t.usdc);
  const after = await waitReceivable(t, address, t.usdc);
  console.log(`after association via ${path}: ${after.ok} (${after.reason})`);
  if (!after.ok) throw new Error("PROBE FAILED: association did not make the escrow receivable");
  console.log("\nPROBE OK");
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
