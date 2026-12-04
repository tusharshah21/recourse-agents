// SUPERSEDED by ens:app (D-020): registered in the r2 deployment, which the official ENS app does not read.
// pnpm ens:phase2 [--execute]: ENS phase 2 on Sepolia (ENSv2, D-017). Owned subnames: a UserRegistry (VerifiableFactory
// proxy) holds diligence/prober/shady/judge.recourse-agents.eth as tokens of the ENS owner, attached as the parent's
// subregistry; each keeps our PermissionedResolver. Enhanced Access Control: the scorer's own key may set only the text
// records recourse.score and recourse.updated on each subname (authorizeTextRoles, one grant per name and key), never
// addr or any other record. Every step reads chain state first, so a rerun only does what is missing.
import { appendFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { loadEnv, need, sepoliaChain } from "@recourse/shared";
import { loadWorld } from "@recourse/shared/world";
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  formatEther,
  http,
  keccak256,
  labelhash,
  namehash,
  parseAbi,
  parseEther,
  concat,
  numberToHex,
  stringToBytes,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { EXECUTE, ROOT, setEnvLines } from "../testnet/common";

// Signatures from the r2 deployment's ABIs (UserRegistryImpl, ETHRegistry, PermissionedResolverImpl).
const registryAbi = parseAbi([
  "function initialize(address rootAccount, uint256 roleBitmap)",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
  "function setParent(address parent, string label)",
  "function getParent() view returns (address, string)",
  "function setSubregistry(uint256 anyId, address registry)",
  "function getSubregistry(string label) view returns (address)",
  "function getResolver(string label) view returns (address)",
  "function findOwner(string label) view returns (address)",
]);
const factoryAbi = parseAbi(["function deployProxy(address implementation, uint256 salt, bytes data) returns (address)"]);
const resolverAbi = parseAbi([
  "function authorizeTextRoles(bytes toName, string key, address account, bool grant) returns (bool)",
  "function hasRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)",
  "function multicall(bytes[] calls) returns (bytes[])",
  "function setText(bytes32 node, string key, string value)",
  "function setAddr(bytes32 node, address addr)",
]);
const universalAbi = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes, address)"]);
const addrAbi = parseAbi(["function addr(bytes32 node) view returns (address)"]);

// RegistryRolesLib bit positions; each role's admin is the same bit << 128. CAN_TRANSFER_ADMIN is (1 << 28) << 128.
const R = { REGISTRAR: 0n, SET_PARENT: 8n, UNREGISTER: 12n, RENEW: 16n, SET_SUBREGISTRY: 20n, SET_RESOLVER: 24n };
const withAdmin = (bits: bigint[]) => bits.reduce((m, b) => m | (1n << b) | (1n << (b + 128n)), 1n << (28n + 128n));
const ROOT_ROLES = withAdmin(Object.values(R)); // the owner runs the subregistry
const NAME_ROLES = withAdmin([R.SET_SUBREGISTRY, R.SET_RESOLVER]); // what ETHRegistrar gives a registrant
const ROLE_SET_TEXT = 1n << 4n; // PermissionedResolverLib
const SCORER_KEYS = ["recourse.score", "recourse.updated"];
const FOREVER = 2n ** 64n - 1n; // ponytail: subnames do not expire on their own; the parent's expiry still bounds resolution
const UNIVERSAL_RESOLVER_V2: Address = "0x2f8a180604c42457cb56c7c4f708748ff1f91df1"; // D-010 update

/** DNS wire format, as ENSv2 takes names (each label: length byte, bytes; then a zero byte). */
const dns = (name: string): Hex => concat([...name.split(".").map((l) => concat([numberToHex(stringToBytes(l).length, { size: 1 }), toHex(l)])), "0x00"]);
const tx = (h: Hex) => `https://sepolia.etherscan.io/tx/${h}`;
const textResource = (node: Hex, key: string) => BigInt(keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "bytes32" }], [node, keccak256(toHex(key))])));

