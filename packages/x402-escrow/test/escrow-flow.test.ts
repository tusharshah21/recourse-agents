import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recourseEscrowAbi, silentLogger, StaticDirectory, type ProberCheck } from "@recourse/shared";
import { startLocalWorld, type LocalWorld } from "@recourse/testkit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { erc20Abi, keccak256, type Address, type LocalAccount } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  BuyerClient,
  claimMessage,
  createPaywall,
  encodeHeader,
  FileDeliveryStore,
  MemoryIntentStore,
  PAYMENT_HEADER,
  serve,
  Status,
  readJob,
  type FirewallPolicy,
  type Paywall,
  type PaidRoute,
  type ReceivabilityCheck,
  type Reader,
} from "../src";

let world: LocalWorld;
const PRICE = 10_000n;

beforeAll(async () => {
  world = await startLocalWorld();
  for (const role of ["buyer", "otherBuyer"] as const) await world.fund(world.accounts[role].address, 5_000_000n);
}, 60_000);
afterAll(async () => world?.stop());

const reader = (): Reader => world.reader;
const balance = (a: Address) => world.reader.readContract({ address: world.token, abi: erc20Abi, functionName: "balanceOf", args: [a] });

function probeBody(target: string): ProberCheck {
  return {
    schema: "prober-check/v1",
    target,
    address: target as Address,
    endpoint: null,
    live: true,
    latencyMs: 3,
    quote: null,
    payeeMatches: null,
    priceSane: null,
    notes: [],
    checkedAt: 1_800_000_000,
  };
}

interface Seller {
  url: string;
  calls: () => number;
  swap(opts?: SellerOpts): void;
  close(): Promise<void>;
}
interface SellerOpts {
  fail?: boolean;
  store?: FileDeliveryStore;
  canReceive?: ReceivabilityCheck;
  slowMs?: number;
}

/** A prober-like seller on a real HTTP server; `swap` replaces the paywall in place to simulate a restart. */
async function startSeller(opts: SellerOpts = {}): Promise<Seller> {
  let calls = 0;
  let paywall: Paywall;
  const srv = await serve(0, [{ prefix: "/prober", handler: (req, res, p, q) => paywall.handle(req, res, p, q) }]);
  const build = (o: SellerOpts) => {
    const route: PaidRoute = {
      path: "/check/:target",
      schema: "prober-check/v1",
      description: "liveness check",
      price: () => PRICE,
      minPrice: PRICE,
      handle: async ({ params }) => {
        calls++;
        if (o.slowMs) await new Promise((r) => setTimeout(r, o.slowMs));
        if (o.fail) throw new Error("upstream down");
        return probeBody(params.target!);
      },
    };
    paywall = createPaywall(
      {
        publicUrl: `${srv.url}/prober`,
        chainId: world.chain.id,
        escrow: world.escrow,
        token: world.token,
        evaluator: world.accounts.judge.address,
        wallet: world.wallet("prober"),
        reader: reader(),
        deadlineSeconds: 600,
        reviewWindowSeconds: 120,
        deliveries: o.store ?? new FileDeliveryStore(mkdtempSync(join(tmpdir(), "deliveries-"))),
        canReceive: o.canReceive,
        log: silentLogger,
      },
      [route],
    );
  };
  build(opts);
  return { url: `${srv.url}/prober`, calls: () => calls, swap: (o = {}) => build(o), close: () => srv.close() };
}

const policy = (): FirewallPolicy => ({
  mode: "local",
  chainId: world.chain.id,
  escrow: world.escrow,
  perCallCap: 1_000_000n,
  dailyCap: 5_000_000n,
  tokenAllowlist: [world.token],
  evaluatorAllowlist: [world.accounts.judge.address],
  minReviewWindowSeconds: 90,
  maxDeadlineSeconds: 3600,
  minGroundedScore: 40,
  quoteMedianMultiplier: 5,
});

function buyerFor(seller: Seller, over: Partial<ConstructorParameters<typeof BuyerClient>[0]> = {}, who: "buyer" | "otherBuyer" = "buyer") {
  return new BuyerClient({
    wallet: world.wallet(who),
    reader: reader(),
    policy: policy(),
    intents: new MemoryIntentStore(),
    directory: new StaticDirectory([
      { name: "prober.local", address: world.accounts.prober.address, endpoint: seller.url },
      { name: "judge.local", address: world.accounts.judge.address, endpoint: null },
    ]),
    scoreOf: () => Promise.resolve({ score: 50, label: "insufficient evidence" }),
    log: silentLogger,
    retryDelaysMs: [0, 20, 40],
    ...over,
  });
}

const target = () => privateKeyToAccount(generatePrivateKey()).address;

async function claimHeader(account: LocalAccount, jobId: `0x${string}`) {
  const auth = await account.signMessage({ message: claimMessage(jobId) });
  return encodeHeader({ x402Version: 1, scheme: "escrow", chainId: world.chain.id, jobId, auth });
}

