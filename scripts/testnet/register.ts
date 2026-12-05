// pnpm testnet:register [--execute]: register every agent in the official ERC-8004 v2.0.0 Identity registry on
// Hedera testnet (PE-D-007, D-011). Each agent registers itself from its own key (HBAR only), so the registry sets its
// agentWallet to its own address; the script checks that and records the agentId in the world config. Agents already
// registered get their card updated (setAgentURI) when it differs, e.g. once the hosted endpoints are in the world.
// --update-only: only update existing cards, register nobody new.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { worldConfig } from "@recourse/shared/world";
import { parseAbi, parseEventLogs } from "viem";
import { AGENT_ROLES, assertHedera, banner, EXECUTE, link, ROOT, testnet } from "./common";

const identityAbi = parseAbi([
  "function register(string agentURI) returns (uint256 agentId)",
  "function balanceOf(address owner) view returns (uint256)",
  "function getMetadata(uint256 agentId, string key) view returns (bytes)",
  "function tokenURI(uint256 agentId) view returns (string)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);

const UPDATE_ONLY = process.argv.includes("--update-only");

const DESCRIPTIONS: Record<string, string> = {
  buyer: "Recourse demo buyer: hires agents through the Recourse escrow, with a spend firewall.",
  diligence: "Recourse Diligence: paid trust reports on agents, grounded in escrow receipts.",
  prober: "Recourse Prober: paid liveness, 402-terms and payee checks for agent endpoints.",
  shady: "DEMO ADVERSARY: returns junk on purpose to demonstrate verifier rejection and refunds. Do not hire.",
  judge: "Recourse verifier: neutral escrow evaluator, Level 1 deterministic checks.",
};

async function main() {
  const t = testnet();
  banner("testnet:register");
  await assertHedera(t);
  const worldPath = join(ROOT, ".recourse", "world.testnet.json");
  const world = worldConfig.parse(JSON.parse(readFileSync(worldPath, "utf8")));
  const registry = { address: world.identityRegistry, abi: identityAbi } as const;
  const parent = t.env.ENS_PARENT_NAME;

  for (const role of AGENT_ROLES) {
    const me = t.account(role).address;
    const agent = world.agents.find((a) => a.address === me);
    if (!agent) throw new Error(`${role} ${me} is not in the world config`);
    // Buyers have no ENS name. The others claim theirs with the ERC-8004 "ENS" service, the registry half of ENSIP-25
    // (the name's agent-registration record is the other half, set by ens:app).
    const ensName = agent.role === "buyer" ? null : `${agent.name}.${parent}`;
    const card = {
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name: ensName ?? `Recourse demo ${agent.name}`,
      description: DESCRIPTIONS[agent.role] ?? agent.role,
      services: [
        ...(agent.endpoint ? [{ name: "web", endpoint: agent.endpoint }] : []),
        ...(ensName ? [{ name: "ENS", endpoint: ensName, version: "v1" }] : []),
      ],
      x402Support: agent.role !== "buyer" && agent.role !== "judge",
      active: true,
    };
    const uri = `data:application/json;base64,${Buffer.from(JSON.stringify(card)).toString("base64")}`;
    const w = t.wallet(role);
    if (agent.erc8004Id !== null) {
      // Registered: keep the card in step with the world (endpoints change once the service is hosted).
      const id = BigInt(agent.erc8004Id);
      if ((await t.reader.readContract({ ...registry, functionName: "tokenURI", args: [id] })) === uri) {
        console.log(`${agent.name}: agentId ${id}, card up to date (${agent.endpoint ?? "no endpoint"})`);
        continue;
      }
      if (!EXECUTE) {
        console.log(`${agent.name}: agentId ${id}, would update the card (${agent.endpoint ?? "no endpoint"})`);
        continue;
      }
      const hash = await w.writeContract({ ...registry, functionName: "setAgentURI", args: [id, uri] });
      const r = await t.reader.waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error(`${agent.name} setAgentURI reverted: ${link.tx(hash)}`);
      console.log(`${agent.name}: agentId ${id}, card updated (${agent.endpoint ?? "no endpoint"}), ${link.tx(hash)}`);
      continue;
    }
    if (UPDATE_ONLY) {
      console.log(`${agent.name}: not registered, skipped (--update-only)`);
      continue;
    }
    if ((await t.reader.readContract({ ...registry, functionName: "balanceOf", args: [me] })) > 0n) {
      throw new Error(`${agent.name} ${me} already owns an agent NFT but its id is not recorded: add erc8004Id to the world config by hand`);
    }
    if (!EXECUTE) {
      console.log(`${agent.name} ${me}: would register (${uri.length} byte agentURI)`);
      continue;
    }
    const gas = await t.reader.estimateContractGas({ ...registry, account: w.account, functionName: "register", args: [uri] });
    const hash = await w.writeContract({ ...registry, functionName: "register", args: [uri], gas: (gas * 12n) / 10n });
    const r = await t.reader.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`${agent.name} register reverted: ${link.tx(hash)}`);
    const [ev] = parseEventLogs({ abi: identityAbi, eventName: "Registered", logs: r.logs });
    if (!ev) throw new Error(`${agent.name}: no Registered event in ${link.tx(hash)}`);
    const id = ev.args.agentId;
    const wallet = await t.reader.readContract({ ...registry, functionName: "getMetadata", args: [id, "agentWallet"] });
    if (wallet.toLowerCase() !== me.toLowerCase()) throw new Error(`${agent.name}: agentWallet is ${wallet}, expected ${me}`);
    agent.erc8004Id = Number(id);
    writeFileSync(worldPath, JSON.stringify(world, null, 2)); // after each one, so a failure keeps what succeeded
    console.log(`${agent.name}: agentId ${id}, agentWallet ok, ${link.tx(hash)}`);
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
