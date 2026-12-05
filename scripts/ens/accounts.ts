// pnpm ens:accounts [--execute]: ENSIP-28 (ENS Name Owned Accounts, draft) on each agent's name: the agent's Hedera
// account (chain 296) is listed in `accounts[296]`, with the account's own EIP-712 consent in `accounts[296][<account>]`.
// The agent key signs (the spec requires the listed account to consent); the name owner writes the records. Every
// signature is verified before sending, and with --execute the records are read back from chain and verified the way the
// spec tells clients to.
import { join } from "node:path";
import { loadEnv, need, sepoliaChain } from "@recourse/shared";
import { loadWorld } from "@recourse/shared/world";
import {
  concat,
  createPublicClient,
  createWalletClient,
  decodeAbiParameters,
  decodeFunctionResult,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  http,
  namehash,
  pad,
  parseAbi,
  recoverTypedDataAddress,
  size,
  slice,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { EXECUTE, ROOT, testnet, type RoleKey } from "../testnet/common";
import { dns } from "../testnet/publish";

const resolverAbi = parseAbi([
  "function setData(bytes name, string key, bytes value)",
  "function data(bytes32 node, string key) view returns (bytes)",
  "function multicall(bytes[] calls) returns (bytes[])",
]);
const urAbi = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes result, address resolver)"]);
const types = {
  Consent: [
    { name: "node", type: "bytes32" },
    { name: "accountChainId", type: "uint256" },
    { name: "account", type: "address" },
    { name: "expiresAt", type: "uint256" },
  ],
} as const;
const proofParams = [{ type: "uint256" }, { type: "bytes" }] as const;
const TWO_YEARS = 2n * 365n * 24n * 3600n;

/** ENSIP-28 client check of one proof record; null when valid, else why not. EOAs only (ours have no code). */
async function verify(o: { node: Hex; namesChainId: number; accountChainId: number; account: Address; proof: Hex; now: bigint }): Promise<string | null> {
  if (size(o.proof) === 0) return "no proof record";
  const [expiresAt, signature] = decodeAbiParameters(proofParams, o.proof);
  if (expiresAt === 0n || signature === "0x") return "empty expiry or signature";
  if (o.now >= expiresAt) return "expired";
  if (expiresAt > o.now + TWO_YEARS) return "expiry more than two years away";
  const signer = await recoverTypedDataAddress({
    domain: { name: "ENS Name Owned Accounts", version: "1", chainId: o.namesChainId },
    types,
    primaryType: "Consent",
    message: { node: o.node, accountChainId: BigInt(o.accountChainId), account: o.account, expiresAt },
    signature,
  });
  return getAddress(signer) === getAddress(o.account) ? null : `signed by ${signer}, not the account`;
}

async function main() {
  const env = loadEnv();
  const t = testnet();
  const chain = sepoliaChain(need(env, "SEPOLIA_RPC_URL"));
  const reader = createPublicClient({ chain, transport: http() });
  const owner = privateKeyToAccount(need(env, "ENS_OWNER_PRIVATE_KEY"));
  const resolver = need(env, "ENS_APP_RESOLVER_ADDRESS");
  const world = loadWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!world) throw new Error("no world config");
  const now = BigInt(Math.floor(Date.now() / 1000));
  const expiresAt = now + 365n * 24n * 3600n;
  const listKey = `accounts[${world.chainId}]`;

  const calls: Hex[] = [];
  for (const a of world.agents.filter((x) => x.role !== "buyer")) {
    const name = `${a.name}.${env.ENS_PARENT_NAME}`;
    const node = namehash(name);
    const agent = t.account(a.name.toUpperCase() as RoleKey);
    if (getAddress(agent.address) !== getAddress(a.address)) throw new Error(`${a.name}: key does not match the world address`);
    const signature = await agent.signTypedData({
      domain: { name: "ENS Name Owned Accounts", version: "1", chainId: chain.id },
      types,
      primaryType: "Consent",
      message: { node, accountChainId: BigInt(world.chainId), account: a.address, expiresAt },
    });
    const proof = encodeAbiParameters(proofParams, [expiresAt, signature]);
    const bad = await verify({ node, namesChainId: chain.id, accountChainId: world.chainId, account: a.address, proof, now });
    if (bad) throw new Error(`${name}: own signature does not verify: ${bad}`);
    const proofKey = `${listKey}[${a.address.toLowerCase()}]`;
    console.log(`${name}: ${listKey} = [${a.address}], ${proofKey} signed by the agent key, valid until ${new Date(Number(expiresAt) * 1000).toISOString()}`);
    calls.push(
      encodeFunctionData({ abi: resolverAbi, functionName: "setData", args: [dns(name), listKey, concat([pad(a.address, { size: 32 })])] }),
      encodeFunctionData({ abi: resolverAbi, functionName: "setData", args: [dns(name), proofKey, proof] }),
    );
  }
  const { request } = await reader.simulateContract({ account: owner, address: resolver, abi: resolverAbi, functionName: "multicall", args: [calls] });
  console.log(`${calls.length} data records (simulation ok)`);
  if (EXECUTE) {
    const wallet = createWalletClient({ chain, transport: http(), account: owner });
    const hash = await wallet.writeContract(request);
    const r = await reader.waitForTransactionReceipt({ hash });
    console.log(`records: https://sepolia.etherscan.io/tx/${hash} ${r.status}`);
    if (r.status !== "success") throw new Error("records reverted");
  } else console.log("dry run: add --execute to write them. On chain now:");

  // Read back and verify as a client would, through the canonical UniversalResolver: list, then each account's proof.
  const ur = chain.contracts?.ensUniversalResolver?.address;
  if (!ur) throw new Error("no UniversalResolver for this chain");
  const read = async (name: string, key: string): Promise<Hex> => {
    const call = encodeFunctionData({ abi: resolverAbi, functionName: "data", args: [namehash(name), key] });
    const [result] = await reader.readContract({ address: ur, abi: urAbi, functionName: "resolve", args: [dns(name), call] });
    return decodeFunctionResult({ abi: resolverAbi, functionName: "data", data: result });
  };
  for (const a of world.agents.filter((x) => x.role !== "buyer")) {
    const name = `${a.name}.${env.ENS_PARENT_NAME}`;
    const node = namehash(name);
    const list = await read(name, listKey);
    const accounts = Array.from({ length: size(list) / 32 }, (_, i) => getAddress(slice(list, i * 32 + 12, (i + 1) * 32)));
    for (const account of accounts) {
      const proof = await read(name, `${listKey}[${account.toLowerCase()}]`);
      const bad = await verify({ node, namesChainId: chain.id, accountChainId: world.chainId, account, proof, now: BigInt(Math.floor(Date.now() / 1000)) });
      console.log(`  ${name} owns ${account} on chain ${world.chainId}: ${bad ? `NOT VERIFIED (${bad})` : "verified (ENSIP-28)"}`);
      if (bad) process.exitCode = 1;
    }
    if (accounts.length === 0) {
      console.log(`  ${name}: no accounts listed`);
      process.exitCode = 1;
    }
  }
}

main().catch((e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
});
