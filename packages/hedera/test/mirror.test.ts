import { describe, expect, it } from "vitest";
import type { Address } from "viem";
import { entityIdOf, evmOfEntityId, Mirror, mirrorFunders, mirrorReceivability } from "../src";

const USDC: Address = "0x0000000000000000000000000000000000068cDa";
const ALICE: Address = "0x166687B59D2568E97C281411Fe60B50E1400f208";

/** A fake mirror node: path -> JSON body (404 when absent). */
function fakeMirror(routes: Record<string, unknown>): Mirror {
  const f: typeof fetch = (input) => {
    const path = (input instanceof Request ? input.url : input.toString()).replace("https://mirror.test/api/v1", "");
    const body = routes[path];
    return Promise.resolve(new Response(body === undefined ? "{}" : JSON.stringify(body), { status: body === undefined ? 404 : 200 }));
  };
  return new Mirror("https://mirror.test", f);
}

const rel = (over: Record<string, unknown> = {}) => ({
  token_id: "0.0.429274",
  automatic_association: false,
  freeze_status: "NOT_APPLICABLE",
  kyc_status: "NOT_APPLICABLE",
  balance: 0,
  ...over,
});

describe("entity ids", () => {
  it("maps long-zero addresses both ways and refuses aliases", () => {
    expect(entityIdOf(USDC)).toBe("0.0.429274");
    expect(evmOfEntityId("0.0.429274")).toBe(USDC);
    expect(entityIdOf(ALICE)).toBeNull();
  });
});

describe("mirrorReceivability", () => {
  const acct = (max: number) => ({ [`/accounts/${ALICE}`]: { account: "0.0.5005", max_automatic_token_associations: max } });
  const tokens = (rels: unknown[]) => ({ "/accounts/0.0.5005/tokens?limit=100": { tokens: rels, links: { next: null } } });

  it("yes when associated", async () => {
    const r = await mirrorReceivability(fakeMirror({ ...acct(0), ...tokens([rel()]) }))(ALICE, USDC);
    expect(r).toMatchObject({ ok: true });
  });

  it("no when associated but frozen or KYC revoked", async () => {
    expect((await mirrorReceivability(fakeMirror({ ...acct(0), ...tokens([rel({ freeze_status: "FROZEN" })]) }))(ALICE, USDC)).ok).toBe(false);
    expect((await mirrorReceivability(fakeMirror({ ...acct(0), ...tokens([rel({ kyc_status: "REVOKED" })]) }))(ALICE, USDC)).ok).toBe(false);
  });

  it("yes with unlimited automatic associations (EVM-alias accounts)", async () => {
    const r = await mirrorReceivability(fakeMirror({ ...acct(-1), ...tokens([]) }))(ALICE, USDC);
    expect(r.ok).toBe(true);
  });

  it("counts used automatic slots", async () => {
    const other = rel({ token_id: "0.0.1", automatic_association: true });
    expect((await mirrorReceivability(fakeMirror({ ...acct(1), ...tokens([other]) }))(ALICE, USDC)).ok).toBe(false);
    expect((await mirrorReceivability(fakeMirror({ ...acct(2), ...tokens([other]) }))(ALICE, USDC)).ok).toBe(true);
  });

  it("no when not associated and no slots, or when the account does not exist", async () => {
    expect((await mirrorReceivability(fakeMirror({ ...acct(0), ...tokens([]) }))(ALICE, USDC)).reason).toMatch(/no free automatic/);
    expect((await mirrorReceivability(fakeMirror({}))(ALICE, USDC)).reason).toMatch(/does not exist/);
  });

  it("resolves contracts through /contracts", async () => {
    const m = fakeMirror({
      [`/contracts/${ALICE}`]: { contract_id: "0.0.7007" },
      "/accounts/0.0.7007": { account: "0.0.7007", max_automatic_token_associations: 0 },
      "/accounts/0.0.7007/tokens?limit=100": { tokens: [rel()], links: { next: null } },
    });
    expect((await mirrorReceivability(m)(ALICE, USDC)).ok).toBe(true);
  });

  it("needs no association for a plain ERC-20 (not an HTS address), D-012", async () => {
    const r = await mirrorReceivability(fakeMirror({}))(ALICE, ALICE);
    expect(r.ok).toBe(true);
    expect(r.reason).toMatch(/not an HTS token/);
  });
});

describe("mirrorFunders", () => {
  const ESCROW: Address = "0x00000000000000000000000000000000000c3500"; // 0.0.800000
  const FAUCET_EVM = "0x1111111111111111111111111111111111111111";
  const move = (account: string, amount: number) => ({ token_id: "0.0.429274", account, amount });

  it("skips escrow payouts, reads EVM transfers too, and returns the sender's EVM address", async () => {
    const m = fakeMirror({
      [`/accounts/${ALICE}`]: { account: "0.0.5005", max_automatic_token_associations: -1 },
      [`/accounts/${ESCROW}`]: { account: "0.0.800000", max_automatic_token_associations: 0 },
      "/accounts/0.0.7001": { account: "0.0.7001", max_automatic_token_associations: -1, evm_address: FAUCET_EVM },
      "/transactions?account.id=0.0.5005&order=asc&limit=100": {
        transactions: [
          { token_transfers: [] }, // HBAR only
          { token_transfers: [move("0.0.800000", -5), move("0.0.5005", 5)] }, // an escrow payout is not funding
          { token_transfers: [move("0.0.7001", -9), move("0.0.5005", 9)] },
        ],
      },
    });
    const funders = await mirrorFunders(m, USDC, ESCROW)([ALICE, "0x2222222222222222222222222222222222222222"]);
    expect(funders.get(ALICE)).toBe(FAUCET_EVM);
    expect(funders.get("0x2222222222222222222222222222222222222222")).toBeNull();
  });
});
