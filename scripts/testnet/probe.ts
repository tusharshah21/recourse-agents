// pnpm testnet:probe [--execute]: before the real deployment, record on a throwaway escrow whether a fresh contract
// can receive USDC, and prove owner-only association creates a USDC token relationship (PE-D-032, D-007).
import { entityIdOf } from "@recourse/hedera";
import { DEMO_TOKEN, assertHedera, banner, EXECUTE, testnet } from "./common";
import { associateEscrow, deploy, waitReceivable } from "./hts";

async function main() {
  if (DEMO_TOKEN) throw new Error("--demo-token is only for first-proof and testnet:demo (D-012)");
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
  const before = await waitReceivable(t, address, t.token, false, 20_000);
  // Hedera now creates EVM-deployed contracts with unlimited automatic associations (-1, seen 2026-12-04, D-007),
  // so a fresh contract may already read as receivable. Either way the explicit path must work: bootstrap uses it.
  console.log(`fresh contract can receive USDC: ${before.ok} (${before.reason})`);
  const path = await associateEscrow(t, address, t.token);
  const id = (await t.mirror.account(address))?.account;
  const tokenId = entityIdOf(t.token);
  let rel;
  for (let i = 0; i < 15 && !rel; i++) {
    rel = id ? (await t.mirror.tokenRelationships(id)).find((r) => r.token_id === tokenId) : undefined;
    if (!rel) await new Promise((res) => setTimeout(res, 3000));
  }
  console.log(`after association via ${path}: relationship ${rel ? `present (automatic: ${rel.automatic_association})` : "MISSING"}`);
  if (!rel) throw new Error("PROBE FAILED: association left no USDC token relationship on the mirror node");
  console.log(`\nPROBE OK (fresh contracts ${before.ok ? "auto-associate" : "need association"})`);
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
