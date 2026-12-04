// pnpm ens:app [--execute]: register recourse-agents.eth in the ENSv2 contract set the official ENS app reads
// (sepolia.app.ens.domains, canonical UniversalResolver 0xeEeE...EeEe), with the same structure as phases 1 and 2
// (D-020, supersedes the r2 registration of D-010 and D-017): our own PermissionedResolver, owned subnames in a
// UserRegistry passed as the subregistry at registration, the agent records, and the scorer's per-key text grant.
// Every signature is from the verified sources on Sourcify; every step reads chain state first, so a rerun only does
// what is missing. Dry run unless --execute.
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
  keccak256,
  numberToHex,
  parseAbi,
  parseEther,
  stringToBytes,
  toHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { EXECUTE, ROOT, setEnvLines } from "../testnet/common";
import { erc7930 } from "./erc7930";

const registrarAbi = parseAbi([
  "function isAvailable(string label) view returns (bool)",
  "function MIN_COMMITMENT_AGE() view returns (uint64)",
  "function ETH_REGISTRY() view returns (address)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)",
]);
const factoryAbi = parseAbi(["function deployProxy(address implementation, uint256 salt, bytes data) returns (address)"]);
const resolverAbi = parseAbi([
  "struct Grant { address account; uint256 roleBitmap; }",
  "function initialize(Grant[] grants, bytes[] calls)",
  "function setAddress(bytes name, uint256 coinType, bytes addressBytes)",
  "function setText(bytes name, string key, string value)",
  "function setData(bytes name, string key, bytes value)",
  "function multicall(bytes[] calls) returns (bytes[])",
  "function grantSetterRoles(bytes setter, address account) returns (bool)",
  "function hasRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)",
]);
const registryAbi = parseAbi([
  "struct Grant { address account; uint256 roleBitmap; }",
  "function initialize(Grant[] grants)",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
  "function setParent(address parent, string label)",
  "function getParent() view returns (address, string)",
  "function getResolver(string label) view returns (address)",
  "function getSubregistry(string label) view returns (address)",
  "function findOwner(string label) view returns (address)",
]);

// PermissionedResolverLib and RegistryRolesLib bit positions; a role's admin is the same bit << 128.
const roles = (bits: bigint[], admin = true) => bits.reduce((m, b) => m | (1n << b) | (admin ? 1n << (b + 128n) : 0n), 0n);
const RESOLVER_ROOT = roles([0n, 4n, 8n, 12n, 16n, 20n, 24n, 28n, 124n]); // address, text, contenthash, ABI, interface, name, data, link, upgrade
const REGISTRY_ROOT = roles([0n, 8n, 12n, 16n, 20n, 24n, 28n, 36n]); // registrar, set parent, unregister, renew, subregistry, resolver, transfer, URI
const NAME_ROLES = roles([20n, 24n, 28n, 36n]); // per subname: set subregistry, set resolver, transfer, URI
const ROLE_SET_TEXT = 1n << 4n;
const SCORER_KEYS = ["recourse.score", "recourse.updated"];
const YEAR = 365n * 24n * 3600n;
const FOREVER = 2n ** 64n - 1n; // ponytail: subnames carry no expiry of their own; the parent's registration bounds them
const EVM_COIN_TYPE = 60n;
const coinTypeOfChain = (chainId: number) => 0x80000000n | BigInt(chainId); // ENSIP-11

/** DNS wire format, as ENSv2 setters take names. */
const dns = (name: string): Hex => concat([...name.split(".").map((l) => concat([numberToHex(stringToBytes(l).length, { size: 1 }), toHex(l)])), "0x00"]);
const tx = (h: Hex) => `https://sepolia.etherscan.io/tx/${h}`;

