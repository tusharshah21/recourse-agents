import type { IncomingMessage, ServerResponse } from "node:http";
import { caip2, type Logger } from "@recourse/shared";
import { getAddress, keccak256, recoverMessageAddress, type Address, type Hex } from "viem";
import { escrowWrite, readJob, Status, type Job, type Reader, type Wallet } from "./escrow";
import { matchPath, sendBytes, sendJson, type Handler } from "./http";
import type { Receivability, ReceivabilityCheck } from "./receivability";
import { hashSpec, serviceSpec, type ServiceSpec } from "./spec";
import type { DeliveryRecord, DeliveryStore } from "./stores";
import {
  claimMessage,
  decodeHeader,
  deliveryMessage,
  encodeHeader,
  PAYMENT_HEADER,
  PAYMENT_RESPONSE_HEADER,
  paymentHeader,
  X402_VERSION,
  type EscrowRequirement,
} from "./wire";

export interface PaidContext {
  params: Record<string, string>;
  jobId: Hex;
  buyer: Address;
  spec: ServiceSpec;
}

export interface PaidRoute {
  path: string; // "/report/:agent"
  schema: string;
  description: string;
  price(params: Record<string, string>): bigint | Promise<bigint>;
  /** Lowest price the route ever quotes: lets a restarted seller accept a job it no longer remembers quoting. */
  minPrice: bigint;
  handle(ctx: PaidContext): Promise<unknown>;
}

export interface PaywallConfig {
  publicUrl: string; // this agent's base URL including its mount prefix, no trailing slash
  chainId: number;
  escrow: Address;
  token: Address;
  evaluator: Address;
  wallet: Wallet;
  reader: Reader;
  deadlineSeconds: number;
  reviewWindowSeconds: number;
  deliveries: DeliveryStore;
  /** Hedera: refuse to quote a token this seller cannot receive (PE-D-032). Unset on local chains. */
  canReceive?: ReceivabilityCheck;
  /** Return a reason to answer 503 instead of quoting (balance floor, overload). */
  refuseWork?: () => Promise<string | null>;
  log: Logger;
}

/** Seconds of deadline a job must have left before the seller starts work it could not deliver in time. */
const DEADLINE_MARGIN = 15n;
const RECHECK_NEGATIVE_MS = 60_000;

type TermsCheck = { ok: true; spec: ServiceSpec } | { ok: false; status: number; error: string };

export interface Paywall {
  handle: Handler;
  checkReceivable(): Promise<Receivability>;
}

