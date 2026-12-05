import { getWorld, short, sybilView } from "../../lib/data";
import { Addr, AsOf, ConfigMissing, outcomeText } from "../ui";
import { type SearchParams, townFor } from "../town/place";

export const dynamic = "force-dynamic";

export default async function SybilPage({ searchParams }: { searchParams: SearchParams }) {
  const town = await townFor("sybil", searchParams);
  if (town) return town;
  const world = getWorld();
  if (!world) return <ConfigMissing />;
  const shady = world.agents.find((a) => a.role === "shady");
  if (!shady) return <p>No Shady in this world.</p>;
  const { reviews, receipts, score, at } = await sybilView(shady.address);
  const counted = reviews.filter((r) => r.counts).length;

  return (
    <>
      <h1>
        Sybil attack on <Addr a={shady.address} /> <span className="badge bad">DEMO ADVERSARY</span>
      </h1>
      <AsOf at={at} />
      <p className="muted">
        Fresh wallets post 100/100 reviews for Shady on the live ERC-8004 Reputation registry, even tagging them as Recourse receipts with made-up job ids.
        The raw score believes them. The grounded score ignores every review that does not come from the buyer of a real, settled job.
      </p>
      <div className="split">
        <section className="panel">
          <h2>Raw ERC-8004 score</h2>
          <div className="hero bad">{score.raw.score === null ? "none" : score.raw.score.toFixed(1)}</div>
          <p className="small muted">
            {score.raw.feedbackCount} reviews, {counted} of them grounded. Cost to push it +10: {score.costToFake.rawUsd === null ? "n/a (already near 100)" : `$${score.costToFake.rawUsd.toFixed(4)}`}
          </p>
          <table>
            <thead>
              <tr>
                <th>Reviewer</th>
                <th>Value</th>
                <th>Counts?</th>
              </tr>
            </thead>
            <tbody>
              {reviews.map((r, i) => (
                <tr key={i}>
                  <td>
                    <Addr a={r.row.client} />
                  </td>
                  <td>{r.row.value}</td>
                  <td className={`small ${r.counts ? "good" : "muted"}`}>{r.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="panel">
          <h2>Recourse grounded score</h2>
          <div className="hero accent">{score.grounded.score.toFixed(1)}</div>
          <p className="small muted">
            {score.grounded.label}, confidence {(score.grounded.confidence * 100).toFixed(0)}%. Built from {receipts.length} escrow receipts. Cost to push it +10:{" "}
            {score.costToFake.groundedUsd === null ? "n/a" : `$${score.costToFake.groundedUsd.toFixed(2)}`} ({score.costToFake.requirement})
          </p>
          <p className="small">
            Who paid Shady: in the demo, the buyers that hire Shady are <strong>naive buyers (no minimum score set)</strong>. They pay without checking a
            score; the escrow and the neutral verifier still refund them in full. A buyer with a minimum score set refuses Shady before paying.
          </p>
          <table>
            <thead>
              <tr>
                <th>Job</th>
                <th>Buyer</th>
                <th>Outcome</th>
                <th>Counted?</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((r) => (
                <tr key={r.jobId}>
                  <td className="small">{short(r.jobId)}</td>
                  <td>
                    <Addr a={r.buyer} />
                  </td>
                  <td className="small">{outcomeText(r.outcome)}</td>
                  <td className="small">{r.counted ? (r.sameOperator ? "yes (demo agents, same operator)" : "yes") : `no: ${r.excludedBy}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
