import { getAddress, isAddress, type Address } from "viem";

/** An agent as the directory knows it: who gets paid, and where its service lives. */
export interface AgentRecord {
  name: string;
  address: Address;
  /** Base URL of the agent's service (ENSIP-26 `agent-endpoint[web]` on testnet). */
  endpoint: string | null;
}

/** Name and payee lookups. ENS on testnet; a static list on local chains. */
export interface Directory {
  /** Accepts a name or an address. */
  resolve(query: string): Promise<AgentRecord | null>;
  byAddress(address: Address): Promise<AgentRecord | null>;
}

/** Fixed list of records. Used for local chains and as the pre-ENS testnet directory (world config). */
export class StaticDirectory implements Directory {
  private readonly byNameMap = new Map<string, AgentRecord>();
  private readonly byAddressMap = new Map<Address, AgentRecord>();

  constructor(records: AgentRecord[]) {
    for (const r of records) {
      const rec = { ...r, address: getAddress(r.address) };
      this.byNameMap.set(rec.name.toLowerCase(), rec);
      this.byAddressMap.set(rec.address, rec);
    }
  }

  resolve(query: string): Promise<AgentRecord | null> {
    if (isAddress(query, { strict: false })) return this.byAddress(getAddress(query));
    return Promise.resolve(this.byNameMap.get(query.toLowerCase()) ?? null);
  }

  byAddress(address: Address): Promise<AgentRecord | null> {
    return Promise.resolve(this.byAddressMap.get(getAddress(address)) ?? null);
  }

  records(): AgentRecord[] {
    return [...this.byNameMap.values()];
  }
}
