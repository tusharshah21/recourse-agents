import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recourseEscrowAbi, silentLogger, StaticDirectory, type AgentRecord } from "@recourse/shared";
import { startLocalWorld, type LocalWorld } from "@recourse/testkit";
import {
  BuyerClient,
  claimMessage,
  createPaywall,
  decodeHeader,
  deliveryMessage,
  encodeHeader,
  escrowRequirement,
  FileDeliveryStore,
  MemoryIntentStore,
  PAYMENT_HEADER,
  PAYMENT_RESPONSE_HEADER,
  paymentResponse,
  readJob,
  serve,
  Status,
  X402_VERSION,
  type ServiceSpec,
} from "@recourse/x402-escrow";
import { erc20Abi, keccak256, stringToBytes, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createJudge, type VerifyResult } from "../src";

let world: LocalWorld;
let sellerUrl: string;
let closeSeller: () => Promise<void>;
const servers: { close(): Promise<void> }[] = [];
const PRICE = 10_000n;

beforeAll(async () => {
  world = await startLocalWorld();
  await world.fund(world.accounts.buyer.address, 5_000_000n);
  const deliveries = new FileDeliveryStore(mkdtempSync(join(tmpdir(), "judge-")));
  const srv = await serve(0, [{ prefix: "/prober", handler: (...a) => paywall.handle(...a) }]);
  sellerUrl = `${srv.url}/prober`;
  closeSeller = () => srv.close();
  const paywall = createPaywall(
    {
      publicUrl: sellerUrl,
      chainId: world.chain.id,
      escrow: world.escrow,
      token: world.token,
      evaluator: world.accounts.judge.address,
      wallet: world.wallet("prober"),
      reader: world.reader,
      deadlineSeconds: 600,
      reviewWindowSeconds: 300,
      deliveries,
      log: silentLogger,
    },
    [
      {
        path: "/check/:target",
        schema: "prober-check/v1",
        description: "liveness",
        price: () => PRICE,
        minPrice: PRICE,
        // "junk" targets get a body that fails the published schema.
        handle: ({ params }) =>
          Promise.resolve(
            params.target!.startsWith("junk")
              ? { schema: "prober-check/v1", target: params.target, nonsense: true }
              : { schema: "prober-check/v1", target: params.target, address: params.target, endpoint: null, live: true, latencyMs: 1, quote: null, payeeMatches: null, priceSane: null, notes: [], checkedAt: 1_800_000_000 },
          ),
      },
    ],
  );
}, 60_000);
afterAll(async () => {
  for (const s of servers) await s.close();
  await closeSeller?.();
  await world?.stop();
});

async function startJudge(records: AgentRecord[], delays = [0, 20, 40]) {
  const judge = createJudge({
    wallet: world.wallet("judge"),
    reader: world.reader,
    escrow: world.escrow,
    directory: new StaticDirectory(records),
    allowLocal: true,
    retryDelaysMs: delays,
    log: silentLogger,
  });
  const srv = await serve(0, [{ prefix: "/judge", handler: judge.handle }]);
  servers.push(srv);
  return `${srv.url}/judge`;
}
const sellerRecord = (): AgentRecord => ({ name: "prober.local", address: world.accounts.prober.address, endpoint: sellerUrl });
const fresh = () => privateKeyToAccount(generatePrivateKey()).address;

/** Fund a job by hand and collect the delivery, leaving it Delivered (no release). */
async function deliveredJob(target: string) {
  const url = `${sellerUrl}/check/${target}`;
  const quote = (await (await fetch(url)).json()) as { accepts: unknown[] };
  const r = escrowRequirement.parse(quote.accepts[0]);
  const buyer = world.wallet("buyer");
  await world.reader.waitForTransactionReceipt({
    hash: await buyer.writeContract({ address: world.token, abi: erc20Abi, functionName: "approve", args: [world.escrow, PRICE] }),
  });
  const nonce = keccak256(stringToBytes(`${target}:${Math.random()}`));
  const deadline = (await world.reader.getBlock()).timestamp + 600n;
  await world.reader.waitForTransactionReceipt({
    hash: await buyer.writeContract({
      address: world.escrow,
      abi: recourseEscrowAbi,
      functionName: "createJob",
      args: [r.seller, r.token, PRICE, r.specHash, deadline, r.reviewWindowSeconds, r.evaluator, nonce],
    }),
  });
  const jobId = await world.reader.readContract({ address: world.escrow, abi: recourseEscrowAbi, functionName: "jobIdFor", args: [buyer.account.address, nonce] });
  const auth = await buyer.account.signMessage({ message: claimMessage(jobId) });
  const res = await fetch(url, { headers: { [PAYMENT_HEADER]: encodeHeader({ x402Version: X402_VERSION, scheme: "escrow", chainId: world.chain.id, jobId, auth }) } });
  expect(res.status).toBe(200);
  const settlement = decodeHeader(res.headers.get(PAYMENT_RESPONSE_HEADER)!, paymentResponse);
  return { jobId, spec: r.spec, body: new Uint8Array(await res.arrayBuffer()), settlement };
}

