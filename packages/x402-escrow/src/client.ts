import { randomUUID } from "node:crypto";
import { checkResponse, recourseEscrowAbi, type Directory, type Level1Verdict, type Logger } from "@recourse/shared";
import { erc20Abi, getAddress, keccak256, recoverMessageAddress, stringToBytes, type Address, type Hex } from "viem";
import { confirm, escrowWrite, jobIdFor, readJob, Status, STATUS_NAME, type Reader, type Wallet } from "./escrow";
import { evaluateFirewall, type FirewallDecision, type FirewallPolicy } from "./firewall";
import type { Receivability, ReceivabilityCheck } from "./receivability";
import { hashSpec } from "./spec";
import { spentSince, type IntentStore, type PurchaseIntent } from "./stores";
import {
  claimMessage,
  decodeHeader,
  deliveryMessage,
  encodeHeader,
  escrowRequirement,
  PAYMENT_HEADER,
  PAYMENT_RESPONSE_HEADER,
  paymentRequired,
  paymentResponse,
  X402_VERSION,
  type EscrowRequirement,
  type PaymentResponse,
} from "./wire";

export interface BuyerConfig {
  wallet: Wallet;
  reader: Reader;
  policy: FirewallPolicy;
  intents: IntentStore;
  directory: Directory;
  /** Seller's grounded score for the firewall; null when unknown (fails closed). */
  scoreOf(seller: Address): Promise<{ score: number; label: string } | null>;
  medianPriceOf?(seller: Address): Promise<bigint | null>;
  canReceive?: ReceivabilityCheck;
  log: Logger;
  fetch?: typeof fetch;
  /** Back-off for the paid request on network errors and 5xx other than 503. */
  retryDelaysMs?: number[];
}

export interface PurchaseResult {
  status: PurchaseIntent["status"] | "refused" | "unavailable";
  decision?: FirewallDecision;
  intent?: PurchaseIntent;
  body?: Uint8Array;
  level1?: Level1Verdict;
  verdict?: unknown;
  reason?: string;
}

type Quote = { kind: "terms"; requirement: EscrowRequirement } | { kind: "unavailable"; reason: string };
type Fetched =
  | { kind: "body"; bytes: Uint8Array; settlement: PaymentResponse | null }
  | { kind: "unavailable"; reason: string }
  | { kind: "failed"; status: number; reason: string };

const DAY_MS = 24 * 60 * 60 * 1000;
/** The funding step in progress per buyer address (see BuyerClient.fund). */
const funding = new Map<string, Promise<unknown>>();

export class BuyerClient {
  private readonly fetch: typeof fetch;
  private readonly delays: number[];

  constructor(private readonly cfg: BuyerConfig) {
    this.fetch = cfg.fetch ?? globalThis.fetch;
    this.delays = cfg.retryDelaysMs ?? [0, 500, 1000, 2000, 4000];
  }

  get address(): Address {
    return this.cfg.wallet.account.address;
  }

  /** One purchase decision: quote, firewall, fund (once), collect, verify, settle. */
  async buy(url: string, sellerName: string): Promise<PurchaseResult> {
    const quote = await this.quote(url);
    if (quote.kind === "unavailable") return { status: "unavailable", reason: quote.reason };
    const requirement = quote.requirement;
    const decision = await this.decide(url, sellerName, requirement);
    this.cfg.log.info("firewall decision", {
      url,
      seller: requirement.seller,
      amount: requirement.amount,
      allowed: decision.allowed,
      refusedBy: decision.refusedBy,
      checks: decision.checks,
    });
    if (!decision.allowed) return { status: "refused", decision, reason: `refused by ${decision.refusedBy.join(", ")}` };

    const id = randomUUID();
    const nonce = keccak256(stringToBytes(id));
    const now = Date.now();
    const intent: PurchaseIntent = {
      id,
      createdAt: now,
      updatedAt: now,
      buyer: this.address,
      url,
      requirement,
      nonce,
      jobId: jobIdFor(this.address, nonce),
      status: "pending",
    };
    await this.cfg.intents.put(intent); // persisted before any money moves (PE-D-005)
    return { ...(await this.resume(intent)), decision };
  }

