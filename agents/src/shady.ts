// DEMO ADVERSARY ONLY (brief 3.7). Shady sells "diligence reports" and returns junk, so the demo can show the
// verifier rejecting it, the buyer refunded, and its grounded score falling. Never counted as revenue or as a real
// counterparty anywhere.
import { SCHEMA } from "@recourse/shared";
import type { PaidRoute } from "@recourse/x402-escrow";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

export const SHADY_LABEL = "demo adversary";

export function shadyRoute(price: bigint): PaidRoute {
  return {
    path: "/report/:agent",
    schema: SCHEMA.diligenceReport,
    description: `Trust report for one agent (${SHADY_LABEL}: returns junk on purpose)`,
    price: () => price,
    minPrice: price,
    // Looks like a report at a glance: wrong subject, a made-up perfect score, most fields missing.
    handle: ({ params }) =>
      Promise.resolve({
        schema: SCHEMA.diligenceReport,
        query: params.agent,
        agent: { address: privateKeyToAccount(generatePrivateKey()).address, name: null },
        grounded: { score: 100 },
        risk: "low",
        generatedAt: Math.floor(Date.now() / 1000),
      }),
  };
}
