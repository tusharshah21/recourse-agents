// Shared plumbing for the Hedera testnet scripts. Every script is a dry run (reads only) unless given --execute.
// These scripts never import @recourse/testkit (anvil only).
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hashscan, Mirror, mirrorReceivability, serialSends } from "@recourse/hedera";
import { hederaChain, loadEnv, need, type Env } from "@recourse/shared";
import { repoRoot } from "@recourse/shared/artifacts";
import { createPublicClient, createWalletClient, erc20Abi, formatUnits, http, nonceManager, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const EXECUTE = process.argv.includes("--execute");
/** Run on TestUSD instead of Circle USDC (D-012 fallback): never outside revenue, labelled "demo token" everywhere. */
export const DEMO_TOKEN = process.argv.includes("--demo-token");
export const TOKEN_LABEL = DEMO_TOKEN ? "TestUSD (demo token)" : "USDC";
export const ROOT = repoRoot();

export type RoleKey = "DEPLOYER" | "BUYER" | "BUYER2" | "DILIGENCE" | "PROBER" | "SHADY" | "JUDGE";
export const AGENT_ROLES: RoleKey[] = ["BUYER", "BUYER2", "DILIGENCE", "PROBER", "SHADY", "JUDGE"];

export function testnet() {
  const env = loadEnv();
  const chain = hederaChain(env.HEDERA_RPC_URL);
  const transport = http(env.HEDERA_RPC_URL, { timeout: 60_000 });
  const reader = createPublicClient({ chain, transport });
  const key = (role: RoleKey): Hex => need(env, `${role}_PRIVATE_KEY`);
  const account = (role: RoleKey) => privateKeyToAccount(key(role), { nonceManager });
  // Hedera has no mempool: one transaction per account at a time (D-013).
  const wallet = (role: RoleKey) => serialSends(createWalletClient({ chain, transport, account: account(role) }));
  const mirror = new Mirror(env.HEDERA_MIRROR_URL);
  const token = DEMO_TOKEN ? need(env, "HEDERA_TESTUSD_ADDRESS") : env.HEDERA_STABLECOIN_ADDRESS;
  return { env, chain, reader, account, wallet, mirror, token, canReceive: mirrorReceivability(mirror) };
}
export type Testnet = ReturnType<typeof testnet>;

export async function assertHedera(t: Testnet): Promise<void> {
  const id = await t.reader.getChainId();
  if (id !== 296) throw new Error(`RPC ${t.env.HEDERA_RPC_URL} is chain ${id}, expected Hedera testnet (296)`);
}

/** USDC balance; 0 for an address with no Hedera account yet (HTS balanceOf reverts INVALID_ACCOUNT_ID there). */
export async function usdcBalance(t: Testnet, who: Address): Promise<bigint> {
  try {
    return await t.reader.readContract({ address: t.token, abi: erc20Abi, functionName: "balanceOf", args: [who] });
  } catch (e) {
    if ((e as Error).message.includes("INVALID_ACCOUNT_ID")) return 0n;
    throw e;
  }
}

export const usd = (v: bigint) => `${formatUnits(v, 6)} ${TOKEN_LABEL}`;
export const hbar = (tinybars: bigint | null) => (tinybars === null ? "no account" : `${formatUnits(tinybars, 8)} HBAR`);
export const link = hashscan;

/** Set non-secret KEY=value lines in .env, keeping its mode (600). Refuses to touch key material. */
export function setEnvLines(values: Partial<Record<keyof Env, string>>): void {
  const path = join(ROOT, ".env");
  if (!existsSync(path)) throw new Error(".env not found");
  let text = readFileSync(path, "utf8");
  for (const [k, v] of Object.entries(values)) {
    if (/_KEY$/.test(k)) throw new Error(`refusing to write ${k}`);
    const line = `${k}=${v}`;
    const re = new RegExp(`^${k}=.*$`, "m");
    text = re.test(text) ? text.replace(re, line) : `${text.trimEnd()}\n${line}\n`;
  }
  writeFileSync(path, text);
  chmodSync(path, 0o600);
}

export function banner(title: string): void {
  console.log(`\n== ${title} ${EXECUTE ? "(EXECUTE: sends transactions)" : "(dry run: reads only; add --execute to send)"}`);
  if (DEMO_TOKEN) console.log("DEMO TOKEN RUN: TestUSD, not Circle USDC. Not outside revenue; rerun with USDC once it lands (D-012).");
}
