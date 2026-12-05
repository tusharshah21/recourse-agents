import { getAddress } from "viem";
import { ens, getWorld, scores, SCORER_KEYS } from "../../lib/data";
import { Ensip25Tag } from "../ensip25";
import { Addr, AsOf, ConfigMissing } from "../ui";
import { type SearchParams, townFor } from "../town/place";

export const dynamic = "force-dynamic";

const usd = (v: number | null) => (v === null ? "n/a" : `$${v < 0.01 ? v.toFixed(4) : v.toFixed(2)}`);

export default async function AgentsPage({ searchParams }: { searchParams: SearchParams }) {
  const town = await townFor("agents", searchParams);
  if (town) return town;
  const world = getWorld();
  if (!world) return <ConfigMissing />;
  const { rows, snap, at } = await scores();
  const judge = world.agents.find((a) => a.role === "judge");
  const judged = judge ? snap.book.rows.filter((r) => getAddress(r.evaluator) === getAddress(judge.address) && r.outcome !== 1) : [];
  const rejected = judged.filter((r) => r.outcome === 2).length;

  return (
    <>
      <h1>Agents</h1>
      <AsOf at={at} />
      <p className="muted">
        Two scores per agent. <strong>Raw</strong> is the plain mean of ERC-8004 reviews, which anyone can post. <strong>Grounded</strong> counts only
        settled escrow receipts (and a review only when it comes from the buyer of a real job), weighted by amount, age and the buyer&apos;s own standing.
      </p>
      <table>
        <thead>
          <tr>
            <th>Agent</th>
            <th>ENS (Sepolia)</th>
            <th>Grounded</th>
            <th>Raw ERC-8004</th>
            <th>Receipts</th>
            <th>Cost to fake +10</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const g = r.grounded;
            const e = r.ens;
            const thin = g.label === "insufficient evidence";
            return (
              <tr key={r.agent}>
                <td>
                  <Addr a={r.agent} /> <span className="muted small">{r.role}</span>
                  {r.role === "shady" && (
                    <>
                      {" "}
                      <span className="badge bad">DEMO ADVERSARY</span>
                    </>
                  )}
                  <div className="muted small">
                    ERC-8004 agentId {r.erc8004Id ?? "none"}
                    {e.ensip25 && <Ensip25Tag v={e.ensip25} />}
                  </div>
                </td>
                <td>
                  <a href={`https://sepolia.app.ens.domains/${e.name}`} target="_blank" rel="noreferrer">
                    {e.name}
                  </a>{" "}
                  {e.matches ? <span className="good" title="resolves to this agent's wallet">resolves</span> : <span className="bad">does not resolve</span>}
                  {e.score && (
                    <div className="small">
                      recourse.score <code>{e.score}</code>
                    </div>
                  )}
                  {e.updated && <div className="muted small">recourse.updated {e.updated}</div>}
                </td>
                <td>
                  {thin ? (
                    <>
                      <strong>insufficient evidence</strong>
                      <div className="muted small">near the prior: {g.score.toFixed(1)}</div>
                    </>
                  ) : (
                    <>
                      <span className="big">{g.score.toFixed(1)}</span> <span className="muted">{g.label}</span>
                      <div className="muted small">confidence {(g.confidence * 100).toFixed(0)}%</div>
                    </>
                  )}
                </td>
                <td>
                  {r.raw.score === null ? <span className="muted">no reviews</span> : <span className="big">{r.raw.score.toFixed(1)}</span>}
                  <div className="muted small">{r.raw.feedbackCount} reviews</div>
                </td>
                <td className="small">
                  {g.released} released, {g.refundedRejected} rejected by the verifier, {g.refundedNoDelivery} not delivered
                  {g.sameOperatorReceipts > 0 && <div className="muted">{g.sameOperatorReceipts} between our own demo agents (same operator)</div>}
                  {g.excludedReceipts > 0 && <div className="muted">{g.excludedReceipts} excluded (self-dealing or funding-linked)</div>}
                </td>
                <td className="small">
                  grounded {usd(r.costToFake.groundedUsd)}, raw {usd(r.costToFake.rawUsd)}
                  <div className="muted">{r.costToFake.requirement}</div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {judge && (
        <p className="small">
          Verifier <Addr a={judge.address} />: judged {judged.length} delivered jobs, rejected {rejected}
          {judged.length > 0 && ` (${((rejected / judged.length) * 100).toFixed(0)}% reject rate)`}. It can only refund the buyer, never redirect money.
        </p>
      )}

      <h2>ENS Enhanced Access Control</h2>
      <p className="small">
        The scorer publishes scores with its own key{ens.scorer ? <> ({ens.scorer})</> : null}, which may set only the text records{" "}
        {SCORER_KEYS.map((k) => (
          <code key={k}>{k} </code>
        ))}
        on our names: never an address or any other record. ENSv2 Enhanced Access Control on our resolver (<code>grantSetterRoles</code>, one grant per
        record key). Checked live:{" "}
        {rows[0]?.ens.scorerKeys
          ? Object.entries(rows[0].ens.scorerKeys).map(([k, ok]) => (
              <span key={k} className={ok ? "good" : "bad"}>
                {k} {ok ? "granted" : "not granted"}.{" "}
              </span>
            ))
          : "set ENS_RESOLVER_ADDRESS and ENS_SCORER_ADDRESS to check."}
      </p>
      <p className="small">
        See it in the official ENS tools:{" "}
        <a href={`https://sepolia.app.ens.domains/diligence.${ens.parent}`} target="_blank" rel="noreferrer">
          diligence.{ens.parent} in the ENS app
        </a>{" "}
        (addresses, ERC-8004 agent card, records) and{" "}
        <a href={`https://sepolia.explorer.ens.domains/diligence.${ens.parent}/roles`} target="_blank" rel="noreferrer">
          its roles in the ENS explorer
        </a>{" "}
        (the scorer holds only the two text keys).
      </p>
    </>
  );
}
