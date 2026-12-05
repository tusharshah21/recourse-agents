// UCP-style discovery document at /.well-known/ucp: modelled on the Universal Commerce Protocol's business profile
// (services, capabilities, payment handlers), so an agent can find our sellers and how to pay them. It is not a
// conformant UCP profile: no UCP version, no signing keys, and the only payment handler is our x402 escrow scheme.
import { X402_VERSION } from "@recourse/x402-escrow";
import { formatUnits, type Address } from "viem";

export interface UcpInput {
  base: string;
  chainId: number;
  escrow: Address;
  token: Address;
  tokenSymbol: string;
  evaluator: Address;
  prices: { diligence: bigint; prober: bigint; shady: bigint };
  /** ENS name and ERC-8004 agentId per agent, where known. */
  identities: Partial<Record<string, { ens: string | null; erc8004Id: number | null }>>;
}

const DECIMALS = 6; // USDC and our demo token both use 6

export function ucpManifest(u: UcpInput) {
  const paid = (id: string, path: string, amount: bigint) => ({
    id,
    method: "GET",
    path,
    price: { amount: formatUnits(amount, DECIMALS), currency: u.tokenSymbol },
    payment: "x402-escrow",
  });
  const service = (name: string, description: string, capabilities: object[], demoAdversary = false) => ({
    name,
    description,
    endpoint: `${u.base}/${name}`,
    ens: u.identities[name]?.ens ?? null,
    erc8004Id: u.identities[name]?.erc8004Id ?? null,
    capabilities,
    demoAdversary,
  });
  return {
    profile: "UCP-style discovery document (modelled on the Universal Commerce Protocol business profile; not a conformant UCP profile)",
    name: "Recourse agents",
    description: "Pay-on-delivery escrow for agent-to-agent payments, and trust reports grounded only in settled escrow receipts.",
    services: [
      service("diligence", "Trust report on an agent: grounded score from escrow receipts, raw ERC-8004 score, liveness probe.", [
        paid("trust-report", "/report/:agent", u.prices.diligence),
        { id: "trust-preview", method: "GET", path: "/preview/:agent", price: null, payment: null },
      ]),
      service("prober", "Liveness, 402-terms and payee checks for an agent endpoint.", [paid("endpoint-check", "/check/:target", u.prices.prober)]),
      service("shady", "DEMO ADVERSARY: returns junk on purpose to demonstrate verifier rejection and refunds. Do not hire.", [paid("trust-report", "/report/:agent", u.prices.shady)], true),
      service("judge", "Neutral escrow verifier (Level 1 deterministic checks). Sellers and buyers do not call it directly.", []),
    ],
    payment_handlers: [
      {
        id: "x402-escrow",
        description: "x402 with an escrow scheme: the buyer pays into the escrow contract; the verifier releases to the seller or refunds the buyer.",
        scheme: "escrow",
        x402Version: X402_VERSION,
        chainId: u.chainId,
        network: u.chainId === 296 ? "hedera-testnet" : `eip155:${u.chainId}`,
        escrow: u.escrow,
        token: { address: u.token, symbol: u.tokenSymbol, decimals: DECIMALS },
        evaluator: u.evaluator,
        docs: "https://github.com/tusharshah21/recourse-agents/blob/main/docs/API.md",
      },
    ],
    health: `${u.base}/health`,
  };
}