  /** Continue an intent from wherever it stopped. Safe to call any number of times: it never pays twice. */
  async resume(intent: PurchaseIntent): Promise<PurchaseResult> {
    await this.fund(intent);
    const fetched = await this.collect(intent);
    if (fetched.kind !== "body") {
      await this.save(intent, { status: "awaiting-refund", note: fetched.reason });
      this.cfg.log.warn("no delivery; refund after the deadline", { jobId: intent.jobId, reason: fetched.reason });
      return { status: "awaiting-refund", intent, reason: fetched.reason };
    }
    return this.settle(intent, fetched.bytes, fetched.settlement);
  }

  async quote(url: string): Promise<Quote> {
    const res = await this.fetch(url);
    if (res.status === 503) return { kind: "unavailable", reason: await reasonOf(res) };
    if (res.status !== 402) throw new Error(`expected 402 from ${url}, got ${res.status}`);
    const body = paymentRequired.parse(await res.json());
    const offers = body.accepts.map((a) => escrowRequirement.safeParse(a)).filter((p) => p.success).map((p) => p.data);
    const requirement = offers.find((o) => o.chainId === this.cfg.policy.chainId);
    if (!requirement) throw new Error(`no escrow terms for chain ${this.cfg.policy.chainId} at ${url}`);
    const s = requirement.spec;
    const consistent =
      hashSpec(s) === requirement.specHash &&
      s.seller === requirement.seller &&
      s.token === requirement.token &&
      s.amount === requirement.amount &&
      s.resource === requirement.resource;
    if (!consistent) throw new Error(`terms at ${url} do not match their own spec hash`);
    return { kind: "terms", requirement };
  }

  private async decide(url: string, sellerName: string, r: EscrowRequirement): Promise<FirewallDecision> {
    const record = await this.cfg.directory.resolve(sellerName);
    const [grounded, medianPrice, spentToday, receivability] = await Promise.all([
      this.cfg.scoreOf(r.seller).catch(() => null),
      this.cfg.medianPriceOf ? this.cfg.medianPriceOf(r.seller).catch(() => null) : Promise.resolve(null),
      spentSince(this.cfg.intents, Date.now() - DAY_MS),
      this.receivability(r),
    ]);
    return evaluateFirewall(this.cfg.policy, {
      url,
      requirement: r,
      buyer: this.address,
      expectedPayee: record?.address ?? null,
      spentToday,
      grounded,
      medianPrice,
      ...receivability,
    });
  }

  /** Hedera: the seller and (when a fee is charged) the fee recipient must be able to receive the token. */
  private async receivability(r: EscrowRequirement) {
    const check = this.cfg.canReceive;
    if (!check) return {};
    const safe = (a: Address): Promise<Receivability> =>
      check(a, r.token).catch((e: unknown) => ({ ok: false, reason: `lookup failed: ${(e as Error).message}` }));
    const [feeBps, feeRecipient] = await Promise.all([
      this.cfg.reader.readContract({ address: r.escrow, abi: recourseEscrowAbi, functionName: "feeBps" }),
      this.cfg.reader.readContract({ address: r.escrow, abi: recourseEscrowAbi, functionName: "feeRecipient" }),
    ]);
    return {
      payeeReceivable: await safe(r.seller),
      feeRecipientReceivable: feeBps > 0 ? await safe(feeRecipient) : null,
    };
  }

  /**
   * Fund the intent's job unless the chain already has it (the retry case). One wallet funds one job at a time:
   * approve sets the allowance rather than adding to it, so two purchases funding at once would leave the second
   * createJob short. ponytail: per process; two processes sharing a key would still race (we never do that).
   */
  private fund(intent: PurchaseIntent): Promise<void> {
    const key = this.address.toLowerCase();
    const run = (funding.get(key) ?? Promise.resolve()).then(() => this.fundNow(intent));
    funding.set(key, run.catch(() => undefined));
    return run;
  }