async function main() {
  const env = loadEnv();
  console.log(`\n== ens:phase2 ${EXECUTE ? "(EXECUTE: sends transactions)" : "(dry run: reads and simulations only)"}`);
  const chain = sepoliaChain(need(env, "SEPOLIA_RPC_URL"));
  const reader = createPublicClient({ chain, transport: http() });
  if ((await reader.getChainId()) !== 11155111) throw new Error("SEPOLIA_RPC_URL is not Sepolia");
  const owner = privateKeyToAccount(need(env, "ENS_OWNER_PRIVATE_KEY"));
  const wallet = createWalletClient({ chain, transport: http(), account: owner });
  const resolver = need(env, "ENS_RESOLVER_ADDRESS");
  const world = loadWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!world) throw new Error("no world config");
  const parent = env.ENS_PARENT_NAME;
  const label = parent.replace(/\.eth$/, "");
  const labels = world.agents.filter((a) => a.role !== "buyer").map((a) => a.name);
  const send = async (what: string, hash: Hex) => {
    const r = await reader.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`${what} reverted: ${tx(hash)}`);
    console.log(`  ${what}: ${tx(hash)}`);
  };

  // 0. The scorer's key: generated once into .env (mode 600), never printed. A dry run simulates with a throwaway key.
  let scorerKey = env.SCORER_PRIVATE_KEY;
  if (!scorerKey && EXECUTE) {
    scorerKey = generatePrivateKey();
    appendFileSync(join(ROOT, ".env"), `\nSCORER_PRIVATE_KEY=${scorerKey}\n`);
    chmodSync(join(ROOT, ".env"), 0o600);
    console.log("generated SCORER_PRIVATE_KEY into .env");
  }
  const scorer = privateKeyToAccount(scorerKey ?? generatePrivateKey());
  console.log(`owner ${owner.address}: ${formatEther(await reader.getBalance({ address: owner.address }))} ETH; scorer ${scorer.address}${scorerKey ? "" : " (throwaway for the dry run)"}`);

  // 1. The UserRegistry for our subnames.
  let registry = env.ENS_USER_REGISTRY_ADDRESS;
  if (registry) console.log(`user registry recorded: ${registry}`);
  else {
    const init = encodeFunctionData({ abi: registryAbi, functionName: "initialize", args: [owner.address, ROOT_ROLES] });
    const sim = await reader.simulateContract({
      account: owner,
      address: env.ENSV2_VERIFIABLE_FACTORY,
      abi: factoryAbi,
      functionName: "deployProxy",
      args: [env.ENSV2_USER_REGISTRY_IMPL, BigInt(namehash(`registry.${parent}`)), init],
    });
    console.log(`user registry proxy would deploy at ${sim.result} (simulation ok)`);
    if (EXECUTE) {
      await send("deploy user registry", await wallet.writeContract(sim.request));
      registry = sim.result;
      setEnvLines({ ENS_USER_REGISTRY_ADDRESS: registry });
    }
  }

  if (registry) {
    const reg = { address: registry, abi: registryAbi } as const;
    // 2. Canonical parent (reverse walks need it; forward resolution does not).
    const [p] = await reader.readContract({ ...reg, functionName: "getParent" });
    if (p.toLowerCase() !== env.ENSV2_ETH_REGISTRY.toLowerCase()) {
      console.log(`setParent(${env.ENSV2_ETH_REGISTRY}, ${label})`);
      if (EXECUTE) await send("setParent", await wallet.writeContract({ ...reg, functionName: "setParent", args: [env.ENSV2_ETH_REGISTRY, label] }));
    }
    // 3. Owned subnames, each keeping our resolver.
    for (const l of labels) {
      if ((await reader.readContract({ ...reg, functionName: "getResolver", args: [l] })) !== zeroAddress) {
        console.log(`${l}.${parent}: registered, owner ${await reader.readContract({ ...reg, functionName: "findOwner", args: [l] })}`);
        continue;
      }
      const { request } = await reader.simulateContract({ account: owner, ...reg, functionName: "register", args: [l, owner.address, zeroAddress, resolver, NAME_ROLES, FOREVER] });
      console.log(`${l}.${parent}: would register to ${owner.address} (simulation ok)`);
      if (EXECUTE) await send(`register ${l}`, await wallet.writeContract(request));
    }
    // 4. Attach the subregistry to the parent (labelhash is accepted as anyId).
    const eth = { address: env.ENSV2_ETH_REGISTRY, abi: registryAbi } as const;
    const current = await reader.readContract({ ...eth, functionName: "getSubregistry", args: [label] });
    if (current.toLowerCase() !== registry.toLowerCase()) {
      const { request } = await reader.simulateContract({ account: owner, ...eth, functionName: "setSubregistry", args: [BigInt(labelhash(label)), registry] });
      console.log(`${parent}: subregistry ${current} -> ${registry} (simulation ok)`);
      if (EXECUTE) await send("setSubregistry", await wallet.writeContract(request));
    } else console.log(`${parent}: subregistry already ${registry}`);
  } else console.log(`would then: setParent, register ${labels.join(", ")} as owned subnames, setSubregistry on ${parent}`);

  // 5. Scoped grants: SET_TEXT on (subname, key) only.
  const grants: Hex[] = [];
  for (const l of labels) {
    const name = `${l}.${parent}`;
    for (const key of SCORER_KEYS) {
      if (await reader.readContract({ address: resolver, abi: resolverAbi, functionName: "hasRoles", args: [textResource(namehash(name), key), ROLE_SET_TEXT, scorer.address] })) continue;
      grants.push(encodeFunctionData({ abi: resolverAbi, functionName: "authorizeTextRoles", args: [dns(name), key, scorer.address, true] }));
    }
  }
  if (grants.length) {
    const { request } = await reader.simulateContract({ account: owner, address: resolver, abi: resolverAbi, functionName: "multicall", args: [grants] });
    console.log(`${grants.length} text grants (${SCORER_KEYS.join(", ")} on ${labels.length} subnames) to the scorer (simulation ok)`);
    if (EXECUTE) await send("authorizeTextRoles x" + grants.length, await wallet.writeContract(request));
  } else console.log("scorer grants already in place");

  if (!EXECUTE) return;
  // 6. Gas for the scorer, then prove the scope: its own key writes recourse.updated, and is refused anything else.
  if ((await reader.getBalance({ address: scorer.address })) < parseEther("0.002")) {
    await send("fund scorer 0.005 ETH", await wallet.sendTransaction({ to: scorer.address, value: parseEther("0.005") }));
  }
  const node = namehash(`diligence.${parent}`);
  const refused = async (what: string, args: Parameters<typeof reader.simulateContract>[0]) => {
    const ok = await reader.simulateContract(args).then(() => false, () => true);
    console.log(`  scorer ${what}: ${ok ? "refused (as it must be)" : "ALLOWED: the grant is too wide"}`);
    if (!ok) process.exitCode = 1;
  };
  await refused("setText agent-context", { account: scorer, address: resolver, abi: resolverAbi, functionName: "setText", args: [node, "agent-context", "x"] });
  await refused("setAddr", { account: scorer, address: resolver, abi: resolverAbi, functionName: "setAddr", args: [node, scorer.address] });
  const scorerWallet = createWalletClient({ chain, transport: http(), account: scorer });
  await send("scorer setText recourse.updated on diligence", await scorerWallet.writeContract({ address: resolver, abi: resolverAbi, functionName: "setText", args: [node, "recourse.updated", new Date().toISOString()] }));

  // 7. Resolution still works with the subnames owned (now through the UserRegistry's resolver entry).
  const [data] = await reader.readContract({
    address: UNIVERSAL_RESOLVER_V2,
    abi: universalAbi,
    functionName: "resolve",
    args: [dns(`diligence.${parent}`), encodeFunctionData({ abi: addrAbi, functionName: "addr", args: [node] })],
  });
  console.log(`diligence.${parent} resolves to ${`0x${data.slice(-40)}`} through UniversalResolverV2`);
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message.split("\n").slice(0, 6).join("\n")}`);
  process.exit(1);
});
