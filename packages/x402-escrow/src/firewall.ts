import { getAddress, type Address } from "viem";
import type { Receivability } from "./receivability";
import type { EscrowRequirement } from "./wire";

/** The buyer's rules. The firewall, not a model, has the final say over every payment (brief 3.5). */
export interface FirewallPolicy {
  mode: "local" | "testnet";
  chainId: number;
  escrow: Address;
  perCallCap: bigint;
  dailyCap: bigint;
  tokenAllowlist: Address[];
  evaluatorAllowlist: Address[];
  /** The verifier needs time to retry before the window closes (PE-D-025: 3 x its 30 s schedule). */
  minReviewWindowSeconds: number;
  maxDeadlineSeconds: number;
  minGroundedScore: number;
  quoteMedianMultiplier: number;
  /** Q20: only for testnet:demo runs whose agents run locally; the run logs it. */
  allowInsecureHttp?: boolean;
}

/** Everything the firewall looks at for one quote. Missing facts fail closed. */
export interface FirewallContext {
  url: string;
  requirement: EscrowRequirement;
  buyer: Address;
  /** Payee the directory (ENS on testnet) gives for the seller's name; null when it has no record. */
  expectedPayee: Address | null;
  spentToday: bigint;
  /** Seller's grounded score; null when the scorer could not answer. */
  grounded: { score: number; label: string } | null;
  /** Median price the seller charged in past receipts; null when there are none. */
  medianPrice: bigint | null;
  payeeReceivable?: Receivability;
  feeRecipientReceivable?: Receivability | null; // null: fee is zero, nothing to receive
}

export interface FirewallCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface FirewallDecision {
  allowed: boolean;
  checks: FirewallCheck[];
  refusedBy: string[];
}

export function evaluateFirewall(policy: FirewallPolicy, ctx: FirewallContext): FirewallDecision {
  const r = ctx.requirement;
  const amount = BigInt(r.amount);
  const checks: FirewallCheck[] = [];
  const check = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });
  const same = (a: string, b: string) => getAddress(a) === getAddress(b);

  check("chain", r.chainId === policy.chainId, `terms for chain ${r.chainId}, buyer is on ${policy.chainId}`);
  check("escrow-contract", same(r.escrow, policy.escrow), `escrow ${r.escrow}`);
  const norm = (u: string) => new URL(u).href;
  check(
    "resource-matches-url",
    norm(r.resource) === norm(ctx.url) && norm(r.spec.resource) === norm(ctx.url),
    `resource ${r.resource}`,
  );

  const secure = (u: string) => new URL(u).protocol === "https:";
  const httpsOk = policy.mode === "local" || policy.allowInsecureHttp === true || (secure(ctx.url) && secure(r.resource));
  check(
    "https",
    httpsOk,
    policy.allowInsecureHttp && policy.mode !== "local" ? "relaxed for a local-agent testnet run (Q20)" : ctx.url,
  );

  check("token-allowlist", policy.tokenAllowlist.some((t) => same(t, r.token)), `token ${r.token}`);
  check("per-call-cap", amount <= policy.perCallCap, `${amount} vs cap ${policy.perCallCap}`);
  check(
    "daily-cap",
    ctx.spentToday + amount <= policy.dailyCap,
    `${ctx.spentToday} spent today + ${amount} vs cap ${policy.dailyCap}`,
  );

  check(
    "payee-pinned",
    ctx.expectedPayee !== null && same(ctx.expectedPayee, r.seller),
    ctx.expectedPayee === null ? "no directory record for this seller" : `directory ${ctx.expectedPayee}, terms ${r.seller}`,
  );
  check(
    "evaluator-allowlist",
    policy.evaluatorAllowlist.some((e) => same(e, r.evaluator)),
    `evaluator ${r.evaluator}`,
  );
  check(
    "evaluator-independent",
    !same(r.evaluator, r.seller) && !same(r.evaluator, ctx.buyer),
    "evaluator must be neither seller nor buyer",
  );

  check(
    "review-window",
    r.reviewWindowSeconds >= policy.minReviewWindowSeconds,
    `${r.reviewWindowSeconds}s vs minimum ${policy.minReviewWindowSeconds}s`,
  );
  check(
    "deadline",
    r.deadlineSeconds > 0 && r.deadlineSeconds <= policy.maxDeadlineSeconds,
    `${r.deadlineSeconds}s vs maximum ${policy.maxDeadlineSeconds}s`,
  );

  check(
    "min-grounded-score",
    ctx.grounded !== null && ctx.grounded.score >= policy.minGroundedScore,
    ctx.grounded === null
      ? "score unavailable"
      : `${ctx.grounded.score.toFixed(1)} (${ctx.grounded.label}) vs minimum ${policy.minGroundedScore}`,
  );
  check(
    "quote-sanity",
    ctx.medianPrice === null || amount <= ctx.medianPrice * BigInt(Math.round(policy.quoteMedianMultiplier * 100)) / 100n,
    ctx.medianPrice === null ? "no price history" : `${amount} vs median ${ctx.medianPrice} x ${policy.quoteMedianMultiplier}`,
  );

  if (ctx.payeeReceivable) {
    check("payee-can-receive", ctx.payeeReceivable.ok, ctx.payeeReceivable.reason);
  }
  if (ctx.feeRecipientReceivable) {
    check("fee-recipient-can-receive", ctx.feeRecipientReceivable.ok, ctx.feeRecipientReceivable.reason);
  }

  const refusedBy = checks.filter((c) => !c.ok).map((c) => c.name);
  return { allowed: refusedBy.length === 0, checks, refusedBy };
}