  private async fundNow(intent: PurchaseIntent): Promise<void> {
    const r = intent.requirement;
    const existing = await readJob(this.cfg.reader, r.escrow, intent.jobId);
    if (existing.status !== Status.None) {
      if (intent.status === "pending") await this.save(intent, { status: "funded" });
      return;
    }
    const amount = BigInt(r.amount);
    const { wallet, reader } = this.cfg;
    const allowance = await reader.readContract({
      address: r.token,
      abi: erc20Abi,
      functionName: "allowance",
      args: [this.address, r.escrow],
    });
    if (allowance < amount) {
      const approveTx = await wallet.writeContract({ address: r.token, abi: erc20Abi, functionName: "approve", args: [r.escrow, amount] });
      await confirm(reader, approveTx, "approve");
    }
    const deadline = (await reader.getBlock()).timestamp + BigInt(r.deadlineSeconds);
    const tx = await wallet.writeContract({
      address: r.escrow,
      abi: recourseEscrowAbi,
      functionName: "createJob",
      args: [r.seller, r.token, amount, r.specHash, deadline, r.reviewWindowSeconds, r.evaluator, intent.nonce],
    });
    await confirm(reader, tx, "createJob");
    await this.save(intent, { status: "funded", createTx: tx });
    this.cfg.log.info("funded", { jobId: intent.jobId, amount: r.amount, seller: r.seller, tx });
  }

