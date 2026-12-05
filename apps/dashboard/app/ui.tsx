import type { Address } from "viem";
import { CACHE_SECONDS, link, nameOf, short } from "../lib/data";
import { Refresh } from "./refresh";

/** When the chain data on this page was read (it is shared by all visitors and refreshed every CACHE_SECONDS). */
export function AsOf({ at }: { at: number }) {
  return (
    <p className="muted small">
      Chain data as of {new Date(at).toISOString().slice(11, 19)} UTC (refreshed every {CACHE_SECONDS} s; this page <Refresh seconds={15} />
      ). The first load after a quiet spell may take a few seconds (free hosting).
    </p>
  );
}

/** An address as our agent's name (or the operator label) when it is one of ours, linked to HashScan. */
export async function Addr({ a, label }: { a: Address; label?: string }) {
  const name = label ?? (await nameOf(a));
  return (
    <a href={link.account(a)} target="_blank" rel="noreferrer" title={a}>
      {name ?? short(a)}
    </a>
  );
}

export function Tx({ hash, label }: { hash: string; label: string }) {
  return (
    <a href={link.tx(hash)} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}

/** Shown instead of a page when the deploy has no world config yet (RECOURSE_WORLD_JSON unset). */
export function ConfigMissing() {
  return (
    <>
      <h1>Configuration missing</h1>
      <p>
        This dashboard has no world config, so it cannot read the escrow or the agents. Set <code>RECOURSE_WORLD_JSON</code> to the bootstrap&apos;s world
        JSON (<code>.recourse/world.hosted.json</code>) in the deployment&apos;s environment, or <code>RECOURSE_WORLD_FILE</code> to its path, and redeploy.
      </p>
    </>
  );
}

// Indexed by the scorer's Outcome: 0 Released, 1 RefundedNoDelivery, 2 RefundedRejected.
export const outcomeText = (o: number) => ["released", "refunded: nothing delivered", "refunded: rejected by the verifier"][o] ?? `outcome ${o}`;
