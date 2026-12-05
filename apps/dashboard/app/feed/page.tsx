import { getAddress } from "viem";
import { feed, fmt, getWorld, short } from "../../lib/data";
import { Addr, AsOf, ConfigMissing, outcomeText, Tx } from "../ui";
import { type SearchParams, townFor } from "../town/place";

export const dynamic = "force-dynamic";

export default async function FeedPage({ searchParams }: { searchParams: SearchParams }) {
  const town = await townFor("feed", searchParams);
  if (town) return town;
  const world = getWorld();
  if (!world) return <ConfigMissing />;
  const { jobs, at } = await feed();
  const scored = (t: string) => getAddress(t) === getAddress(world.token);

  return (
    <>
      <h1>Live jobs</h1>
      <AsOf at={at} />
      <p className="muted">
        Every job in the escrow, newest first: funded, delivered, then released to the seller or refunded to the buyer. Each step links to its Hedera
        transaction. Only jobs in the scored token count toward reputation. Jobs to Shady (our demo adversary) come from naive buyers (no minimum score
        set), which pay without checking a score; buyers with a minimum score refuse Shady before paying, so those refusals never reach the chain.
      </p>
      <table>
        <thead>
          <tr>
            <th>When (UTC)</th>
            <th>Buyer to seller</th>
            <th>Amount</th>
            <th>Steps</th>
            <th>Result</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((j) => (
            <tr key={j.jobId}>
              <td className="small">
                {new Date(j.at * 1000).toISOString().slice(5, 19).replace("T", " ")}
                <div className="muted">{short(j.jobId)}</div>
              </td>
              <td>
                <Addr a={j.buyer} /> to <Addr a={j.seller} />
              </td>
              <td className="small">{scored(j.token) ? fmt(j.amount) : <span className="muted">other token, not scored</span>}</td>
              <td className="small">
                <Tx hash={j.created.tx} label="funded" />
                {j.delivered && (
                  <>
                    {", "}
                    <Tx hash={j.delivered.tx} label="delivered" />
                  </>
                )}
                {j.rejected && (
                  <>
                    {", "}
                    <Tx hash={j.rejected.tx} label="rejected" />
                  </>
                )}
                {j.settled && (
                  <>
                    {", "}
                    <Tx hash={j.settled.tx} label="settled" />
                  </>
                )}
              </td>
              <td className={`small ${j.settled ? (j.settled.outcome === 0 ? "good" : "bad") : "muted"}`}>
                {j.settled ? outcomeText(j.settled.outcome) : j.delivered ? "delivered, in review" : "funded, awaiting delivery"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
