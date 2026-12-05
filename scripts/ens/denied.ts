// pnpm ens:denied [--execute]: proof of the scorer key's limit (D-020). The scorer tries to set a text record it holds no
// grant for (`url` on shady's name); ENSv2 Enhanced Access Control must reject it. Dry run: the simulation must revert.
// --execute: send it anyway with a fixed gas limit and require a mined, reverted transaction, to link as on-chain proof.
// Never sends when the simulation succeeds (that would be a real write, and a broken access limit).
import { sepoliaChain } from "@recourse/shared";
import { BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { EXECUTE, testnet } from "../testnet/common";
import { dns } from "../testnet/publish";

const resolverAbi = parseAbi([
  "function setText(bytes name, string key, string value)",
  "error EACUnauthorizedAccountRoles(uint256 resource, uint256 roleBitmap, address account)",
]);

async function main() {
  const t = testnet();
  const key = t.env.SCORER_PRIVATE_KEY;
  const resolver = t.env.ENS_APP_RESOLVER_ADDRESS;
  if (!key || !resolver) throw new Error("needs SCORER_PRIVATE_KEY and ENS_APP_RESOLVER_ADDRESS");
  const rpc = t.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
  const sepolia = createPublicClient({ chain: sepoliaChain(rpc), transport: http(rpc, { timeout: 30_000 }) });
  const account = privateKeyToAccount(key as `0x${string}`);
  const name = `shady.${t.env.ENS_PARENT_NAME}`;
  const call = { address: resolver as `0x${string}`, abi: resolverAbi, functionName: "setText", args: [dns(name), "url", "scorer write outside its grant: must be rejected"] } as const;
  console.log(`scorer ${account.address} tries setText(${name}, "url") on resolver ${resolver}`);

  const reason = await sepolia.simulateContract({ account, ...call }).then(
    () => null,
    (e: unknown) => {
      const r = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
      return r instanceof ContractFunctionRevertedError && r.data ? `${r.data.errorName}(${(r.data.args ?? []).join(", ")})` : String(e);
    },
  );
  if (reason === null) throw new Error("simulation SUCCEEDED: the scorer can write outside its two records. Not sending; check the EAC grants.");
  console.log(`simulation reverted, as it must: ${reason}`);
  // Control: the same call on a key it holds (recourse.score, rewritten with its current value; simulated only) succeeds,
  // so the revert above is the access limit, not a bad name or resolver.
  const current = (await sepolia.getEnsText({ name, key: "recourse.score" })) ?? "";
  await sepolia.simulateContract({ account, ...call, args: [dns(name), "recourse.score", current] });
  console.log("control: the same call on recourse.score simulates fine");
  if (!EXECUTE) return console.log("dry run: add --execute to record the rejected write on Sepolia");

  const wallet = createWalletClient({ chain: sepolia.chain, transport: http(rpc), account });
  const hash = await wallet.writeContract({ ...call, gas: 150_000n }); // fixed gas: skip the estimate, which would refuse to send
  const r = await sepolia.waitForTransactionReceipt({ hash });
  console.log(`https://sepolia.etherscan.io/tx/${hash} status ${r.status}, gas used ${r.gasUsed}`);
  if (r.status !== "reverted") throw new Error("the write was NOT rejected: the access limit is broken");
}

main().catch((e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
});
