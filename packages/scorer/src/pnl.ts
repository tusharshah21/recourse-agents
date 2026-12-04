// An agent's P&L from escrow receipts (brief 3.8, PE-D-030): revenue by buyer, costs by seller, all from chain data.
// Revenue is what the agent kept from released sales (amount minus the escrow fee); a buyer that is one of our own
// demo agents is "demo agents (same operator)" revenue, never external revenue. Costs are released purchases (the
// buyer pays the full amount); refunds move no money either way.
import { getAddress, type Address } from "viem";
import { Outcome, type ReceiptRow } from "./score";

export interface Pnl {
  outsideRevenue: bigint;
  demoRevenue: bigint;
  fees: bigint;
  costs: bigint;
  outsideNet: bigint;
  net: bigint;
  refundedSales: number;
  refundedPurchases: number;
  revenueByBuyer: { buyer: Address; sameOperator: boolean; jobs: number; net: bigint }[];
  costBySeller: { seller: Address; jobs: number; paid: bigint }[];
}

export function pnl(agent: Address, demoAgents: Address[], receipts: ReceiptRow[]): Pnl {
  const me = getAddress(agent);
  const demo = new Set(demoAgents.map((a) => getAddress(a)));
  const byBuyer = new Map<Address, Pnl["revenueByBuyer"][number]>();
  const bySeller = new Map<Address, Pnl["costBySeller"][number]>();
  const p = { outsideRevenue: 0n, demoRevenue: 0n, fees: 0n, costs: 0n, refundedSales: 0, refundedPurchases: 0 };
  for (const r of receipts) {
    const buyer = getAddress(r.buyer);
    const seller = getAddress(r.seller);
    const released = r.outcome === Outcome.Released;
    if (seller === me && buyer !== me) {
      if (!released) {
        p.refundedSales++;
        continue;
      }
      const kept = r.amount - r.fee;
      const sameOperator = demo.has(buyer);
      if (sameOperator) p.demoRevenue += kept;
      else p.outsideRevenue += kept;
      p.fees += r.fee;
      const row = byBuyer.get(buyer) ?? { buyer, sameOperator, jobs: 0, net: 0n };
      row.jobs++;
      row.net += kept;
      byBuyer.set(buyer, row);
    } else if (buyer === me && seller !== me) {
      if (!released) {
        p.refundedPurchases++;
        continue;
      }
      p.costs += r.amount;
      const row = bySeller.get(seller) ?? { seller, jobs: 0, paid: 0n };
      row.jobs++;
      row.paid += r.amount;
      bySeller.set(seller, row);
    }
  }
  return {
    ...p,
    outsideNet: p.outsideRevenue - p.costs,
    net: p.outsideRevenue + p.demoRevenue - p.costs,
    revenueByBuyer: [...byBuyer.values()],
    costBySeller: [...bySeller.values()],
  };
}
