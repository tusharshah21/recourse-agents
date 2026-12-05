import { describe, expect, it } from "vitest";
import { ucpManifest } from "../src/ucp";

const A = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as const;

describe("ucpManifest", () => {
  const m = ucpManifest({
    base: "https://agents.example",
    chainId: 296,
    escrow: A(1),
    token: A(2),
    tokenSymbol: "USDC",
    evaluator: A(3),
    prices: { diligence: 50_000n, prober: 10_000n, shady: 30_000n },
    identities: { diligence: { ens: "diligence.x.eth", erc8004Id: 238 }, shady: { ens: "shady.x.eth", erc8004Id: 240 } },
  });

  it("names every agent with its endpoints, prices in token units and identities", () => {
    const d = m.services.find((s) => s.name === "diligence")!;
    expect(d.endpoint).toBe("https://agents.example/diligence");
    expect(d.ens).toBe("diligence.x.eth");
    expect(d.erc8004Id).toBe(238);
    expect(d.capabilities).toContainEqual({ id: "trust-report", method: "GET", path: "/report/:agent", price: { amount: "0.05", currency: "USDC" }, payment: "x402-escrow" });
    expect(d.capabilities).toContainEqual({ id: "trust-preview", method: "GET", path: "/preview/:agent", price: null, payment: null });
    expect(m.services.find((s) => s.name === "shady")!.demoAdversary).toBe(true);
    expect(m.services.find((s) => s.name === "judge")!.capabilities).toEqual([]);
    expect(m.services.find((s) => s.name === "prober")!.ens).toBeNull();
  });

  it("describes the one payment handler: the x402 escrow scheme on the given chain and token", () => {
    expect(m.payment_handlers).toEqual([
      expect.objectContaining({ id: "x402-escrow", scheme: "escrow", x402Version: 1, chainId: 296, escrow: A(1), token: { address: A(2), symbol: "USDC", decimals: 6 }, evaluator: A(3) }),
    ]);
  });
});
