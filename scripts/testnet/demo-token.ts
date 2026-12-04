// pnpm testnet:demo-token [--execute]: the D-012 fallback while Circle USDC is missing. Deploys TestUSD on Hedera
// testnet (a plain ERC-20, so no association), records it as HEDERA_TESTUSD_ADDRESS, and funds the buyer and
// Diligence by transfer from the deployer, the way the faucet would. DEMO TOKEN: never outside revenue.
import { erc20Abi, parseAbi } from "viem";
import { assertHedera, banner, EXECUTE, link, setEnvLines, testnet, type RoleKey } from "./common";
import { deploy } from "./hts";

const GRANTS: [RoleKey, bigint][] = [
  ["BUYER", 2_000_000n],
  ["DILIGENCE", 500_000n],
];
const MINT = 10_000_000n; // 10 tUSD to the deployer, then transfers

async function main() {
  const t = testnet();
  banner("testnet:demo-token (TestUSD, demo token)");
  await assertHedera(t);
  const deployer = t.account("DEPLOYER").address;
  let token = t.env.HEDERA_TESTUSD_ADDRESS;
  if (token) console.log(`TestUSD already recorded: ${token}`);
  else if (!EXECUTE) console.log(`would deploy TestUSD (owner ${deployer}) and mint ${MINT} base units to the deployer`);
  else {
    token = (await deploy(t, "TestUSD", [deployer])).address;
    setEnvLines({ HEDERA_TESTUSD_ADDRESS: token });
    const hash = await t.wallet("DEPLOYER").writeContract({ address: token, abi: parseAbi(["function mint(address to, uint256 amount)"]), functionName: "mint", args: [deployer, MINT] });
    const r = await t.reader.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`mint reverted: ${link.tx(hash)}`);
    console.log(`  minted to the deployer: ${link.tx(hash)}`);
  }
  if (!token) return;
  for (const [role, want] of GRANTS) {
    const who = t.account(role).address;
    const have = await t.reader.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [who] });
    if (have >= want) {
      console.log(`${role}: ${have} base units, ok`);
      continue;
    }
    console.log(`${role}: ${have}; ${EXECUTE ? "sending" : "would send"} ${want - have} base units of TestUSD (demo token)`);
    if (!EXECUTE) continue;
    const hash = await t.wallet("DEPLOYER").writeContract({ address: token, abi: erc20Abi, functionName: "transfer", args: [who, want - have] });
    const r = await t.reader.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`transfer to ${role} reverted: ${link.tx(hash)}`);
    console.log(`  ${link.tx(hash)}`);
  }
  if (token) console.log(`\nTestUSD (demo token) ${link.contract(token)}`);
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
