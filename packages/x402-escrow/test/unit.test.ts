import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getAddress, type Address } from "viem";
import {
  canonicalJson,
  decodeHeader,
  encodeHeader,
  evaluateFirewall,
  FileIntentStore,
  UpstashIntentStore,
  hashSpec,
  paymentHeader,
  spentSince,
  type EscrowRequirement,
  type FirewallContext,
  type FirewallPolicy,
  type PurchaseIntent,
  type ServiceSpec,
} from "../src";

const A = (n: number): Address => getAddress(`0x${n.toString(16).padStart(40, "0")}`);
const ESCROW = A(1), TOKEN = A(2), SELLER = A(3), JUDGE = A(4), BUYER = A(5);
const URL_ = "https://agents.example/prober/check/0x0000000000000000000000000000000000000009";

const spec: ServiceSpec = {
  method: "GET",
  resource: URL_,
  schema: "prober-check/v1",
  params: { target: "0x0000000000000000000000000000000000000009" },
  seller: SELLER,
  token: TOKEN,
  amount: "10000",
};

function requirement(over: Partial<EscrowRequirement> = {}): EscrowRequirement {
  return {
    scheme: "escrow",
    network: "eip155:296",
    chainId: 296,
    escrow: ESCROW,
    token: TOKEN,
    amount: "10000",
    seller: SELLER,
    evaluator: JUDGE,
    deadlineSeconds: 600,
    reviewWindowSeconds: 300,
    resource: URL_,
    description: "probe",
    mimeType: "application/json",
    spec,
    specHash: hashSpec(spec),
    ...over,
  };
}

const policy: FirewallPolicy = {
  mode: "testnet",
  chainId: 296,
  escrow: ESCROW,
  perCallCap: 500_000n,
  dailyCap: 5_000_000n,
  tokenAllowlist: [TOKEN],
  evaluatorAllowlist: [JUDGE],
  minReviewWindowSeconds: 90,
  maxDeadlineSeconds: 3600,
  minGroundedScore: 40,
  quoteMedianMultiplier: 5,
};

function ctx(over: Partial<FirewallContext> = {}): FirewallContext {
  return {
    url: URL_,
    requirement: requirement(),
    buyer: BUYER,
    expectedPayee: SELLER,
    spentToday: 0n,
    grounded: { score: 55, label: "low" },
    medianPrice: 10_000n,
    ...over,
  };
}

describe("spec hash", () => {
  it("is independent of key order and address case", () => {
    const shuffled = { amount: "10000", token: TOKEN.toLowerCase(), seller: SELLER.toLowerCase(), params: spec.params, schema: spec.schema, resource: URL_, method: "GET" } as unknown as ServiceSpec;
    expect(hashSpec(shuffled)).toBe(hashSpec(spec));
  });

  it("changes with the price, the payee or the resource", () => {
    const base = hashSpec(spec);
    expect(hashSpec({ ...spec, amount: "10001" })).not.toBe(base);
    expect(hashSpec({ ...spec, seller: A(99) })).not.toBe(base);
    expect(hashSpec({ ...spec, resource: URL_ + "x" })).not.toBe(base);
  });

  it("canonical JSON sorts nested keys", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [3, { f: 1, e: 0 }] } })).toBe('{"a":{"c":[3,{"e":0,"f":1}],"d":2},"b":1}');
  });
});

describe("wire", () => {
  it("round-trips X-PAYMENT and rejects garbage", () => {
    const h = { x402Version: 1, scheme: "escrow", chainId: 296, jobId: `0x${"ab".repeat(32)}`, auth: `0x${"11".repeat(65)}` };
    expect(decodeHeader(encodeHeader(h), paymentHeader).jobId).toBe(h.jobId);
    expect(() => decodeHeader("not base64 json", paymentHeader)).toThrow();
    expect(() => decodeHeader(encodeHeader({ ...h, auth: "0x12" }), paymentHeader)).toThrow();
  });
});

