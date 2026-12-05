import type { Ensip25 } from "../lib/town";

const TITLE = "The ERC-8004 card on Hedera names this ENS name (its ENS service), and the name's agent-registration record on Sepolia names this registry entry";

/** The ENSIP-25 check as a badge, naming the missing half when it fails. Used by the side panel and /agents. */
export function Ensip25Tag({ v }: { v: Ensip25 }) {
  const missing = [!v.registry && "card does not name this ENS name", !v.ens && "no agent-registration record"].filter(Boolean);
  return (
    <span className={`badge ${missing.length ? "bad" : "good"}`} title={TITLE} style={{ marginLeft: "0.5rem" }}>
      {missing.length ? `ENSIP-25: ${missing.join("; ")}` : "ENSIP-25 verified both ways"}
    </span>
  );
}