export function createPaywall(config: PaywallConfig, routes: PaidRoute[]): Paywall {
  // Compare addresses in one form only.
  const cfg = { ...config, escrow: getAddress(config.escrow), token: getAddress(config.token), evaluator: getAddress(config.evaluator) };
  const me = getAddress(cfg.wallet.account.address);
  const quotes = new Map<Hex, ServiceSpec>();
  const inflight = new Map<Hex, Promise<DeliveryRecord>>();
  let receivable: { at: number; result: Receivability } | null = null;

  async function checkReceivable(): Promise<Receivability> {
    if (!cfg.canReceive) return { ok: true, reason: "no association needed on this chain" };
    if (receivable && (receivable.result.ok || Date.now() - receivable.at < RECHECK_NEGATIVE_MS)) {
      return receivable.result;
    }
    const result = await cfg.canReceive(me, cfg.token);
    receivable = { at: Date.now(), result };
    if (!result.ok) cfg.log.warn("seller cannot receive the payment token; refusing work", { reason: result.reason });
    return result;
  }

  async function chainNow(): Promise<bigint> {
    return (await cfg.reader.getBlock()).timestamp;
  }

  function specFor(route: PaidRoute, params: Record<string, string>, resource: string, amount: bigint) {
    return serviceSpec.parse({
      method: "GET",
      resource,
      schema: route.schema,
      params,
      seller: me,
      token: cfg.token,
      amount: amount.toString(),
    });
  }

  async function quote(res: ServerResponse, route: PaidRoute, params: Record<string, string>, resource: string, error = "payment required") {
    const refusal = await cfg.refuseWork?.();
    if (refusal) return sendJson(res, 503, { error: "not-taking-work", reason: refusal });
    const spec = specFor(route, params, resource, await route.price(params));
    const specHash = hashSpec(spec);
    quotes.set(specHash, spec);
    const requirement: EscrowRequirement = {
      scheme: "escrow",
      network: caip2(cfg.chainId),
      chainId: cfg.chainId,
      escrow: cfg.escrow,
      token: cfg.token,
      amount: spec.amount,
      seller: me,
      evaluator: cfg.evaluator,
      deadlineSeconds: cfg.deadlineSeconds,
      reviewWindowSeconds: cfg.reviewWindowSeconds,
      resource,
      description: route.description,
      mimeType: "application/json",
      spec,
      specHash,
    };
    sendJson(res, 402, { x402Version: X402_VERSION, error, accepts: [requirement] });
  }

  function checkTerms(job: Job, route: PaidRoute, params: Record<string, string>, resource: string): TermsCheck {
    if (getAddress(job.token) !== cfg.token) return { ok: false, status: 402, error: "job pays in a different token" };
    if (getAddress(job.evaluator) !== cfg.evaluator) return { ok: false, status: 402, error: "job names a different evaluator" };
    if (job.reviewWindow !== cfg.reviewWindowSeconds) return { ok: false, status: 402, error: "job has a different review window" };
    const quoted = quotes.get(job.specHash);
    if (quoted) {
      if (quoted.resource !== resource) return { ok: false, status: 409, error: "job was paid for a different resource" };
      if (BigInt(quoted.amount) !== job.amount) return { ok: false, status: 402, error: "job amount differs from the quote" };
      return { ok: true, spec: quoted };
    }
    // Quote forgotten (restart): rebuild it from the funded amount; the hash must still match (PE-D-026).
    if (job.amount < route.minPrice) return { ok: false, status: 402, error: "job amount is below this route's price" };
    const rebuilt = specFor(route, params, resource, job.amount);
    if (hashSpec(rebuilt) !== job.specHash) return { ok: false, status: 402, error: "job does not match the terms for this resource" };
    return { ok: true, spec: rebuilt };
  }

  async function serveDelivery(res: ServerResponse, rec: DeliveryRecord) {
    const signature = await cfg.wallet.account.signMessage({ message: deliveryMessage(rec.jobId, rec.responseHash) });
    const settlement = {
      jobId: rec.jobId,
      deliveryTx: rec.deliveryTx ?? `0x${"0".repeat(64)}`,
      responseHash: rec.responseHash,
      signature,
    };
    sendBytes(res, 200, Buffer.from(rec.bodyBase64, "base64"), { [PAYMENT_RESPONSE_HEADER]: encodeHeader(settlement) });
  }

  async function work(route: PaidRoute, spec: ServiceSpec, jobId: Hex, buyer: Address, resource: string): Promise<DeliveryRecord> {
    // A body stored before a crash is the one we deliver; the work is never redone (PE-D-026).
    let rec = await cfg.deliveries.get(jobId);
    if (!rec) {
      const body = await route.handle({ params: spec.params, jobId, buyer, spec });
      const bytes = Buffer.from(JSON.stringify(body));
      rec = { jobId, resource, bodyBase64: bytes.toString("base64"), responseHash: keccak256(bytes), createdAt: Date.now() };
      await cfg.deliveries.put(rec); // stored before the commitment goes onchain
    }
    const job = await readJob(cfg.reader, cfg.escrow, jobId);
    if (job.status === Status.Funded) {
      const receipt = await escrowWrite(cfg.wallet, cfg.reader, cfg.escrow, {
        functionName: "submitDelivery",
        args: [jobId, rec.responseHash],
      });
      rec = { ...rec, deliveryTx: receipt.transactionHash };
      await cfg.deliveries.put(rec);
      cfg.log.info("delivered", { jobId, responseHash: rec.responseHash, tx: receipt.transactionHash });
    } else if (job.responseHash !== rec.responseHash) {
      throw new Error(`job ${jobId} committed a different response than the stored one`);
    }
    return rec;
  }

  const handle: Handler = async (req: IncomingMessage, res: ServerResponse, path: string) => {
    // Free index: what this seller sells and on which terms (the prober and outside buyers read it).
    if (path === "/" && req.method === "GET") {
      sendJson(res, 200, {
        seller: me,
        chainId: cfg.chainId,
        escrow: cfg.escrow,
        token: cfg.token,
        evaluator: cfg.evaluator,
        routes: routes.map((r) => ({ path: r.path, schema: r.schema, description: r.description, minPrice: r.minPrice.toString() })),
      });
      return true;
    }
    for (const route of routes) {
      const params = matchPath(route.path, path);
      if (!params) continue;
      if (req.method !== "GET") {
        sendJson(res, 405, { error: "method not allowed" });
        return true;
      }
      const resource = cfg.publicUrl + path;
      const canReceive = await checkReceivable();
      if (!canReceive.ok) {
        sendJson(res, 503, { error: "seller-cannot-receive", reason: canReceive.reason });
        return true;
      }
      const raw = req.headers[PAYMENT_HEADER];
      if (typeof raw !== "string") {
        await quote(res, route, params, resource);
        return true;
      }
      await paid(res, route, params, resource, raw);
      return true;
    }
    return false;
  };

  async function paid(res: ServerResponse, route: PaidRoute, params: Record<string, string>, resource: string, raw: string) {
    let payment;
    try {
      payment = decodeHeader(raw, paymentHeader);
    } catch (e) {
      return sendJson(res, 400, { error: "malformed X-PAYMENT", detail: (e as Error).message });
    }
    if (payment.chainId !== cfg.chainId) return quote(res, route, params, resource, "payment is for another chain");
    const job = await readJob(cfg.reader, cfg.escrow, payment.jobId);
    if (job.status === Status.None) return quote(res, route, params, resource, "no funded job with this id");

    let signer: Address;
    try {
      signer = await recoverMessageAddress({ message: claimMessage(payment.jobId), signature: payment.auth });
    } catch {
      return sendJson(res, 401, { error: "claim signature does not verify" });
    }
    if (signer !== getAddress(job.buyer) && signer !== getAddress(job.evaluator)) {
      return sendJson(res, 403, { error: "only the job's buyer or its verifier may read the response" });
    }
    if (getAddress(job.seller) !== me) return quote(res, route, params, resource, "job pays a different seller");

    if (job.status !== Status.Funded) {
      const stored = await cfg.deliveries.get(payment.jobId);
      if (stored && stored.resource !== resource) return sendJson(res, 409, { error: "job was paid for a different resource" });
      if (stored) return serveDelivery(res, stored);
      if (job.status === Status.Delivered) return sendJson(res, 410, { error: "delivered, but this instance no longer has the body" });
      return sendJson(res, 402, { error: "job is already settled" });
    }

    const terms = checkTerms(job, route, params, resource);
    if (!terms.ok) return terms.status === 409 ? sendJson(res, 409, { error: terms.error }) : quote(res, route, params, resource, terms.error);
    if (job.deadline - (await chainNow()) < DEADLINE_MARGIN) {
      return sendJson(res, 402, { error: "job deadline is too close to deliver; claim the refund after it" });
    }

    let pending = inflight.get(payment.jobId);
    if (!pending) {
      pending = work(route, terms.spec, payment.jobId, getAddress(job.buyer), resource);
      inflight.set(payment.jobId, pending);
    }
    let rec: DeliveryRecord;
    try {
      rec = await pending;
    } catch (e) {
      cfg.log.error("work failed; not delivering", { jobId: payment.jobId, error: (e as Error).message });
      return sendJson(res, 503, { error: "not-taking-work", reason: "the work failed; claim the refund after the deadline" });
    } finally {
      inflight.delete(payment.jobId);
    }
    return serveDelivery(res, rec);
  }

  return { handle, checkReceivable };
}
