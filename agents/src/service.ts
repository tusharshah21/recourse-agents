// One HTTP service for every agent (Q19): /diligence, /prober, /shady, /judge on one port, one data directory.
import { join } from "node:path";
import type { Directory, Logger } from "@recourse/shared";
import {
  BuyerClient,
  createPaywall,
  FileDeliveryStore,
  FileIntentStore,
  MemoryDeliveryStore,
  MemoryIntentStore,
  sendJson,
  serve,
  UpstashDeliveryStore,
  UpstashIntentStore,
  type Upstash,
  type FirewallPolicy,
  type Handler,
  type PaidRoute,
  type Reader,
  type ReceivabilityCheck,
  type Wallet,
} from "@recourse/x402-escrow";
import type { Scorer } from "@recourse/scorer";
import type { Address } from "viem";
import { createDiligence } from "./diligence";
import { createJudge } from "./judge";
import { proberRoute } from "./prober";
import { shadyRoute } from "./shady";
import { ucpManifest, type UcpInput } from "./ucp";

export interface AgentsConfig {
  port: number;
  /** Public base URL (https on testnet). Defaults to the local server's URL. */
  publicUrl?: string;
  chainId: number;
  reader: Reader;
  escrow: Address;
  token: Address;
  wallets: { diligence: Wallet; prober: Wallet; shady: Wallet; judge: Wallet };
  directory: Directory;
  scorer: Scorer;
  /** File stores under this directory (a persistent disk when hosted, PE-D-026); memory when unset. */
  dataDir?: string;
  /** Upstash Redis instead of files, for a free host with no disk (D-008). Wins over dataDir. */
  kv?: Upstash;
  canReceive?: ReceivabilityCheck;
  allowLocal: boolean;
  prices: { diligence: bigint; prober: bigint; shady: bigint };
  maxSanePrice: bigint;
  balanceFloor: bigint;
  diligencePolicy: FirewallPolicy;
  judgeRetryDelaysMs?: number[];
  /** For the UCP-style /.well-known/ucp document: the token's symbol and each agent's ENS name and ERC-8004 id. */
  tokenSymbol?: string;
  identities?: UcpInput["identities"];
  log: Logger;
}

export const AGENT_NAMES = ["diligence", "prober", "shady", "judge"] as const;
export const SELLER_TERMS = { deadlineSeconds: 600, reviewWindowSeconds: 300 };

export async function startAgents(c: AgentsConfig) {
  const handlers: Partial<Record<(typeof AGENT_NAMES)[number], Handler>> = {};
  const wellKnown: Handler = (req, res, path) => {
    if (req.method !== "GET" || path !== "/ucp") return Promise.resolve(false);
    const manifest = ucpManifest({
      base: (c.publicUrl ?? srv.url).replace(/\/$/, ""),
      chainId: c.chainId,
      escrow: c.escrow,
      token: c.token,
      tokenSymbol: c.tokenSymbol ?? "USDC",
      evaluator: c.wallets.judge.account.address,
      prices: c.prices,
      identities: c.identities ?? {},
    });
    sendJson(res, 200, manifest, { "access-control-allow-origin": "*" });
    return Promise.resolve(true);
  };
  const srv = await serve(
    c.port,
    [...AGENT_NAMES.map((name) => ({ prefix: `/${name}`, handler: (...a: Parameters<Handler>) => handlers[name]!(...a) })), { prefix: "/.well-known", handler: wellKnown }],
    (err) => c.log.error("unhandled", { error: (err as Error).message }),
    { stores: c.kv ? "upstash" : c.dataDir ? "files" : "memory" },
  );
  const base = (c.publicUrl ?? srv.url).replace(/\/$/, "");
  const deliveries = (name: string) =>
    c.kv ? new UpstashDeliveryStore(c.kv, `${name}:deliveries`) : c.dataDir ? new FileDeliveryStore(join(c.dataDir, name, "deliveries")) : new MemoryDeliveryStore();
  const judgeAddress = c.wallets.judge.account.address;

  const seller = (name: string, wallet: Wallet, routes: PaidRoute[], refuseWork?: () => Promise<string | null>) =>
    createPaywall(
      {
        publicUrl: `${base}/${name}`,
        chainId: c.chainId,
        escrow: c.escrow,
        token: c.token,
        evaluator: judgeAddress,
        wallet,
        reader: c.reader,
        ...SELLER_TERMS,
        deliveries: deliveries(name),
        canReceive: c.canReceive,
        refuseWork,
        log: c.log.child(name),
      },
      routes,
    );

  const diligenceBuyer = new BuyerClient({
    wallet: c.wallets.diligence,
    reader: c.reader,
    policy: c.diligencePolicy,
    intents: c.kv
      ? new UpstashIntentStore(c.kv, "diligence:intents")
      : c.dataDir
        ? new FileIntentStore(join(c.dataDir, "diligence", "intents"))
        : new MemoryIntentStore(),
    directory: c.directory,
    scoreOf: (a) => c.scorer.scoreOf(a),
    medianPriceOf: (a) => c.scorer.medianPriceOf(a),
    canReceive: c.canReceive,
    log: c.log.child("diligence/buyer"),
  });
  const diligence = createDiligence({
    directory: c.directory,
    scorer: c.scorer,
    buyer: diligenceBuyer,
    proberName: "prober",
    basePrice: c.prices.diligence,
    balanceFloor: c.balanceFloor,
    reader: c.reader,
    token: c.token,
    log: c.log.child("diligence"),
  });
  const diligencePaywall = seller("diligence", c.wallets.diligence, [diligence.route], diligence.refuseWork);
  handlers.diligence = async (...a) => (await diligence.preview(...a)) || diligencePaywall.handle(...a);
  handlers.prober = seller("prober", c.wallets.prober, [
    proberRoute({ directory: c.directory, chainId: c.chainId, price: c.prices.prober, maxSanePrice: c.maxSanePrice, allowLocal: c.allowLocal }),
  ]).handle;
  handlers.shady = seller("shady", c.wallets.shady, [shadyRoute(c.prices.shady)]).handle;
  handlers.judge = createJudge({
    wallet: c.wallets.judge,
    reader: c.reader,
    escrow: c.escrow,
    directory: c.directory,
    allowLocal: c.allowLocal,
    retryDelaysMs: c.judgeRetryDelaysMs,
    log: c.log.child("judge"),
  }).handle;

  const endpoints = Object.fromEntries(AGENT_NAMES.map((n) => [n, `${base}/${n}`])) as Record<(typeof AGENT_NAMES)[number], string>;
  c.log.info("agents listening", { url: srv.url, endpoints });
  return { url: srv.url, endpoints, diligenceBuyer, close: () => srv.close() };
}
