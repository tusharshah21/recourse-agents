// The HCS ledger (brief 4.2): every escrow Receipt in the scored token, and every Diligence P&L line, as one JSON
// message each, oldest first. Built from the same indexed jobs as the dashboard; P&L lines follow pnl() exactly
// (revenue is what Diligence kept, cost is the full price; refunds move no money and are not P&L lines).
import { Outcome, type JobView } from "@recourse/scorer";
import { getAddress, type Address, type Hex } from "viem";

const OUTCOME = { [Outcome.Released]: "released", [Outcome.RefundedNoDelivery]: "refunded-no-delivery", [Outcome.RefundedRejected]: "refunded-rejected" } as Record<number, string>;

export type LedgerEntry =
  | { v: 1; kind: "receipt"; jobId: Hex; buyer: Address; seller: Address; token: Address; amount: string; fee: string; outcome: string; tx: Hex }
  | { v: 1; kind: "pnl"; agent: Address; jobId: Hex; line: "revenue" | "cost"; counterparty: Address; amount: string; sameOperator: boolean; tx: Hex };

/**
 * A buyer's firewall refusing a seller before any money moves (it leaves no escrow event), recorded on the decisions
 * topic by the demo operator. `block` is the Hedera block when the decision was made, so readers can order it among
 * escrow events.
 */
export interface RefusalRecord {
  v: 1;
  kind: "refusal";
  buyer: Address;
  seller: Address;
  refusedBy: string[];
  detail: string;
  block: number;
}

export const ledgerKey =(e: LedgerEntry) => `${e.kind}:${e.jobId}`;

export function ledgerEntries(jobs: JobView[], o: { token: Address; diligence: Address | null; demoAgents: Address[] }): LedgerEntry[] {
  const token = getAddress(o.token);
  const me = o.diligence && getAddress(o.diligence);
  const demo = new Set(o.demoAgents.map((a) => getAddress(a)));
  const out: LedgerEntry[] = [];
  for (const j of [...jobs].reverse()) {
    const s = j.settled;
    if (!s || getAddress(j.token) !== token) continue;
    const [buyer, seller] = [getAddress(j.buyer), getAddress(j.seller)];
    out.push({ v: 1, kind: "receipt", jobId: j.jobId, buyer, seller, token, amount: j.amount.toString(), fee: s.fee.toString(), outcome: OUTCOME[s.outcome] ?? String(s.outcome), tx: s.tx });
    if (!me || s.outcome !== Outcome.Released || buyer === seller) continue;
    if (seller === me) out.push({ v: 1, kind: "pnl", agent: me, jobId: j.jobId, line: "revenue", counterparty: buyer, amount: (j.amount - s.fee).toString(), sameOperator: demo.has(buyer), tx: s.tx });
    else if (buyer === me) out.push({ v: 1, kind: "pnl", agent: me, jobId: j.jobId, line: "cost", counterparty: seller, amount: j.amount.toString(), sameOperator: demo.has(seller), tx: s.tx });
  }
  return out;
}
