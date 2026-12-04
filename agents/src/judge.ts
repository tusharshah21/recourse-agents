// The neutral verifier and escrow evaluator (PE-D-004). Level 1 deterministic checks (PE-D-019, PE-D-025), outbound
// fetches only to the seller's registered endpoint through safeFetch (PE-D-028).
import { checkResponse, type Directory, type Logger } from "@recourse/shared";
import {
  claimMessage,
  deliveryMessage,
  encodeHeader,
  escrowWrite,
  hashSpec,
  PAYMENT_HEADER,
  paymentResponse,
  readJob,
  readBody,
  sendJson,
  serviceSpec,
  Status,
  STATUS_NAME,
  X402_VERSION,
  type Handler,
  type Job,
  type Reader,
  type ServiceSpec,
  type Wallet,
} from "@recourse/x402-escrow";
import { getAddress, keccak256, recoverMessageAddress, stringToBytes, type Address, type Hex } from "viem";
import { z } from "zod";
import { BlockedError, safeFetch } from "./safe-fetch";

export interface JudgeConfig {
  wallet: Wallet;
  reader: Reader;
  escrow: Address;
  directory: Directory;
  /** Local chains: allow http and private addresses when re-fetching from a seller. */
  allowLocal: boolean;
  /** Re-fetch schedule (PE-D-025): 0, 1, 2, 4, 8, 15 s. */
  retryDelaysMs?: number[];
  log: Logger;
}

export type Verdict = "pass" | "fail" | "inconclusive";
export interface VerifyResult {
  jobId: Hex;
  verdict: Verdict;
  reasons: string[];
  evidence: "presented" | "seller-signed" | "fetched" | "none";
  action: "released" | "rejected" | "none";
  tx?: Hex;
  attempts?: number;
}

const request = z.object({
  jobId: z.string().regex(/^0x[0-9a-fA-F]{64}$/).transform((v) => v.toLowerCase() as Hex),
  spec: serviceSpec,
  bodyBase64: z.string().max(400_000),
  settlement: paymentResponse.nullable(),
});

/** Evidence that does not belong to the job: an error, not a verdict (PE-D-025). */
class BadRequest extends Error {}

const STOP_BEFORE_WINDOW_END = 10n;
const KEEP = 50;

