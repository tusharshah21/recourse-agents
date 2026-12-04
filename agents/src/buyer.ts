// The rule-based buyer: to check an agent, hire a diligence seller by name; the firewall decides whether to pay.
import type { Directory } from "@recourse/shared";
import type { BuyerClient, FirewallPolicy, PurchaseResult } from "@recourse/x402-escrow";
import type { Address } from "viem";

export interface PolicyInput {
  mode: "local" | "testnet";
  chainId: number;
  escrow: Address;
  token: Address;
  evaluators: Address[];
  perCallCap: bigint;
  dailyCap: bigint;
  minGroundedScore: number;
  quoteMedianMultiplier: number;
  allowInsecureHttp?: boolean;
}

export function buyerPolicy(o: PolicyInput): FirewallPolicy {
  return {
    mode: o.mode,
    chainId: o.chainId,
    escrow: o.escrow,
    perCallCap: o.perCallCap,
    dailyCap: o.dailyCap,
    tokenAllowlist: [o.token],
    evaluatorAllowlist: o.evaluators,
    minReviewWindowSeconds: 90, // 3 x the verifier's 30 s retry schedule (PE-D-025)
    maxDeadlineSeconds: 3600,
    minGroundedScore: o.minGroundedScore,
    quoteMedianMultiplier: o.quoteMedianMultiplier,
    allowInsecureHttp: o.allowInsecureHttp,
  };
}

/** "Is `subject` safe to hire?": buy a report from the seller named `sellerName`. */
export async function checkAgent(client: BuyerClient, directory: Directory, sellerName: string, subject: string): Promise<PurchaseResult> {
  const rec = await directory.resolve(sellerName);
  if (!rec?.endpoint) return { status: "unavailable", reason: `${sellerName} has no registered endpoint` };
  return client.buy(`${rec.endpoint.replace(/\/$/, "")}/report/${encodeURIComponent(subject)}`, sellerName);
}
