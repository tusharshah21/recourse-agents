import { checkResponse, silentLogger, StaticDirectory, type AgentRecord } from "@recourse/shared";
import { startLocalWorld, type LocalWorld } from "@recourse/testkit";
import { createPaywall, MemoryDeliveryStore, serve } from "@recourse/x402-escrow";
import { stringToBytes } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { probe, shadyRoute, type ProberDeps } from "../src";

let world: LocalWorld;
let url: string;
let close: () => Promise<void>;

beforeAll(async () => {
  world = await startLocalWorld();
  const srv = await serve(0, [{ prefix: "/shady", handler: (...a) => shady.handle(...a) }]);
  url = `${srv.url}/shady`;
  close = () => srv.close();
  const shady = createPaywall(
    {
      publicUrl: url,
      chainId: world.chain.id,
      escrow: world.escrow,
      token: world.token,
      evaluator: world.accounts.judge.address,
      wallet: world.wallet("shady"),
      reader: world.reader,
      deadlineSeconds: 600,
      reviewWindowSeconds: 300,
      deliveries: new MemoryDeliveryStore(),
      log: silentLogger,
    },
    [shadyRoute(30_000n)],
  );
}, 60_000);
afterAll(async () => {
  await close?.();
  await world?.stop();
});

const deps = (records: AgentRecord[], maxSanePrice = 1_000_000n): ProberDeps => ({
  directory: new StaticDirectory(records),
  chainId: world.chain.id,
  price: 10_000n,
  maxSanePrice,
  allowLocal: true,
});
const shadyRecord = (): AgentRecord => ({ name: "shady.local", address: world.accounts.shady.address, endpoint: url });

describe("prober", () => {
  it("reports a live seller with sane terms and a matching payee, and passes Level 1", async () => {
    const check = await probe(deps([shadyRecord()]), "shady.local");
    expect(check).toMatchObject({ live: true, payeeMatches: true, priceSane: true, address: world.accounts.shady.address });
    expect(check.quote?.amount).toBe("30000");
    const l1 = checkResponse({ schema: "prober-check/v1", params: { target: "shady.local" } }, stringToBytes(JSON.stringify(check)));
    expect(l1.verdict).toBe("pass");
  });

  it("flags a payee that is not the directory's address, and an absurd price", async () => {
    const wrong = await probe(deps([{ ...shadyRecord(), address: world.accounts.diligence.address }]), "shady.local");
    expect(wrong.payeeMatches).toBe(false);
    expect((await probe(deps([shadyRecord()], 1000n), "shady.local")).priceSane).toBe(false);
  });

  it("reports a dead endpoint as not live, and refuses an unknown name", async () => {
    const dead = await probe(deps([{ ...shadyRecord(), endpoint: "http://127.0.0.1:1/x" }]), "shady.local");
    expect(dead).toMatchObject({ live: false, quote: null });
    await expect(probe(deps([]), "nobody.local")).rejects.toThrow(/unknown agent/);
  });
});

describe("shady (demo adversary)", () => {
  it("delivers a report that fails Level 1", async () => {
    const body = await shadyRoute(1n).handle({ params: { agent: "diligence.local" }, jobId: `0x${"1".repeat(64)}`, buyer: world.accounts.buyer.address, spec: undefined as never });
    expect(checkResponse({ schema: "diligence-report/v1", params: { agent: "diligence.local" } }, stringToBytes(JSON.stringify(body))).verdict).toBe("fail");
  });
});