describe("escrow payments on anvil", () => {
  it("quotes, funds, delivers, verifies and releases with the fee", async () => {
    const seller = await startSeller();
    const before = { prober: await balance(world.accounts.prober.address), fee: await balance(world.accounts.deployer.address) };
    const res = await buyerFor(seller).buy(`${seller.url}/check/${target()}`, "prober.local");
    expect(res.status, res.reason).toBe("released");
    expect(res.level1?.verdict).toBe("pass");
    expect((await balance(world.accounts.prober.address)) - before.prober).toBe(9_900n);
    expect((await balance(world.accounts.deployer.address)) - before.fee).toBe(100n);
    expect(seller.calls()).toBe(1);
    await seller.close();
  });

  it("one wallet buying twice at once funds both jobs (its approves do not overwrite each other)", async () => {
    const seller = await startSeller();
    const buyer = buyerFor(seller);
    const [a, b] = await Promise.all([buyer.buy(`${seller.url}/check/${target()}`, "prober.local"), buyer.buy(`${seller.url}/check/${target()}`, "prober.local")]);
    expect([a.status, b.status], `${a.reason ?? ""} ${b.reason ?? ""}`).toEqual(["released", "released"]);
    expect(a.intent?.jobId).not.toBe(b.intent?.jobId);
    expect(seller.calls()).toBe(2);
    await seller.close();
  });

  it("a retried purchase finds its own job and never pays twice", async () => {
    const seller = await startSeller();
    let failPaid = true;
    const flaky: typeof fetch = (input, init) => {
      const paidRequest = new Headers(init?.headers).has(PAYMENT_HEADER);
      if (paidRequest && failPaid) return Promise.reject(new Error("connection reset"));
      return fetch(input, init);
    };
    const buyer = buyerFor(seller, { fetch: flaky });
    const start = await balance(world.accounts.buyer.address);
    const first = await buyer.buy(`${seller.url}/check/${target()}`, "prober.local");
    expect(first.status).toBe("awaiting-refund");
    failPaid = false;
    const again = await buyer.resume(first.intent!);
    const third = await buyer.resume(first.intent!);
    expect(again.status).toBe("released");
    expect(third.status).toBe("released");
    expect(start - (await balance(world.accounts.buyer.address))).toBe(PRICE);
    const created = await world.reader.getContractEvents({ address: world.escrow, abi: recourseEscrowAbi, eventName: "JobCreated", args: { jobId: first.intent!.jobId }, fromBlock: 0n });
    expect(created).toHaveLength(1);
    expect(seller.calls()).toBe(1);
    await seller.close();
  });

  it("concurrent paid requests for one job do the work once and serve the same bytes", async () => {
    const seller = await startSeller({ slowMs: 150 });
    const buyer = buyerFor(seller, { fetch: (i, init) => (new Headers(init?.headers).has(PAYMENT_HEADER) ? Promise.reject(new Error("offline")) : fetch(i, init)) });
    const res = await buyer.buy(`${seller.url}/check/${target()}`, "prober.local");
    const header = await claimHeader(world.accounts.buyer, res.intent!.jobId);
    const [a, b] = await Promise.all([0, 1].map(() => fetch(res.intent!.url, { headers: { [PAYMENT_HEADER]: header } })));
    expect(a!.status).toBe(200);
    expect(b!.status).toBe(200);
    expect(Buffer.from(await a!.arrayBuffer()).equals(Buffer.from(await b!.arrayBuffer()))).toBe(true);
    expect(seller.calls()).toBe(1);
    await seller.close();
  });

  it("serves only the job's buyer or verifier", async () => {
    const seller = await startSeller();
    const buyer = buyerFor(seller);
    const res = await buyer.buy(`${seller.url}/check/${target()}`, "prober.local");
    const url = res.intent!.url;
    const stranger = privateKeyToAccount(generatePrivateKey());
    expect((await fetch(url)).status).toBe(402);
    expect((await fetch(url, { headers: { [PAYMENT_HEADER]: "garbage" } })).status).toBe(400);
    expect((await fetch(url, { headers: { [PAYMENT_HEADER]: await claimHeader(stranger, res.intent!.jobId) } })).status).toBe(403);
    expect((await fetch(url, { headers: { [PAYMENT_HEADER]: await claimHeader(world.accounts.judge, res.intent!.jobId) } })).status).toBe(200);
    await seller.close();
  });

  it("after a restart, serves the stored body instead of redoing the work", async () => {
    const store = new FileDeliveryStore(mkdtempSync(join(tmpdir(), "deliveries-")));
    const seller = await startSeller({ store });
    let offline = true;
    const buyer = buyerFor(seller, { fetch: (i, init) => (offline && new Headers(init?.headers).has(PAYMENT_HEADER) ? Promise.reject(new Error("offline")) : fetch(i, init)) });
    const first = await buyer.buy(`${seller.url}/check/${target()}`, "prober.local");
    const jobId = first.intent!.jobId;
    // The seller stored the body and died before committing it onchain.
    const bytes = Buffer.from(JSON.stringify(probeBody(first.intent!.requirement.spec.params.target!)));
    await store.put({ jobId, resource: first.intent!.url, bodyBase64: bytes.toString("base64"), responseHash: keccak256(bytes), createdAt: Date.now() });
    seller.swap({ store }); // fresh process: no remembered quotes
    offline = false;
    const res = await buyer.resume(first.intent!);
    expect(res.status, res.reason).toBe("released");
    expect(seller.calls()).toBe(0);
    expect((await readJob(reader(), world.escrow, jobId)).responseHash).toBe(keccak256(bytes));
    await seller.close();
  });

  it("after a restart that forgot the quote, rebuilds the terms from the funded job", async () => {
    const seller = await startSeller();
    let offline = true;
    const buyer = buyerFor(seller, { fetch: (i, init) => (offline && new Headers(init?.headers).has(PAYMENT_HEADER) ? Promise.reject(new Error("offline")) : fetch(i, init)) });
    const first = await buyer.buy(`${seller.url}/check/${target()}`, "prober.local");
    seller.swap();
    offline = false;
    expect((await buyer.resume(first.intent!)).status).toBe("released");
    await seller.close();
  });

  it("when the seller cannot do the work, nothing is delivered and the buyer takes everything back after the deadline", async () => {
    const seller = await startSeller({ fail: true });
    const buyer = buyerFor(seller);
    const start = await balance(world.accounts.buyer.address);
    const res = await buyer.buy(`${seller.url}/check/${target()}`, "prober.local");
    expect(res.status).toBe("awaiting-refund");
    expect(await buyer.refundIfDue(res.intent!)).toBe(false);
    await world.travel(601);
    expect(await buyer.refundIfDue(res.intent!)).toBe(true);
    expect(await balance(world.accounts.buyer.address)).toBe(start);
    expect((await readJob(reader(), world.escrow, res.intent!.jobId)).status).toBe(Status.Refunded);
    await seller.close();
  });

  it("a seller that cannot receive the token answers 503 with no terms and never works (PE-D-032)", async () => {
    const seller = await startSeller({ canReceive: () => Promise.resolve({ ok: false, reason: "not associated with 0.0.429274" }) });
    const r = await fetch(`${seller.url}/check/${target()}`);
    expect(r.status).toBe(503);
    const body = (await r.json()) as Record<string, unknown>;
    expect(body.accepts).toBeUndefined();
    expect(String(body.reason)).toMatch(/not associated/);
    expect(seller.calls()).toBe(0);
    await seller.close();
  });

  it("the buyer checks the payee and the fee recipient before funding and refuses if either cannot receive", async () => {
    const seller = await startSeller();
    const asked: Address[] = [];
    const buyer = buyerFor(seller, {
      canReceive: (a) => {
        asked.push(a);
        return Promise.resolve(a === world.accounts.prober.address ? { ok: false, reason: "no free auto-association slot" } : { ok: true, reason: "associated" });
      },
    });
    const start = await balance(world.accounts.buyer.address);
    const res = await buyer.buy(`${seller.url}/check/${target()}`, "prober.local");
    expect(res.status).toBe("refused");
    expect(res.decision?.refusedBy).toContain("payee-can-receive");
    expect(asked).toContain(world.accounts.deployer.address); // the fee recipient was checked too
    expect(await balance(world.accounts.buyer.address)).toBe(start);
    expect(seller.calls()).toBe(0);
    await seller.close();
  });

  it("refuses a seller below the minimum grounded score before any money moves", async () => {
    const seller = await startSeller();
    const buyer = buyerFor(seller, { scoreOf: () => Promise.resolve({ score: 27.7, label: "low" }) }, "otherBuyer");
    const start = await balance(world.accounts.otherBuyer.address);
    const res = await buyer.buy(`${seller.url}/check/${target()}`, "prober.local");
    expect(res.status).toBe("refused");
    expect(res.decision?.refusedBy).toEqual(["min-grounded-score"]);
    expect(await balance(world.accounts.otherBuyer.address)).toBe(start);
    await seller.close();
  });

  it("a job paid for one resource cannot be spent on another (409)", async () => {
    const seller = await startSeller();
    const buyer = buyerFor(seller);
    const res = await buyer.buy(`${seller.url}/check/${target()}`, "prober.local");
    const other = `${seller.url}/check/${target()}`;
    const r = await fetch(other, { headers: { [PAYMENT_HEADER]: await claimHeader(world.accounts.buyer, res.intent!.jobId) } });
    expect(r.status).toBe(409);
    await seller.close();
  });
});
