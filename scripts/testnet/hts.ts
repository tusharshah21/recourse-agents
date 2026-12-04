// Hedera deploy and association helpers shared by the probe and the bootstrap.
import { recourseEscrowHederaAbi } from "@recourse/shared";
import { loadArtifact } from "@recourse/shared/artifacts";
import { entityIdOf } from "@recourse/hedera";
import { encodeDeployData, getAddress, parseAbi, parseEther, type Address } from "viem";
import { link, type RoleKey, type Testnet } from "./common";

export const PATHS = [
  { id: 0, name: "HRC-719 facade" },
  { id: 1, name: "0x167 precompile" },
] as const;

/** Deploy a compiled contract as the deployer, with a gas limit 20% over the estimate (Hedera bills >= 80% of the limit). */
export async function deploy(t: Testnet, contract: string, args: unknown[]): Promise<{ address: Address; block: bigint; tx: string }> {
  const { abi, bytecode } = loadArtifact(contract);
  const w = t.wallet("DEPLOYER");
  const gas = await t.reader.estimateGas({ account: w.account, data: encodeDeployData({ abi, bytecode, args }) });
  const hash = await w.deployContract({ abi, bytecode, args, gas: (gas * 12n) / 10n });
  const r = await t.reader.waitForTransactionReceipt({ hash });
  if (r.status !== "success" || !r.contractAddress) throw new Error(`deploying ${contract} failed: ${link.tx(hash)}`);
  console.log(`  deployed ${contract} at ${r.contractAddress} (${link.tx(hash)})`);
  return { address: getAddress(r.contractAddress), block: r.blockNumber, tx: hash };
}

/** Wait until the mirror node agrees the account can receive the token (it trails consensus by a few seconds). */
export async function waitReceivable(t: Testnet, who: Address, token: Address, want = true, timeoutMs = 45_000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const r = await t.canReceive(who, token);
    if (r.ok === want || Date.now() > until) return r;
    await new Promise((res) => setTimeout(res, 3000));
  }
}

/** Associate an escrow with a token: HRC-719 first, the precompile if that fails (D-003, PE-D-022). */
export async function associateEscrow(t: Testnet, escrow: Address, token: Address): Promise<string> {
  const w = t.wallet("DEPLOYER");
  const errors: string[] = [];
  for (const path of PATHS) {
    try {
      const { request } = await t.reader.simulateContract({
        account: w.account,
        address: escrow,
        abi: recourseEscrowHederaAbi,
        functionName: "associate",
        args: [token, path.id],
      });
      const hash = await w.writeContract(request);
      const r = await t.reader.waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error(`reverted: ${link.tx(hash)}`);
      console.log(`  associated via ${path.name}: ${link.tx(hash)}`);
      return path.name;
    } catch (e) {
      errors.push(`${path.name}: ${(e as Error).message.split("\n")[0]}`);
      console.log(`  ${path.name} failed, ${path.id === 0 ? "trying the precompile" : "giving up"}`);
    }
  }
  throw new Error(`association failed on both paths:\n${errors.join("\n")}`);
}

const hrc719Abi = parseAbi(["function associate() returns (uint256 responseCode)"]);

/** The account's relationship with an HTS token on the mirror node: explicit, automatic, none, or no account. */
export async function associationOf(t: Testnet, who: Address, token: Address): Promise<"explicit" | "automatic" | "none" | "no account"> {
  const acc = await t.mirror.account(who);
  if (!acc) return "no account";
  const rel = (await t.mirror.tokenRelationships(acc.account)).find((r) => r.token_id === entityIdOf(token));
  return rel ? (rel.automatic_association ? "automatic" : "explicit") : "none";
}

/**
 * Explicitly associate an account with an HTS token: the account calls the token's HRC-719 `associate()` itself.
 * Circle's Hedera faucet delivers only to explicitly associated accounts; automatic slots (-1) are not enough.
 */
export async function associateAccount(t: Testnet, role: RoleKey, token: Address): Promise<string> {
  const w = t.wallet(role);
  const { request } = await t.reader.simulateContract({ account: w.account, address: token, abi: hrc719Abi, functionName: "associate" });
  const hash = await w.writeContract(request);
  const r = await t.reader.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${role} associate() reverted: ${link.tx(hash)}`);
  console.log(`  ${role} associated with ${entityIdOf(token)}: ${link.tx(hash)}`);
  return hash;
}

/** Send HBAR to an agent's EVM address; a missing account is auto-created (ECDSA alias, unlimited auto-associations). */
export async function sendHbar(t: Testnet, to: Address, hbar: string, from: RoleKey = "DEPLOYER"): Promise<void> {
  const hash = await t.wallet(from).sendTransaction({ to, value: parseEther(hbar) });
  const r = await t.reader.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`HBAR transfer to ${to} failed: ${link.tx(hash)}`);
  console.log(`  sent ${hbar} HBAR to ${to}: ${link.tx(hash)}`);
}
