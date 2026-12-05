import { diligencePnl, fmt, getWorld, isDemoToken } from "../../lib/data";
import { OPERATOR_LABEL } from "../../lib/town";
import { Addr, AsOf, ConfigMissing } from "../ui";
import { type SearchParams, townFor } from "../town/place";

export const dynamic = "force-dynamic";

export default async function PnlPage({ searchParams }: { searchParams: SearchParams }) {
  const town = await townFor("pnl", searchParams);
  if (town) return town;
  const world = getWorld();
  if (!world) return <ConfigMissing />;
  const demoToken = isDemoToken(world);
  const p = await diligencePnl();
  if (!p) return <p>No Diligence agent in this world.</p>;

  return (
    <>
      <h1>
        <Addr a={p.agent.address} /> P&amp;L
      </h1>
      <AsOf at={p.at} />
      <p className="muted">
        Diligence sells trust reports and pays for its own inputs (liveness probes from the Prober) through the same escrow. Every line below is reconciled
        from escrow receipts on Hedera.
        {world.hcsTopic && (
          <>
            {" "}
            Each receipt and each P&amp;L line is also written, as it settles, to Diligence&apos;s own ledger on Hedera Consensus Service:{" "}
            <a href={`https://hashscan.io/testnet/topic/${world.hcsTopic}`} target="_blank" rel="noreferrer">
              HCS topic {world.hcsTopic}
            </a>
            .
          </>
        )}
      </p>
      {demoToken && (
        <p>
          <span className="badge warn">demo token</span> These amounts are TestUSD, a token we minted for testing while Circle USDC was unavailable: not
          money and not outside revenue.
        </p>
      )}
      <table>
        <tbody>
          <tr>
            <td>Outside revenue (other teams&apos; agents)</td>
            <td>{fmt(p.outsideRevenue)}</td>
          </tr>
          <tr>
            <td>
              Revenue from our own demo agents <span className="badge warn">demo agents (same operator), not external revenue</span>
            </td>
            <td>{fmt(p.demoRevenue)}</td>
          </tr>
          <tr>
            <td className="muted">
              Escrow fees on those sales (already netted above){p.operator && <>, paid to <Addr a={p.operator} label={OPERATOR_LABEL} /></>}
            </td>
            <td className="muted">{fmt(p.fees)}</td>
          </tr>
          <tr>
            <td>Costs: inputs bought through the escrow</td>
            <td>-{fmt(p.costs)}</td>
          </tr>
          <tr>
            <td>
              <strong>Net from outside revenue only</strong>
            </td>
            <td>
              <strong>{fmt(p.outsideNet)}</strong>
            </td>
          </tr>
          <tr>
            <td className="muted">Net including demo-agent revenue</td>
            <td className="muted">{fmt(p.net)}</td>
          </tr>
        </tbody>
      </table>
      <p className="small muted">
        Refunded sales: {p.refundedSales}. Refunded purchases (junk rejected by the verifier, money back): {p.refundedPurchases}. Not included: HBAR gas, and
        inference (the rule-based Diligence uses none yet).
      </p>

      <h2>Revenue by buyer</h2>
      <table>
        <thead>
          <tr>
            <th>Buyer</th>
            <th>Jobs</th>
            <th>Kept</th>
          </tr>
        </thead>
        <tbody>
          {p.revenueByBuyer.map((r) => (
            <tr key={r.buyer}>
              <td>
                <Addr a={r.buyer} /> {r.sameOperator && <span className="badge warn">same operator</span>}
              </td>
              <td>{r.jobs}</td>
              <td>{fmt(r.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Costs by seller</h2>
      <table>
        <thead>
          <tr>
            <th>Seller</th>
            <th>Jobs</th>
            <th>Paid</th>
          </tr>
        </thead>
        <tbody>
          {p.costBySeller.map((c) => (
            <tr key={c.seller}>
              <td>
                <Addr a={c.seller} />
              </td>
              <td>{c.jobs}</td>
              <td>{fmt(c.paid)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