  private async collect(intent: PurchaseIntent): Promise<Fetched> {
    const auth = await this.cfg.wallet.account.signMessage({ message: claimMessage(intent.jobId) });
    const header = encodeHeader({ x402Version: X402_VERSION, scheme: "escrow", chainId: intent.requirement.chainId, jobId: intent.jobId, txHash: intent.createTx, auth });
    let last = "no attempt";
    for (const delay of this.delays) {
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
      let res: Response;
      try {
        res = await this.fetch(intent.url, { headers: { [PAYMENT_HEADER]: header } });
      } catch (e) {
        last = `network error: ${(e as Error).message}`;
        continue;
      }
      if (res.status === 200) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        const raw = res.headers.get(PAYMENT_RESPONSE_HEADER);
        let settlement: PaymentResponse | null;
        try {
          settlement = raw ? decodeHeader(raw, paymentResponse) : null;
        } catch {
          settlement = null;
        }
        return { kind: "body", bytes, settlement };
      }
      if (res.status === 503) return { kind: "unavailable", reason: await reasonOf(res) };
      if (res.status >= 500) {
        last = `seller answered ${res.status}`;
        continue;
      }
      return { kind: "failed", status: res.status, reason: await reasonOf(res) };
    }
    return { kind: "failed", status: 0, reason: last };
  }

  private async settle(intent: PurchaseIntent, bytes: Uint8Array, settlement: PaymentResponse | null): Promise<PurchaseResult> {
    const r = intent.requirement;
    const job = await readJob(this.cfg.reader, r.escrow, intent.jobId);
    const hash = keccak256(bytes);
    if (job.status === Status.Released || job.status === Status.Refunded) {
      const status = job.status === Status.Released ? "released" : "refunded";
      await this.save(intent, { status });
      return { status, intent, body: bytes };
    }
    if (job.status === Status.Delivered && job.responseHash === hash) {
      const level1 = checkResponse(r.spec, bytes);
      if (level1.verdict === "pass") {
        const receipt = await escrowWrite(this.cfg.wallet, this.cfg.reader, r.escrow, { functionName: "release", args: [intent.jobId] });
        await this.save(intent, { status: "released", settleTx: receipt.transactionHash });
        this.cfg.log.info("released", { jobId: intent.jobId, tx: receipt.transactionHash });
        return { status: "released", intent, body: bytes, level1 };
      }
      if (level1.verdict === "inconclusive") {
        await this.save(intent, { status: "delivered", note: level1.reasons.join("; ") });
        return { status: "delivered", intent, body: bytes, level1 };
      }
      this.cfg.log.warn("delivery failed Level 1; disputing", { jobId: intent.jobId, reasons: level1.reasons });
      return { ...(await this.dispute(intent, bytes, settlement)), body: bytes, level1 };
    }
    this.cfg.log.warn("body does not match the onchain commitment; disputing", { jobId: intent.jobId, status: STATUS_NAME[job.status] });
    return { ...(await this.dispute(intent, bytes, settlement)), body: bytes };
  }

  /** Send the delivery to the job's verifier, then read what it did onchain. */
  private async dispute(intent: PurchaseIntent, bytes: Uint8Array, settlement: PaymentResponse | null): Promise<PurchaseResult> {
    const r = intent.requirement;
    const verifier = await this.cfg.directory.byAddress(r.evaluator);
    if (!verifier?.endpoint) {
      await this.save(intent, { status: "disputed", note: "verifier has no registered endpoint" });
      return { status: "disputed", intent, reason: "verifier has no registered endpoint" };
    }
    const signedBySeller = settlement ? await sellerSigned(intent.jobId, settlement, r.seller) : false;
    const payload = JSON.stringify({
      jobId: intent.jobId,
      spec: r.spec,
      bodyBase64: Buffer.from(bytes).toString("base64"),
      settlement: signedBySeller ? settlement : null,
    });
    let verdict: unknown = null;
    for (const delay of this.delays) {
      if (delay > 0) await new Promise((res) => setTimeout(res, delay));
      try {
        const res = await this.fetch(`${verifier.endpoint}/verify`, { method: "POST", headers: { "content-type": "application/json" }, body: payload });
        if (res.status >= 500) continue;
        verdict = await res.json();
        break;
      } catch {
        continue;
      }
    }
    const job = await readJob(this.cfg.reader, r.escrow, intent.jobId);
    const status = job.status === Status.Refunded ? "refunded" : job.status === Status.Released ? "released" : "disputed";
    await this.save(intent, { status });
    this.cfg.log.info("dispute result", { jobId: intent.jobId, status, verdict });
    return { status, intent, verdict };
  }

  /** Take the money back when the seller never delivered and the deadline has passed. */
  async refundIfDue(intent: PurchaseIntent): Promise<boolean> {
    const r = intent.requirement;
    const job = await readJob(this.cfg.reader, r.escrow, intent.jobId);
    if (job.status !== Status.Funded) return false;
    if ((await this.cfg.reader.getBlock()).timestamp <= job.deadline) return false;
    const receipt = await escrowWrite(this.cfg.wallet, this.cfg.reader, r.escrow, { functionName: "claimRefund", args: [intent.jobId] });
    await this.save(intent, { status: "refunded", settleTx: receipt.transactionHash });
    this.cfg.log.info("refund claimed", { jobId: intent.jobId, tx: receipt.transactionHash });
    return true;
  }

  private async save(intent: PurchaseIntent, patch: Partial<PurchaseIntent>): Promise<void> {
    Object.assign(intent, patch, { updatedAt: Date.now() });
    await this.cfg.intents.put(intent);
  }
}

async function sellerSigned(jobId: Hex, s: PaymentResponse, seller: Address): Promise<boolean> {
  try {
    const signer = await recoverMessageAddress({ message: deliveryMessage(jobId, s.responseHash), signature: s.signature });
    return signer === getAddress(seller) && s.jobId === jobId.toLowerCase();
  } catch {
    return false;
  }
}

async function reasonOf(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as { error?: string; reason?: string };
    return [j.error, j.reason].filter(Boolean).join(": ") || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}
