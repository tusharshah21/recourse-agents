// pnpm testnet:bootstrap [--execute]: deploy RecourseEscrowHedera, associate it with USDC, refuse to finish unless
// the escrow and the fee recipient can receive every allowed token (PE-D-032), fund the agents, record addresses.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { recourseEscrowAbi } from "@recourse/shared";
import { readWorld, type WorldConfig } from "@recourse/shared/world";
import { erc20Abi, getAddress } from "viem";
import { DEMO_TOKEN, AGENT_ROLES, assertHedera, banner, EXECUTE, hbar, link, ROOT, setEnvLines, testnet, usd, usdcBalance } from "./common";
import { associateAccount, associateEscrow, associationOf, deploy, sendHbar, waitReceivable } from "./hts";

const AGENT_HBAR = "5";
const MIN_AGENT_TINYBARS = 4n * 10n ** 8n; // a hosted demo run costs an agent up to about 1 HBAR in gas
const USDC_GRANTS: Partial<Record<(typeof AGENT_ROLES)[number], bigint>> = { BUYER: 2_000_000n, BUYER2: 100_000n, DILIGENCE: 500_000n };

async function main() {
  if (DEMO_TOKEN) throw new Error("--demo-token is only for first-proof and testnet:demo (D-012)");
  const t = testnet();
  banner("testnet:bootstrap");
  await assertHedera(t);
  const deployer = t.account("DEPLOYER").address;
  const acct = await t.mirror.account(deployer);
  if (!acct) throw new Error(`deployer ${deployer} does not exist on Hedera testnet yet: fund it from the faucet first`);
  console.log(`deployer ${deployer} = ${acct.account}, ${hbar(await t.mirror.hbarBalance(acct.account))}, ${usd(await usdcBalance(t, deployer))}`);

  const feeBps = t.env.ESCROW_FEE_BPS;
  const feeRecipient = t.env.ESCROW_FEE_RECIPIENT ?? deployer;
  const allowed = [t.token];

  // 1. Escrow
  let escrow = t.env.HEDERA_ESCROW_ADDRESS;
  let fromBlock = BigInt(t.env.HEDERA_ESCROW_FROM_BLOCK ?? 0);
  if (escrow) {
    console.log(`escrow already recorded: ${escrow}`);
  } else if (!EXECUTE) {
    console.log(`would deploy RecourseEscrowHedera(owner ${deployer}, ${feeBps} bps, fee recipient ${feeRecipient})`);
  } else {
    const d = await deploy(t, "RecourseEscrowHedera", [deployer, feeBps, feeRecipient]);
    escrow = d.address;
    fromBlock = d.block;
    setEnvLines({
      HEDERA_ESCROW_ADDRESS: escrow,
      HEDERA_ESCROW_FROM_BLOCK: String(fromBlock),
      HEDERA_OPERATOR_ID: acct.account,
      ESCROW_FEE_RECIPIENT: feeRecipient,
    });
  }

  // 2. Association, then the assertion: nothing is recorded as usable unless every payout can land.
  if (escrow) {
    for (const token of allowed) {
      const now = await t.canReceive(escrow, token);
      // Associate even when auto-association would cover it (D-007): the explicit path is the one the probe proved.
      if (!now.reason.includes("is associated")) {
        console.log(`escrow has no ${token} relationship yet (${now.reason})`);
        if (EXECUTE) await associateEscrow(t, escrow, token);
      }
      const after = EXECUTE ? await waitReceivable(t, escrow, token) : now;
      const fee = await t.canReceive(await t.reader.readContract({ address: escrow, abi: recourseEscrowAbi, functionName: "feeRecipient" }), token);
      console.log(`  escrow receives ${token}: ${after.ok} (${after.reason}); fee recipient: ${fee.ok} (${fee.reason})`);
      if (EXECUTE && (!after.ok || !fee.ok)) throw new Error("ASSERTION FAILED: a payout could get stuck; not recording this deployment as ready");
    }
  }

  // 3. Agents: HBAR for gas (auto-creates their accounts), then USDC grants.
  for (const role of AGENT_ROLES) {
    const a = t.account(role).address;
    const a_acc = await t.mirror.account(a);
    const tb = a_acc ? await t.mirror.hbarBalance(a_acc.account) : null;
    if (tb === null || tb < MIN_AGENT_TINYBARS) {
      console.log(`${role} ${a}: ${hbar(tb)}; ${EXECUTE ? "funding" : "would send"} ${AGENT_HBAR} HBAR`);
      if (EXECUTE) await sendHbar(t, a, AGENT_HBAR);
    } else console.log(`${role} ${a}: ${hbar(tb)} ok`);
  }
  // Explicit USDC association for every account we hold a key for (the deployer is the default fee recipient): Circle's
  // faucet delivers only to explicitly associated accounts, and an explicit relationship never depends on free slots.
  const roles = ["DEPLOYER", ...AGENT_ROLES] as const;
  const ours = new Set(roles.map((r) => getAddress(t.account(r).address)));
  if (!ours.has(getAddress(feeRecipient))) console.log(`fee recipient ${feeRecipient} is not one of our keys: its owner must associate USDC (${await associationOf(t, feeRecipient, t.token)})`);
  for (const role of roles) {
    const state = await associationOf(t, t.account(role).address, t.token);
    if (state === "explicit") console.log(`${role}: USDC explicitly associated`);
    else if (state === "automatic") console.log(`${role}: USDC relationship exists (automatic); a relationship cannot be associated twice`);
    else if (state === "no account") console.log(`${role}: no account yet; ${EXECUTE ? "rerun to associate once funded" : "would associate after funding"}`);
    else {
      console.log(`${role}: no USDC relationship; ${EXECUTE ? "associating" : "would associate (HRC-719 associate())"}`);
      if (EXECUTE) await associateAccount(t, role, t.token);
    }
  }
  for (const [role, grant] of Object.entries(USDC_GRANTS) as [(typeof AGENT_ROLES)[number], bigint][]) {
    const a = t.account(role).address;
    const have = await usdcBalance(t, a);
    if (have >= grant) continue;
    const pool = await usdcBalance(t, deployer);
    if (pool < grant - have) {
      console.log(`${role}: ${usd(have)}; deployer has only ${usd(pool)}, skipping this grant (rerun after the faucet USDC lands)`);
      continue;
    }
    const recv = await waitReceivable(t, a, t.token, true, EXECUTE ? 45_000 : 0);
    console.log(`${role}: ${usd(have)}; ${EXECUTE ? "sending" : "would send"} ${usd(grant - have)} (can receive: ${recv.ok}, ${recv.reason})`);
    if (EXECUTE) {
      if (!recv.ok) throw new Error(`${role} cannot receive USDC: ${recv.reason}`);
      const hash = await t.wallet("DEPLOYER").writeContract({ address: t.token, abi: erc20Abi, functionName: "transfer", args: [a, grant - have] });
      const r = await t.reader.waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error(`USDC grant to ${role} failed: ${link.tx(hash)}`);
      console.log(`  ${link.tx(hash)}`);
    }
  }

  // 4. World config (addresses only) for agents, scorer and dashboard.
  if (escrow && EXECUTE) {
    const worldPath = join(ROOT, ".recourse", "world.testnet.json");
    if (!fromBlock) throw new Error("HEDERA_ESCROW_FROM_BLOCK is empty: set it to the escrow's deploy block");
    const base = t.env.AGENTS_PUBLIC_URL?.replace(/\/$/, "") ?? null;
    const agent = (role: WorldConfig["agents"][number]["role"], key: (typeof AGENT_ROLES)[number], name: string) => ({
      role,
      name,
      address: t.account(key).address,
      endpoint: base && role !== "buyer" ? `${base}/${name}` : null,
      demoAgent: true,
      // keep the ERC-8004 id testnet:register recorded (D-011)
      erc8004Id: readWorld(worldPath)?.agents.find((x) => x.address === t.account(key).address)?.erc8004Id ?? null,
    });
    const world: WorldConfig = {
      mode: "testnet",
      chainId: 296,
      rpcUrl: t.env.HEDERA_RPC_URL,
      explorer: "hashscan-testnet",
      escrow: getAddress(escrow),
      token: t.token,
      tokenSymbol: "USDC",
      tokenDecimals: 6,
      identityRegistry: t.env.ERC8004_IDENTITY_REGISTRY,
      reputationRegistry: t.env.ERC8004_REPUTATION_REGISTRY,
      fromBlock: Number(fromBlock),
      agents: [
        agent("buyer", "BUYER", "buyer"),
        agent("buyer", "BUYER2", "buyer2"),
        agent("diligence", "DILIGENCE", "diligence"),
        agent("prober", "PROBER", "prober"),
        agent("shady", "SHADY", "shady"),
        agent("judge", "JUDGE", "judge"),
      ],
      trustedEvaluators: [t.account("JUDGE").address],
      ignoreFunders: t.env.SCORER_IGNORE_FUNDERS,
      hcsTopic: t.env.HCS_TOPIC_ID ?? null,
      hcsDecisionsTopic: t.env.HCS_DECISIONS_TOPIC_ID ?? null,
      writtenAt: new Date().toISOString(),
    };
    mkdirSync(join(ROOT, ".recourse"), { recursive: true });
    writeFileSync(worldPath, JSON.stringify(world, null, 2));
    console.log(`\nwrote .recourse/world.testnet.json; escrow ${link.contract(escrow)}`);
  }
}

main().catch((e: unknown) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
