import type { Address } from "viem";

/** Can an account receive a token right now? On Hedera this means HTS association (PE-D-032). */
export interface Receivability {
  ok: boolean;
  reason: string;
}

export type ReceivabilityCheck = (account: Address, token: Address) => Promise<Receivability>;