async function main() {
  const env = loadEnv();
  console.log(`\n== ens:app ${EXECUTE ? "(EXECUTE: sends transactions)" : "(dry run: reads and simulations only)"}`);
  const chain = sepoliaChain(need(env, "SEPOLIA_RPC_URL"));
  const reader = createPublicClient({ chain, transport: http() });
  if ((await reader.getChainId()) !== 11155111) throw new Error("SEPOLIA_RPC_URL is not Sepolia");
  const owner = privateKeyToAccount(need(env, "ENS_OWNER_PRIVATE_KEY"));
  const wallet = createWalletClient({ chain, transport: http(), account: owner });
  const scorer = privateKeyToAccount(need(env, "SCORER_PRIVATE_KEY"));
  const world = loadWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!world) throw new Error("no world config");
  const parent = env.ENS_PARENT_NAME;
  const label = parent.replace(/\.eth$/, "");
  const agents = world.agents.filter((a) => a.role !== "buyer");
  const reg = { address: env.ENS_APP_REGISTRAR, abi: registrarAbi } as const;
  const usdc = env.SEPOLIA_USDC_ADDRESS;
  const send = async (what: string, hash: Hex) => {
    const r = await reader.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`${what} reverted: ${tx(hash)}`);
    console.log(`  ${what}: ${tx(hash)}`);
  };
  const deploy = async (what: string, impl: Address, salt: Hex, init: Hex): Promise<Address | undefined> => {
    const sim = await reader.simulateContract({ account: owner, address: env.ENS_APP_FACTORY, abi: factoryAbi, functionName: "deployProxy", args: [impl, BigInt(salt), init] });
    console.log(`${what} would deploy at ${sim.result} (simulation ok)`);
    if (!EXECUTE) return undefined;
    await send(`deploy ${what}`, await wallet.writeContract(sim.request));
    return sim.result;
  };

  const ethRegistry = await reader.readContract({ ...reg, functionName: "ETH_REGISTRY" });
  const available = await reader.readContract({ ...reg, functionName: "isAvailable", args: [label] });
  const [base, premium] = await reader.readContract({ ...reg, functionName: "getRegisterPrice", args: [label, YEAR, usdc] });
  const usdcBal = await reader.readContract({ address: usdc, abi: erc20Abi, functionName: "balanceOf", args: [owner.address] });
  console.log(`owner ${owner.address}: ${formatEther(await reader.getBalance({ address: owner.address }))} ETH, ${formatUnits(usdcBal, 6)} USDC; scorer ${scorer.address}`);
  console.log(`${parent} in the ENS app's set (registrar ${reg.address}, .eth registry ${ethRegistry}): available ${available}; 1 year ${formatUnits(base + premium, 6)} USDC`);

  // 1. Our resolver: the owner holds every setter role (and its admin) at the root.
  let resolver = env.ENS_APP_RESOLVER_ADDRESS;
  if (resolver) console.log(`resolver recorded: ${resolver}`);
  else {
    const init = encodeFunctionData({ abi: resolverAbi, functionName: "initialize", args: [[{ account: owner.address, roleBitmap: RESOLVER_ROOT }], []] });
    resolver = await deploy("resolver", env.ENS_APP_RESOLVER_IMPL, keccak256(toHex(`recourse-agents:app:resolver`)), init);
    if (resolver) setEnvLines({ ENS_APP_RESOLVER_ADDRESS: resolver });
  }

  // 2. The subregistry for our owned subnames.
  let registry = env.ENS_APP_USER_REGISTRY_ADDRESS;
  if (registry) console.log(`user registry recorded: ${registry}`);
  else {
    const init = encodeFunctionData({ abi: registryAbi, functionName: "initialize", args: [[{ account: owner.address, roleBitmap: REGISTRY_ROOT }]] });
    registry = await deploy("user registry", env.ENS_APP_USER_REGISTRY_IMPL, keccak256(toHex(`recourse-agents:app:registry`)), init);
    if (registry) setEnvLines({ ENS_APP_USER_REGISTRY_ADDRESS: registry });
  }
  if (!resolver || !registry) return console.log("would then: register the parent with this resolver and subregistry, register the subnames, set records, grant the scorer");

  // 3. The parent name, registered with our resolver and subregistry in one go (commit, wait, register; USDC).
  if (available) {
    const price = base + premium;
    if (usdcBal < price) throw new Error("not enough Sepolia USDC for the registration");
    const secret = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const commitment = await reader.readContract({ ...reg, functionName: "makeCommitment", args: [label, owner.address, secret, registry, resolver, YEAR, zeroHash] });
    if (!EXECUTE) return console.log(`would approve ${formatUnits(price, 6)} USDC, commit, wait, register ${parent} (subregistry ${registry}, resolver ${resolver})`);
    await send("approve USDC", await wallet.writeContract({ address: usdc, abi: erc20Abi, functionName: "approve", args: [reg.address, price] }));
    await send("commit", await wallet.writeContract({ ...reg, functionName: "commit", args: [commitment] }));
    const wait = Number(await reader.readContract({ ...reg, functionName: "MIN_COMMITMENT_AGE" })) + 15;
    console.log(`  waiting ${wait} s for the commitment to age`);
    await new Promise((r) => setTimeout(r, wait * 1000));
    const { request } = await reader.simulateContract({ account: owner, ...reg, functionName: "register", args: [label, owner.address, secret, registry, resolver, YEAR, usdc, zeroHash] });
    await send("register", await wallet.writeContract(request));
  } else console.log(`${parent}: already registered in this set (by us, if the records below read back)`);

  // 4. Owned subnames, canonical parent.
  const sub = { address: registry, abi: registryAbi } as const;
  const [p] = await reader.readContract({ ...sub, functionName: "getParent" });
  if (p.toLowerCase() !== ethRegistry.toLowerCase() && EXECUTE) await send("setParent", await wallet.writeContract({ ...sub, functionName: "setParent", args: [ethRegistry, label] }));
  for (const a of agents) {
    if ((await reader.readContract({ ...sub, functionName: "getResolver", args: [a.name] })) !== zeroAddress) {
      console.log(`${a.name}.${parent}: registered, owner ${await reader.readContract({ ...sub, functionName: "findOwner", args: [a.name] })}`);
      continue;
    }
    const { request } = await reader.simulateContract({ account: owner, ...sub, functionName: "register", args: [a.name, owner.address, zeroAddress, resolver, NAME_ROLES, FOREVER] });
    console.log(`${a.name}.${parent}: would register to the owner (simulation ok)`);
    if (EXECUTE) await send(`register ${a.name}`, await wallet.writeContract(request));
  }

  // 5. Records (set again on every run: cheap on Sepolia, and the endpoints may change).
  const registration = (id: number) => `agent-registration[${erc7930(world.chainId, world.identityRegistry).toLowerCase()}][${id}]`;
  const calls: Hex[] = [
    encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dns(parent), "description", "Recourse: pay-on-delivery escrow and receipt-grounded reputation for AI agents (ETHGlobal Agentic Markets)"] }),
    encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dns(parent), "url", "https://github.com/tusharshah21/recourse-agents"] }),
  ];
  for (const a of agents) {
    const name = dns(`${a.name}.${parent}`);
    const context = { role: a.role, chainId: world.chainId, escrow: world.escrow, token: world.token, demoAdversary: a.role === "shady" };
    calls.push(
      encodeFunctionData({ abi: resolverAbi, functionName: "setAddress", args: [name, EVM_COIN_TYPE, a.address] }),
      encodeFunctionData({ abi: resolverAbi, functionName: "setAddress", args: [name, coinTypeOfChain(world.chainId), a.address] }),
      encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [name, "agent-context", JSON.stringify(context)] }),
      encodeFunctionData({ abi: resolverAbi, functionName: "setData", args: [name, "payment-preference", erc7930(world.chainId, a.address)] }),
      ...(a.role === "shady" ? [encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [name, "description", "DEMO ADVERSARY: returns junk on purpose to demonstrate refunds. Do not hire."] })] : []),
      ...(a.endpoint ? [encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [name, "agent-endpoint[web]", a.endpoint] })] : []),
      ...(a.erc8004Id !== null ? [encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [name, registration(a.erc8004Id), "1"] })] : []),
    );
  }
  const { request: records } = await reader.simulateContract({ account: owner, address: resolver, abi: resolverAbi, functionName: "multicall", args: [calls] });
  console.log(`${calls.length} records for ${parent} and ${agents.length} subnames (simulation ok)`);
  if (EXECUTE) await send("records", await wallet.writeContract(records));

  // 6. The scorer may set only these two text keys (on names this resolver serves: ours). This resolver version scopes
  // a setter grant by key; there is no per-name grant, so the resolver itself is the name boundary.
  for (const key of SCORER_KEYS) {
    if (await reader.readContract({ address: resolver, abi: resolverAbi, functionName: "hasRoles", args: [BigInt(keccak256(toHex(key))), ROLE_SET_TEXT, scorer.address] })) {
      console.log(`scorer already holds ${key}`);
      continue;
    }
    const setter = encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dns(parent), key, ""] });
    const { request } = await reader.simulateContract({ account: owner, address: resolver, abi: resolverAbi, functionName: "grantSetterRoles", args: [setter, scorer.address] });
    console.log(`grant scorer setText ${key} (simulation ok)`);
    if (EXECUTE) await send(`grant ${key}`, await wallet.writeContract(request));
  }
  if (!EXECUTE) return;

  // 7. Prove the scope with the scorer's own key, then resolve through the canonical UniversalResolver (viem default).
  if ((await reader.getBalance({ address: scorer.address })) < parseEther("0.001")) await send("fund scorer", await wallet.sendTransaction({ to: scorer.address, value: parseEther("0.003") }));
  const diligence = dns(`diligence.${parent}`);
  for (const [what, call] of [
    ["setText agent-context", { functionName: "setText", args: [diligence, "agent-context", "x"] }],
    ["setAddress", { functionName: "setAddress", args: [diligence, EVM_COIN_TYPE, scorer.address] }],
  ] as const) {
    const refused = await reader.simulateContract({ account: scorer, address: resolver, abi: resolverAbi, ...call } as never).then(() => false, () => true);
    console.log(`  scorer ${what}: ${refused ? "refused (as it must be)" : "ALLOWED: the grant is too wide"}`);
    if (!refused) process.exitCode = 1;
  }
  const scorerWallet = createWalletClient({ chain, transport: http(), account: scorer });
  await send("scorer setText recourse.updated on diligence", await scorerWallet.writeContract({ address: resolver, abi: resolverAbi, functionName: "setText", args: [diligence, "recourse.updated", new Date().toISOString()] }));
  for (const a of agents) {
    const name = `${a.name}.${parent}`;
    const [addr, ctx] = await Promise.all([reader.getEnsAddress({ name }), reader.getEnsText({ name, key: "agent-context" })]);
    console.log(`${name} -> ${addr} (${addr?.toLowerCase() === a.address.toLowerCase() ? "matches" : "MISMATCH"}), agent-context ${ctx ? "set" : "MISSING"}`);
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message.split("\n").slice(0, 6).join("\n")}`);
  process.exit(1);
});
