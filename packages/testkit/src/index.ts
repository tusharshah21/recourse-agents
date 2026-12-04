// LOCAL CHAINS ONLY. Spawns anvil and deploys the contracts with anvil's public test mnemonic (no secrets).
// Testnet code must never import this package.
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import {
  mockIdentityRegistryAbi,
  mockReputationRegistryAbi,
  recourseEscrowAbi,
  testUsdAbi,
} from "@recourse/shared";
import { loadArtifact } from "@recourse/shared/artifacts";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  defineChain,
  getAddress,
  http,
  parseEther,
  type Abi,
  type Address,
  type Chain,
  type Hex,
  type LocalAccount,
  type PublicClient,
  type TestClient,
  type Transport,
  type WalletClient,
  nonceManager,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";

/** anvil's well-known public test mnemonic. Local chains only. */
export const ANVIL_MNEMONIC = "test test test test test test test test test test test junk";

export const ROLES = [
  "deployer", // also the protocol fee recipient, as on testnet (PE-D-029)
  "buyer",
  "diligence",
  "prober",
  "shady",
  "judge",
  "otherBuyer",
  "thirdBuyer",
  "outsideBuyer",
] as const;
export type Role = (typeof ROLES)[number];

type Wallet = WalletClient<Transport, Chain, LocalAccount>;

export interface LocalWorld {
  rpcUrl: string;
  chain: Chain;
  reader: PublicClient<Transport, Chain>;
  test: TestClient;
  accounts: Record<Role, LocalAccount>;
  wallet(role: Role | LocalAccount): Wallet;
  escrow: Address;
  token: Address;
  identity: Address;
  reputation: Address;
  deployBlock: bigint;
  /** Extra funded accounts from the same mnemonic (Sybil reviewers, wash wallets). */
  extraAccount(index: number): LocalAccount;
  /** The deployer transfers test tokens, the way a faucet first-funds a wallet on testnet (PE-D-030). */
  fund(to: Address, amount: bigint): Promise<void>;
  travel(seconds: number): Promise<void>;
  stop(): Promise<void>;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as { port: number }).port;
      srv.close(() => resolve(port));
    });
  });
}

export async function startAnvil(): Promise<{ rpcUrl: string; chain: Chain; stop(): Promise<void> }> {
  const port = await freePort();
  const proc: ChildProcess = spawn("anvil", ["--port", String(port), "--accounts", "60", "--silent"], { stdio: "ignore" });
  const rpcUrl = `http://127.0.0.1:${port}`;
  const chain = defineChain({
    id: 31337,
    name: "anvil",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  });
  const reader = createPublicClient({ chain, transport: http(rpcUrl) });
  for (let i = 0; ; i++) {
    try {
      await reader.getChainId();
      break;
    } catch {
      if (i > 100) throw new Error("anvil did not start (is Foundry installed and on PATH?)");
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const stop = () =>
    new Promise<void>((resolve) => {
      if (proc.exitCode !== null) return resolve();
      proc.once("exit", () => resolve());
      proc.kill("SIGTERM");
    });
  return { rpcUrl, chain, stop };
}

export async function startLocalWorld(opts: { feeBps?: number } = {}): Promise<LocalWorld> {
  const anvil = await startAnvil();
  const { rpcUrl, chain } = anvil;
  const transport = http(rpcUrl);
  const reader = createPublicClient({ chain, transport });
  const test = createTestClient({ chain, transport, mode: "anvil" });
  const accounts = {} as Record<Role, LocalAccount>;
  ROLES.forEach((role, i) => (accounts[role] = mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: i, nonceManager })));
  const wallet = (who: Role | LocalAccount): Wallet =>
    createWalletClient({ chain, transport, account: typeof who === "string" ? accounts[who] : who });
  const deployer = wallet("deployer");

  async function deploy(name: string, abi: Abi, args: unknown[]): Promise<Address> {
    const { bytecode } = loadArtifact(name);
    const hash = await deployer.deployContract({ abi, bytecode, args });
    const receipt = await reader.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`deploying ${name} failed`);
    return getAddress(receipt.contractAddress);
  }

  const deployBlock = await reader.getBlockNumber({ cacheTime: 0 });
  const me = accounts.deployer.address;
  const token = await deploy("TestUSD", testUsdAbi, [me]);
  const escrow = await deploy("RecourseEscrow", recourseEscrowAbi, [me, opts.feeBps ?? 100, me]);
  const identity = await deploy("MockIdentityRegistry", mockIdentityRegistryAbi, []);
  const reputation = await deploy("MockReputationRegistry", mockReputationRegistryAbi, [identity]);

  const send = async (hash: Hex) => {
    const r = await reader.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`tx ${hash} reverted`);
  };
  await send(await deployer.writeContract({ address: token, abi: testUsdAbi, functionName: "mint", args: [me, 10n ** 15n] }));

  return {
    rpcUrl,
    chain,
    reader,
    test,
    accounts,
    wallet,
    escrow,
    token,
    identity,
    reputation,
    deployBlock,
    extraAccount: (index) => mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: ROLES.length + index, nonceManager }),
    async fund(to, amount) {
      await send(await deployer.writeContract({ address: token, abi: testUsdAbi, functionName: "transfer", args: [to, amount] }));
    },
    async travel(seconds) {
      await test.increaseTime({ seconds });
      await test.mine({ blocks: 1 });
    },
    stop: () => anvil.stop(),
  };
}

/** Gas money for accounts beyond the ones anvil pre-funds. */
export async function fundEth(world: LocalWorld, to: Address, ether = "1"): Promise<void> {
  const hash = await world.wallet("deployer").sendTransaction({ to, value: parseEther(ether) });
  await world.reader.waitForTransactionReceipt({ hash });
}