export function createJudge(cfg: JudgeConfig) {
  const me = getAddress(cfg.wallet.account.address);
  const delays = cfg.retryDelaysMs ?? [0, 1000, 2000, 4000, 8000, 15000];
  const locks = new Map<Hex, Promise<VerifyResult>>();
  const counts = { pass: 0, fail: 0, inconclusive: 0, released: 0, rejected: 0 };
  const inconclusive: (VerifyResult & { at: string })[] = [];

  const chainNow = async () => (await cfg.reader.getBlock()).timestamp;

  async function verify(jobId: Hex, spec: ServiceSpec, presented: Uint8Array, settlement: z.infer<typeof paymentResponse> | null) {
    const job = await readJob(cfg.reader, cfg.escrow, jobId);
    if (job.status === Status.None) throw new BadRequest("no such job");
    if (getAddress(job.evaluator) !== me) throw new BadRequest("this verifier is not the job's evaluator");
    if (hashSpec(spec) !== job.specHash) throw new BadRequest("spec does not match the funded job");
    if (job.status === Status.Funded) throw new BadRequest("nothing delivered yet");
    if (job.status !== Status.Delivered) return done(jobId, "inconclusive", [`job is already ${STATUS_NAME[job.status]}`], "none");

    const windowEnd = job.deliveredAt + BigInt(job.reviewWindow);
    if ((await chainNow()) >= windowEnd) return done(jobId, "inconclusive", ["window-closed"], "none");

    const hash = keccak256(presented);
    if (hash === job.responseHash) return judge(job, jobId, spec, presented, "presented");
    if (settlement && (await signedBySeller(jobId, hash, settlement, job))) {
      return act(job, jobId, "fail", ["seller signed a response that is not the one it committed onchain"], "seller-signed");
    }
    // Unproven body: never act on it. Fetch the committed body from the seller ourselves and judge that.
    const fetched = await fetchCommitted(job, jobId, spec, windowEnd);
    if (fetched.kind === "inconclusive") return done(jobId, "inconclusive", [fetched.reason, fetched.detail], "none", fetched.attempts);
    if (keccak256(fetched.body) !== job.responseHash) {
      return act(job, jobId, "fail", ["seller serves a response that is not the one it committed onchain"], "fetched");
    }
    return judge(job, jobId, spec, fetched.body, "fetched");
  }

  function judge(job: Job, jobId: Hex, spec: ServiceSpec, body: Uint8Array, evidence: VerifyResult["evidence"]) {
    const l1 = checkResponse(spec, body);
    if (l1.verdict === "inconclusive") return done(jobId, "inconclusive", l1.reasons, "none");
    return act(job, jobId, l1.verdict, l1.reasons, evidence);
  }

  async function act(job: Job, jobId: Hex, verdict: "pass" | "fail", reasons: string[], evidence: VerifyResult["evidence"]): Promise<VerifyResult> {
    const receipt =
      verdict === "pass"
        ? await escrowWrite(cfg.wallet, cfg.reader, cfg.escrow, { functionName: "release", args: [jobId] })
        : await escrowWrite(cfg.wallet, cfg.reader, cfg.escrow, {
            functionName: "reject",
            args: [jobId, keccak256(stringToBytes(JSON.stringify({ jobId, verdict, reasons })))],
          });
    counts[verdict === "pass" ? "released" : "rejected"]++;
    cfg.log.info(verdict === "pass" ? "released" : "rejected", { jobId, seller: job.seller, reasons, evidence, tx: receipt.transactionHash });
    return done(jobId, verdict, reasons, verdict === "pass" ? "released" : "rejected", undefined, evidence, receipt.transactionHash);
  }

  function done(
    jobId: Hex,
    verdict: Verdict,
    reasons: string[],
    action: VerifyResult["action"],
    attempts?: number,
    evidence: VerifyResult["evidence"] = "none",
    tx?: Hex,
  ): VerifyResult {
    counts[verdict]++;
    const r: VerifyResult = { jobId, verdict, reasons, evidence, action, tx, attempts };
    if (verdict === "inconclusive") {
      cfg.log.warn("inconclusive", { jobId, reasons, attempts });
      inconclusive.unshift({ ...r, at: new Date().toISOString() });
      inconclusive.length = Math.min(inconclusive.length, KEEP);
    }
    return r;
  }

  async function signedBySeller(jobId: Hex, hash: Hex, s: z.infer<typeof paymentResponse>, job: Job) {
    if (s.jobId !== jobId || s.responseHash !== hash) return false;
    try {
      return (await recoverMessageAddress({ message: deliveryMessage(jobId, hash), signature: s.signature })) === getAddress(job.seller);
    } catch {
      return false;
    }
  }

  type Fetched = { kind: "body"; body: Uint8Array } | { kind: "inconclusive"; reason: string; detail: string; attempts: number };

  /** The URL comes from the seller's registered endpoint, never from the buyer (PE-D-028). */
  async function fetchCommitted(job: Job, jobId: Hex, spec: ServiceSpec, windowEnd: bigint): Promise<Fetched> {
    const record = await cfg.directory.byAddress(getAddress(job.seller));
    if (!record?.endpoint) return { kind: "inconclusive", reason: "no-registered-endpoint", detail: job.seller, attempts: 0 };
    const endpoint = new URL(record.endpoint);
    const resource = new URL(spec.resource);
    const base = endpoint.pathname.replace(/\/$/, "");
    if (resource.pathname !== base && !resource.pathname.startsWith(`${base}/`)) {
      return { kind: "inconclusive", reason: "resource-not-under-endpoint", detail: spec.resource, attempts: 0 };
    }
    const url = endpoint.origin + resource.pathname + resource.search;
    const auth = await cfg.wallet.account.signMessage({ message: claimMessage(jobId) });
    const header = encodeHeader({ x402Version: X402_VERSION, scheme: "escrow", chainId: cfg.reader.chain.id, jobId, auth });

    const stopAt = Date.now() + Number(windowEnd - (await chainNow()) - STOP_BEFORE_WINDOW_END) * 1000;
    let last = "no attempt";
    let attempts = 0;
    for (const delay of delays) {
      if (Date.now() + delay >= stopAt) return { kind: "inconclusive", reason: "window-closing", detail: last, attempts };
      if (delay) await new Promise((r) => setTimeout(r, delay));
      attempts++;
      try {
        const res = await safeFetch(url, { allowLocal: cfg.allowLocal, headers: { [PAYMENT_HEADER]: header } });
        if (res.status === 200) return { kind: "body", body: res.body };
        last = `seller answered ${res.status}`;
      } catch (e) {
        if (e instanceof BlockedError) return { kind: "inconclusive", reason: "endpoint-blocked", detail: e.message, attempts };
        last = (e as Error).message;
      }
    }
    return { kind: "inconclusive", reason: "seller-unreachable", detail: last, attempts };
  }

  const handle: Handler = async (req, res, path) => {
    if (path === "/" && req.method === "GET") {
      sendJson(res, 200, { role: "verifier", address: me, levels: ["level1"] });
      return true;
    }
    if (path === "/stats" && req.method === "GET") {
      const decided = counts.released + counts.rejected;
      sendJson(res, 200, { address: me, ...counts, rejectRate: decided ? counts.rejected / decided : null, inconclusive });
      return true;
    }
    if (path !== "/verify") return false;
    if (req.method !== "POST") {
      sendJson(res, 405, { error: "method not allowed" });
      return true;
    }
    let input: z.infer<typeof request>;
    try {
      input = request.parse(JSON.parse((await readBody(req, 512 * 1024)).toString("utf8")));
    } catch (e) {
      sendJson(res, 400, { error: "bad request", detail: (e as Error).message.slice(0, 500) });
      return true;
    }
    // One verdict per job at a time: concurrent disputes wait for the first.
    let pending = locks.get(input.jobId);
    if (!pending) {
      pending = verify(input.jobId, input.spec, Buffer.from(input.bodyBase64, "base64"), input.settlement);
      locks.set(input.jobId, pending);
    }
    try {
      sendJson(res, 200, await pending);
    } catch (e) {
      if (e instanceof BadRequest) sendJson(res, 400, { error: e.message });
      else throw e;
    } finally {
      locks.delete(input.jobId);
    }
    return true;
  };

  return { handle, address: me };
}
