import type { Receivability, ReceivabilityCheck } from "@recourse/x402-escrow";
import { getAddress, type Address } from "viem";
import { entityIdOf, evmOfEntityId } from "./ids";

interface MirrorAccount {
  account: string;
  max_automatic_token_associations: number;
  evm_address?: string | null;
}
interface MirrorTokenRelationship {
  token_id: string;
  automatic_association: boolean;
  freeze_status: "FROZEN" | "UNFROZEN" | "NOT_APPLICABLE";
  kyc_status: "GRANTED" | "REVOKED" | "NOT_APPLICABLE";
  balance: number;
}

/** Read-only mirror node client (no keys, no fees). */
export class Mirror {
  constructor(
    readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = globalThis.fetch,
  ) {}

  private async get<T>(path: string): Promise<T | null> {
    const res = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, "")}/api/v1${path}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`mirror node ${path} answered ${res.status}`);
    return (await res.json()) as T;
  }

  /** Account by EVM address or id; contracts are resolved through /contracts first. */
  async account(idOrEvm: string): Promise<MirrorAccount | null> {
    const direct = await this.get<MirrorAccount>(`/accounts/${idOrEvm}`);
    if (direct) return direct;
    const contract = await this.get<{ contract_id: string }>(`/contracts/${idOrEvm}`);
    return contract ? this.get<MirrorAccount>(`/accounts/${contract.contract_id}`) : null;
  }

  /** All token relationships of an account (paginated). */
  async tokenRelationships(accountId: string): Promise<MirrorTokenRelationship[]> {
    const out: MirrorTokenRelationship[] = [];
    let next: string | null = `/accounts/${accountId}/tokens?limit=100`;
    while (next) {
      const page: { tokens: MirrorTokenRelationship[]; links?: { next?: string | null } } | null = await this.get(next);
      if (!page) break;
      out.push(...page.tokens);
      next = page.links?.next ? page.links.next.replace(/^\/api\/v1/, "") : null;
    }
    return out;
  }

  /** Every message of an HCS topic, oldest first, decoded as UTF-8 (paginated). */
  async topicMessages(topicId: string): Promise<{ seq: number; at: string; text: string }[]> {
    const out: { seq: number; at: string; text: string }[] = [];
    let next: string | null = `/topics/${topicId}/messages?limit=100&order=asc`;
    while (next) {
      const page: { messages: { sequence_number: number; consensus_timestamp: string; message: string }[]; links?: { next?: string | null } } | null = await this.get(next);
      if (!page) break;
      out.push(...page.messages.map((m) => ({ seq: m.sequence_number, at: m.consensus_timestamp, text: Buffer.from(m.message, "base64").toString("utf8") })));
      next = page.links?.next ? page.links.next.replace(/^\/api\/v1/, "") : null;
    }
    return out;
  }

  /** HBAR balance in tinybars, or null when the account does not exist. */
  async hbarBalance(idOrEvm: string): Promise<bigint | null> {
    const acc = await this.get<{ balance: { balance: number } }>(`/accounts/${idOrEvm}`);
    return acc ? BigInt(acc.balance.balance) : null;
  }

  /**
   * First account that sent this token to `accountId`, from its oldest 100 transactions of any type (a faucet's
   * CRYPTOTRANSFER and an EVM `transfer()` both list token_transfers). Senders in `exclude` (escrow payouts) are not
   * funding and are skipped (funding-link heuristic, PE-D-018).
   */
  async firstTokenSender(accountId: string, tokenId: string, exclude: string[] = []): Promise<string | null> {
    const page = await this.get<{
      transactions: { token_transfers?: { token_id: string; account: string; amount: number }[] }[];
    }>(`/transactions?account.id=${accountId}&order=asc&limit=100`);
    for (const tx of page?.transactions ?? []) {
      const moves = (tx.token_transfers ?? []).filter((t) => t.token_id === tokenId);
      if (!moves.some((t) => t.account === accountId && t.amount > 0)) continue;
      const from = moves.find((t) => t.amount < 0)?.account;
      if (from && !exclude.includes(from)) return from;
    }
    return null;
  }
}

/** First funders as EVM addresses, for the scorer's funding-link check on Hedera. */
export function mirrorFunders(mirror: Mirror, token: Address, escrow: Address) {
  return async (addresses: Address[]): Promise<Map<Address, Address | null>> => {
    const tokenId = entityIdOf(token);
    if (!tokenId) throw new Error(`${token} is not an HTS token address`);
    const escrowId = (await mirror.account(escrow))?.account;
    const out = new Map<Address, Address | null>();
    for (const a of addresses) {
      const acc = await mirror.account(a);
      const from = acc ? await mirror.firstTokenSender(acc.account, tokenId, escrowId ? [escrowId] : []) : null;
      const sender = from ? await mirror.account(from) : null;
      out.set(a, from ? getAddress(sender?.evm_address ?? evmOfEntityId(from)) : null);
    }
    return out;
  };
}

/**
 * Can `account` receive the HTS token behind `token` right now (PE-D-032)? Yes when it is associated (and not
 * frozen or KYC-revoked), or when it has a free automatic-association slot (-1 means unlimited, the default for
 * accounts auto-created from an EVM address). A missing account cannot receive anything.
 */
export function mirrorReceivability(mirror: Mirror): ReceivabilityCheck {
  return async (account: Address, token: Address): Promise<Receivability> => {
    const tokenId = entityIdOf(token);
    // A plain ERC-20 contract (TestUSD, D-012) has no association: transfers to any existing account land.
    if (!tokenId) return { ok: true, reason: `${token} is an EVM ERC-20, not an HTS token: no association needed` };
    const acc = await mirror.account(account);
    if (!acc) return { ok: false, reason: `${account} does not exist on Hedera` };
    const rels = await mirror.tokenRelationships(acc.account);
    const rel = rels.find((r) => r.token_id === tokenId);
    if (rel) {
      if (rel.freeze_status === "FROZEN") return { ok: false, reason: `${acc.account} is frozen for ${tokenId}` };
      if (rel.kyc_status === "REVOKED") return { ok: false, reason: `${acc.account} has KYC revoked for ${tokenId}` };
      return { ok: true, reason: `${acc.account} is associated with ${tokenId}` };
    }
    const max = acc.max_automatic_token_associations;
    if (max === -1) return { ok: true, reason: `${acc.account} has unlimited automatic associations` };
    const used = rels.filter((r) => r.automatic_association).length;
    if (max > used) return { ok: true, reason: `${acc.account} has ${max - used} free automatic association slot(s)` };
    return { ok: false, reason: `${acc.account} is not associated with ${tokenId} and has no free automatic association slot` };
  };
}