async function verify(judgeUrl: string, jobId: Hex, spec: ServiceSpec, body: Uint8Array, settlement: unknown = null) {
  const res = await fetch(`${judgeUrl}/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId, spec, bodyBase64: Buffer.from(body).toString("base64"), settlement }),
  });
  return { status: res.status, json: (await res.json()) as VerifyResult & { error?: string } };
}
const statusOf = async (jobId: Hex) => (await readJob(world.reader, world.escrow, jobId)).status;

describe("judge (Level 1 verifier)", () => {
  it("a buyer's dispute over a junk delivery ends in a rejection and a refund", async () => {
    const judgeUrl = await startJudge([sellerRecord()]);
    const buyer = new BuyerClient({
      wallet: world.wallet("buyer"),
      reader: world.reader,
      policy: {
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
      },
      intents: new MemoryIntentStore(),
      directory: new StaticDirectory([sellerRecord(), { name: "judge.local", address: world.accounts.judge.address, endpoint: judgeUrl }]),
      scoreOf: () => Promise.resolve({ score: 50, label: "insufficient evidence" }),
      log: silentLogger,
      retryDelaysMs: [0, 20],
    });
    const before = await world.reader.readContract({ address: world.token, abi: erc20Abi, functionName: "balanceOf", args: [world.accounts.buyer.address] });
    const r = await buyer.buy(`${sellerUrl}/check/junk-1`, "prober.local");
    expect(r.status).toBe("refunded");
    expect((r.verdict as VerifyResult).verdict).toBe("fail");
    expect((r.verdict as VerifyResult).evidence).toBe("presented");
    const after = await world.reader.readContract({ address: world.token, abi: erc20Abi, functionName: "balanceOf", args: [world.accounts.buyer.address] });
    expect(after).toBe(before);
    const stats = (await (await fetch(`${judgeUrl}/stats`)).json()) as { rejected: number; rejectRate: number };
    expect(stats.rejected).toBe(1);
    expect(stats.rejectRate).toBe(1);
  });

  it("a made-up body cannot force a rejection: the judge fetches the committed body and releases", async () => {
    const judgeUrl = await startJudge([sellerRecord()]);
    const job = await deliveredJob(fresh());
    const fake = stringToBytes(JSON.stringify({ schema: "prober-check/v1", nonsense: true }));
    const { json } = await verify(judgeUrl, job.jobId, job.spec, fake);
    expect(json).toMatchObject({ verdict: "pass", evidence: "fetched", action: "released" });
    expect(await statusOf(job.jobId)).toBe(Status.Released);
  });

  it("a seller-signed body that differs from the commitment is a fail", async () => {
    const judgeUrl = await startJudge([sellerRecord()]);
    const job = await deliveredJob(fresh());
    const served = stringToBytes('{"something":"else"}');
    const signature = await world.accounts.prober.signMessage({ message: deliveryMessage(job.jobId, keccak256(served)) });
    const { json } = await verify(judgeUrl, job.jobId, job.spec, served, { ...job.settlement, responseHash: keccak256(served), signature });
    expect(json).toMatchObject({ verdict: "fail", evidence: "seller-signed", action: "rejected" });
    expect(await statusOf(job.jobId)).toBe(Status.Refunded);
  });

  it("a committed body that passes Level 1 is released", async () => {
    const judgeUrl = await startJudge([sellerRecord()]);
    const job = await deliveredJob(fresh());
    const { json } = await verify(judgeUrl, job.jobId, job.spec, job.body);
    expect(json).toMatchObject({ verdict: "pass", evidence: "presented", action: "released" });
  });

  it("evidence that does not belong to the job is a 400, not a verdict", async () => {
    const judgeUrl = await startJudge([sellerRecord()]);
    const job = await deliveredJob(fresh());
    const { status, json } = await verify(judgeUrl, job.jobId, { ...job.spec, amount: "1" }, job.body);
    expect(status).toBe(400);
    expect(json.error).toMatch(/spec does not match/);
    expect(await statusOf(job.jobId)).toBe(Status.Delivered);
  });

  it("no registered endpoint, or an unreachable seller, is a logged inconclusive and no action", async () => {
    const job = await deliveredJob(fresh());
    const junk = stringToBytes("{}");
    const noEndpoint = await startJudge([{ ...sellerRecord(), endpoint: null }]);
    expect((await verify(noEndpoint, job.jobId, job.spec, junk)).json).toMatchObject({ verdict: "inconclusive", reasons: ["no-registered-endpoint", world.accounts.prober.address] });
    const unreachable = await startJudge([{ ...sellerRecord(), endpoint: "http://127.0.0.1:1/prober" }]);
    const { json } = await verify(unreachable, job.jobId, job.spec, junk);
    expect(json).toMatchObject({ verdict: "inconclusive", action: "none", attempts: 3 });
    expect(json.reasons[0]).toBe("seller-unreachable");
    const stats = (await (await fetch(`${unreachable}/stats`)).json()) as { inconclusive: unknown[] };
    expect(stats.inconclusive).toHaveLength(1);
    expect(await statusOf(job.jobId)).toBe(Status.Delivered);
  });

  it("refuses a job it is not the evaluator of", async () => {
    const judgeUrl = await startJudge([sellerRecord()]);
    const other = createJudge({ wallet: world.wallet("otherBuyer"), reader: world.reader, escrow: world.escrow, directory: new StaticDirectory([]), allowLocal: true, log: silentLogger });
    const srv = await serve(0, [{ prefix: "", handler: other.handle }]);
    servers.push(srv);
    const job = await deliveredJob(fresh());
    expect((await verify(srv.url, job.jobId, job.spec, job.body)).status).toBe(400);
    expect((await verify(judgeUrl, job.jobId, job.spec, job.body)).json.verdict).toBe("pass");
  });
});