describe("firewall", () => {
  it("allows a sane quote", () => {
    const d = evaluateFirewall(policy, ctx());
    expect(d.refusedBy).toEqual([]);
    expect(d.allowed).toBe(true);
  });

  const cases: [string, Partial<FirewallContext>, Partial<FirewallPolicy>?][] = [
    ["chain", { requirement: requirement({ chainId: 1 }) }],
    ["escrow-contract", { requirement: requirement({ escrow: A(77) }) }],
    ["resource-matches-url", { url: URL_ + "/other" }],
    ["https", { url: URL_.replace("https", "http"), requirement: requirement({ resource: URL_.replace("https", "http"), spec: { ...spec, resource: URL_.replace("https", "http") } }) }],
    ["token-allowlist", { requirement: requirement({ token: A(66) }) }],
    ["per-call-cap", { requirement: requirement({ amount: "500001" }), medianPrice: null }],
    ["daily-cap", { spentToday: 4_995_000n }],
    ["payee-pinned", { expectedPayee: A(55) }],
    ["payee-pinned", { expectedPayee: null }],
    ["evaluator-allowlist", { requirement: requirement({ evaluator: A(44) }) }],
    ["evaluator-independent", { requirement: requirement({ evaluator: SELLER }) }, { evaluatorAllowlist: [SELLER] }],
    ["review-window", { requirement: requirement({ reviewWindowSeconds: 60 }) }],
    ["deadline", { requirement: requirement({ deadlineSeconds: 7200 }) }],
    ["min-grounded-score", { grounded: { score: 27.7, label: "low" } }],
    ["min-grounded-score", { grounded: null }],
    ["quote-sanity", { medianPrice: 1000n }],
    ["payee-can-receive", { payeeReceivable: { ok: false, reason: "not associated" } }],
    ["fee-recipient-can-receive", { feeRecipientReceivable: { ok: false, reason: "not associated" } }],
  ];
  it.each(cases)("refuses on %s", (name, over, pol) => {
    const d = evaluateFirewall({ ...policy, ...pol }, ctx(over));
    expect(d.allowed).toBe(false);
    expect(d.refusedBy).toContain(name);
  });

  it("relaxes only the https check, and says so, for a local-agent testnet run (Q20)", () => {
    const http = URL_.replace("https", "http");
    const d = evaluateFirewall({ ...policy, allowInsecureHttp: true }, ctx({ url: http, requirement: requirement({ resource: http, spec: { ...spec, resource: http } }) }));
    expect(d.allowed).toBe(true);
    expect(d.checks.find((c) => c.name === "https")?.detail).toMatch(/Q20/);
  });
});

describe("intent store", () => {
  it("persists atomically and counts only money that stayed spent", async () => {
    const store = new FileIntentStore(mkdtempSync(join(tmpdir(), "intents-")));
    const base = { buyer: BUYER, url: URL_, requirement: requirement(), nonce: `0x${"00".repeat(32)}`, jobId: `0x${"01".repeat(32)}` } as const;
    const mk = (id: string, status: PurchaseIntent["status"], createdAt = Date.now()): PurchaseIntent => ({ ...base, id, status, createdAt, updatedAt: createdAt });
    await store.put(mk("a", "released"));
    await store.put(mk("b", "refunded"));
    await store.put(mk("c", "pending"));
    await store.put(mk("d", "funded", Date.now() - 2 * 86_400_000));
    expect(await spentSince(store, Date.now() - 86_400_000)).toBe(10_000n);
    expect((await store.get("a"))?.status).toBe("released");
    await expect(store.put(mk("../escape", "funded"))).rejects.toThrow(/unsafe/);
  });

  it("works the same over Upstash REST and surfaces backend errors (D-008)", async () => {
    const hashes = new Map<string, Map<string, string>>();
    const seen: string[] = [];
    const fake = ((_url: string, init: RequestInit) => {
      seen.push(String((init.headers as Record<string, string>).authorization));
      const [cmd, hash, key, value] = JSON.parse(init.body as string) as string[];
      const h = hashes.get(hash!) ?? new Map<string, string>();
      hashes.set(hash!, h);
      const result = cmd === "HSET" ? (h.set(key!, value!), 1) : cmd === "HGET" ? (h.get(key!) ?? null) : [...h.values()];
      return Promise.resolve(new Response(JSON.stringify({ result })));
    }) as typeof fetch;
    const store = new UpstashIntentStore({ url: "https://kv.example", token: "t0k", fetchImpl: fake }, "diligence:intents");
    const base = { buyer: BUYER, url: URL_, requirement: requirement(), nonce: `0x${"00".repeat(32)}`, jobId: `0x${"01".repeat(32)}` } as const;
    const mk = (id: string, status: PurchaseIntent["status"], createdAt = Date.now()): PurchaseIntent => ({ ...base, id, status, createdAt, updatedAt: createdAt });
    await store.put(mk("a", "released"));
    await store.put(mk("b", "refunded"));
    await store.put(mk("d", "funded", Date.now() - 2 * 86_400_000));
    expect(await spentSince(store, Date.now() - 86_400_000)).toBe(10_000n);
    expect((await store.get("a"))?.status).toBe("released");
    expect(await store.get("missing")).toBeNull();
    expect(seen.every((h) => h === "Bearer t0k")).toBe(true);
    const failing = new UpstashIntentStore({ url: "https://kv.example", token: "t", fetchImpl: () => Promise.resolve(new Response("{}", { status: 503 })) }, "x");
    await expect(failing.put(mk("z", "funded"))).rejects.toThrow(/upstash HSET x failed: 503/);
  });
});
