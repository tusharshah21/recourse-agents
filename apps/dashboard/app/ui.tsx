import type { Address } from "viem";
import { link, nameOf, short } from "../lib/data";

/** An address as our agent's name when it is one of ours, linked to HashScan. */
export function Addr({ a }: { a: Address }) {
  const name = nameOf(a);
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

// Indexed by the scorer's Outcome: 0 Released, 1 RefundedNoDelivery, 2 RefundedRejected.
export const outcomeText = (o: number) => ["released", "refunded: nothing delivered", "refunded: rejected by the verifier"][o] ?? `outcome ${o}`;
