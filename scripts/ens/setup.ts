// pnpm ens:setup [--execute]: ENS phase 1 on Sepolia (ENSv2, D-010): our own PermissionedResolver, the parent name
// registered with it, and records-only subnames (one per agent) on that resolver. Dry run unless --execute: it reads
// everything, simulates what can be simulated without USDC (resolver deploy, commit) and prints the records.
import { join } from "node:path";
import { loadEnv, need, sepoliaChain } from "@recourse/shared";
import { loadWorld } from "@recourse/shared/world";
import {
  concat,
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  formatEther,
  formatUnits,
  http,
  namehash,
  numberToHex,
  parseAbi,
  toHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { EXECUTE, ROOT, setEnvLines } from "../testnet/common";

const registrarAbi = parseAbi([
  "function isAvailable(string label) view returns (bool)",
  "function MIN_COMMITMENT_AGE() view returns (uint64)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)",
]);
const factoryAbi = parseAbi(["function deployProxy(address implementation, uint256 salt, bytes data) returns (address)"]);
// The deployed implementation predates main: initialize takes (admin, roleBitmap) (D-034, checked by selector).
const resolverAbi = parseAbi([
  "function initialize(address admin, uint256 roleBitmap)",
  "function setAddr(bytes32 node, address addr)",
  "function setText(bytes32 node, string key, string value)",
  "function setData(bytes32 node, string key, bytes value)",
  "function multicall(bytes[] calls) returns (bytes[])",
  "function text(bytes32 node, string key) view returns (string)",
]);

const YEAR = 365n * 24n * 3600n;
// PermissionedResolverLib: each setter role and its admin (<< 128); the owner holds all of them on every name.
const ROLES = [0n, 4n, 8n, 28n, 32n, 36n, 124n].reduce((m, b) => m | (1n << b) | (1n << (b + 128n)), 0n);

/** ERC-7930 interoperable address: version 1, chain type eip155, chain reference, address. */
export function erc7930(chainId: number, addr: Address): Hex {
  const ref = numberToHex(chainId);
  const refBytes = ref.length % 2 ? `0x0${ref.slice(2)}` : ref;
  return concat(["0x0001", "0x0000", numberToHex((refBytes.length - 2) / 2, { size: 1 }), refBytes as Hex, "0x14", addr]);
}

async function main() {
  const env = loadEnv();
  // ERC-7930 example 1, verbatim from the EIP: a wrong encoder must never reach a record.
  if (erc7930(1, "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045").toLowerCase() !== "0x00010000010114d8da6bf26964af9d7eed9e03e53415d37aa96045") throw new Error("ERC-7930 encoder is wrong");
  console.log(`\n== ens:setup ${EXECUTE ? "(EXECUTE: sends transactions)" : "(dry run: reads and simulations only)"}`);
  const chain = sepoliaChain(need(env, "SEPOLIA_RPC_URL"));
  const reader = createPublicClient({ chain, transport: http() });
  if ((await reader.getChainId()) !== 11155111) throw new Error("SEPOLIA_RPC_URL is not Sepolia");
  const owner = privateKeyToAccount(need(env, "ENS_OWNER_PRIVATE_KEY"));
  const wallet = createWalletClient({ chain, transport: http(), account: owner });
  const world = loadWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!world) throw new Error("no world config: run pnpm testnet:bootstrap --execute first");

  const parent = env.ENS_PARENT_NAME;
  const label = parent.replace(/\.eth$/, "");
  const usdc = env.SEPOLIA_USDC_ADDRESS;
  const reg = { address: env.ENSV2_ETH_REGISTRAR, abi: registrarAbi } as const;

  // Preflight: code, availability, price, balances.
  for (const [n, a] of Object.entries({ registrar: reg.address, factory: env.ENSV2_VERIFIABLE_FACTORY, resolverImpl: env.ENSV2_PERMISSIONED_RESOLVER_IMPL })) {
    if (!(await reader.getCode({ address: a }))) throw new Error(`no code at ${n} ${a}: ENSv2 addresses moved, set ENSV2_* in .env`);
  }
  const available = await reader.readContract({ ...reg, functionName: "isAvailable", args: [label] });
  const [base, premium] = await reader.readContract({ ...reg, functionName: "getRegisterPrice", args: [label, YEAR, usdc] });
  const price = base + premium;
  const eth = await reader.getBalance({ address: owner.address });
  const usdcBal = await reader.readContract({ address: usdc, abi: erc20Abi, functionName: "balanceOf", args: [owner.address] });
  const minAge = await reader.readContract({ ...reg, functionName: "MIN_COMMITMENT_AGE" });
  console.log(`owner ${owner.address}: ${formatEther(eth)} ETH, ${formatUnits(usdcBal, 6)} USDC`);
  console.log(`${parent}: available ${available}; 1 year costs ${formatUnits(price, 6)} USDC; commitment age ${minAge} s`);

  // 1. Resolver: a proxy of the official PermissionedResolver, owner as admin of every record.
  let resolver = env.ENS_RESOLVER_ADDRESS;
  if (resolver) console.log(`resolver already recorded: ${resolver}`);
  else {
    const init = encodeFunctionData({ abi: resolverAbi, functionName: "initialize", args: [owner.address, ROLES] });
    const salt = BigInt(namehash(parent));
    const sim = await reader.simulateContract({
      account: owner,
      address: env.ENSV2_VERIFIABLE_FACTORY,
      abi: factoryAbi,
      functionName: "deployProxy",
      args: [env.ENSV2_PERMISSIONED_RESOLVER_IMPL, salt, init],
    });
    console.log(`resolver proxy would deploy at ${sim.result} (simulation ok)`);
    if (EXECUTE) {
      const r = await reader.waitForTransactionReceipt({ hash: await wallet.writeContract(sim.request) });
      if (r.status !== "success") throw new Error(`resolver deploy reverted: ${r.transactionHash}`);
      resolver = sim.result;
      setEnvLines({ ENS_RESOLVER_ADDRESS: resolver });
      console.log(`  deployed: https://sepolia.etherscan.io/tx/${r.transactionHash}`);
    }
  }

  // 2. Register the parent name with our resolver (commit, wait, register; paid in USDC).
  if (available) {
    const secret = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const target = resolver ?? zeroAddress; // dry run before the resolver exists: the commitment shape is what matters
    const commitment = await reader.readContract({ ...reg, functionName: "makeCommitment", args: [label, owner.address, secret, zeroAddress, target, YEAR, zeroHash] });
    await reader.simulateContract({ account: owner, ...reg, functionName: "commit", args: [commitment] });
    console.log(`commit simulation ok; register needs ${formatUnits(price, 6)} USDC, owner has ${formatUnits(usdcBal, 6)}`);
    if (EXECUTE) {
      if (usdcBal < price) throw new Error("not enough Sepolia USDC for the registration: stopping before commit");
      const send = async (hash: Hex, what: string) => {
        const r = await reader.waitForTransactionReceipt({ hash });
        if (r.status !== "success") throw new Error(`${what} reverted: ${hash}`);
        console.log(`  ${what}: https://sepolia.etherscan.io/tx/${hash}`);
      };
      await send(await wallet.writeContract({ address: usdc, abi: erc20Abi, functionName: "approve", args: [reg.address, price] }), "approve USDC");
      await send(await wallet.writeContract({ ...reg, functionName: "commit", args: [commitment] }), "commit");
      console.log(`  waiting ${Number(minAge) + 15} s for the commitment to age`);
      await new Promise((r) => setTimeout(r, (Number(minAge) + 15) * 1000));
      await send(
        await wallet.writeContract({ ...reg, functionName: "register", args: [label, owner.address, secret, zeroAddress, resolver!, YEAR, usdc, zeroHash] }),
        "register",
      );
    }
  } else console.log(`${parent} is not available (already ours, or taken): skipping registration`);

  // 3. Records-only subnames on our resolver: address, ENSIP-26 context and endpoint, ENSIP-31 payment preference.
  // ENSIP-25 agent-registration names each agent's ERC-8004 identity on Hedera (D-011).
  for (const a of world.agents.filter((x) => x.role !== "buyer")) {
    const name = `${a.name}.${parent}`;
    const node = namehash(name);
    const context = { role: a.role, chainId: world.chainId, escrow: world.escrow, token: world.token, demoAdversary: a.role === "shady" };
    // ENSIP-25: agent-registration[<registry as ERC-7930, lowercase hex as in the ENSIP's example>][<agentId>] = "1".
    const registration = a.erc8004Id === null ? null : `agent-registration[${erc7930(world.chainId, world.identityRegistry).toLowerCase()}][${a.erc8004Id}]`;
    const calls = [
      encodeFunctionData({ abi: resolverAbi, functionName: "setAddr", args: [node, a.address] }),
      encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [node, "agent-context", JSON.stringify(context)] }),
      encodeFunctionData({ abi: resolverAbi, functionName: "setData", args: [node, "payment-preference", erc7930(world.chainId, a.address)] }),
      ...(a.endpoint ? [encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [node, "agent-endpoint[web]", a.endpoint] })] : []),
      ...(registration ? [encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [node, registration, "1"] })] : []),
    ];
    console.log(`${name}: addr ${a.address}, payment-preference ${erc7930(world.chainId, a.address)}, ${registration ?? "no ERC-8004 id yet"}, endpoint ${a.endpoint ?? "(none yet: set AGENTS_PUBLIC_URL and run pnpm testnet:world-json)"}`);
    if (EXECUTE && resolver) {
      const r = await reader.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: resolver, abi: resolverAbi, functionName: "multicall", args: [calls] }) });
      if (r.status !== "success") throw new Error(`records for ${name} reverted: ${r.transactionHash}`);
      console.log(`  records: https://sepolia.etherscan.io/tx/${r.transactionHash}`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message.split("\n").slice(0, 6).join("\n")}`);
  process.exit(1);
});
