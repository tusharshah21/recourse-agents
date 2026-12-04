import { describe, expect, it } from "vitest";
import { generatePrivateKey } from "viem/accounts";
import { loadEnv, need } from "../src/env";

describe("loadEnv", () => {
  it("applies defaults for an empty environment", () => {
    const env = loadEnv({});
    expect(env.RECOURSE_MODE).toBe("local");
    expect(env.HEDERA_CHAIN_ID).toBe(296);
    expect(env.ESCROW_FEE_BPS).toBe(100);
    expect(env.SYBIL_REVIEWER_COUNT).toBe(20);
    expect(env.GEMINI_ENABLED).toBe(false);
    expect(env.BUYER_TOKEN_ALLOWLIST).toEqual([]);
  });

  it("runs defaults through transforms (checksummed USDC, real booleans)", () => {
    const env = loadEnv({});
    expect(env.HEDERA_STABLECOIN_ADDRESS).toBe("0x0000000000000000000000000000000000068cDa");
    expect(typeof env.GEMINI_ENABLED).toBe("boolean");
  });

  it("treats empty and whitespace values as unset and trims the rest", () => {
    const env = loadEnv({ HCS_TOPIC_ID: "", HEDERA_ESCROW_ADDRESS: "  ", ESCROW_FEE_BPS: " 50\r" });
    expect(env.HCS_TOPIC_ID).toBeUndefined();
    expect(env.HEDERA_ESCROW_ADDRESS).toBeUndefined();
    expect(env.ESCROW_FEE_BPS).toBe(50);
  });

  it("parses flags and address lists", () => {
    const env = loadEnv({
      GEMINI_ENABLED: "1",
      SCORER_DEMO_AGENT_EXEMPTIONS:
        "0x00000000000000000000000000000000000000aa, 0x00000000000000000000000000000000000000bb,",
    });
    expect(env.GEMINI_ENABLED).toBe(true);
    expect(env.SCORER_DEMO_AGENT_EXEMPTIONS).toHaveLength(2);
  });

  it("rejects a fee above the 200 bps cap", () => {
    expect(() => loadEnv({ ESCROW_FEE_BPS: "201" })).toThrow(/ESCROW_FEE_BPS/);
  });

  it("rejects a malformed private key without echoing it", () => {
    const bad = "0x1234";
    let message = "";
    try {
      loadEnv({ BUYER_PRIVATE_KEY: bad });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/BUYER_PRIVATE_KEY/);
    expect(message).not.toContain(bad);
  });

  it("accepts a real key and reports a missing required value by name", () => {
    const env = loadEnv({ DEPLOYER_PRIVATE_KEY: generatePrivateKey() });
    expect(need(env, "DEPLOYER_PRIVATE_KEY")).toMatch(/^0x[0-9a-f]{64}$/);
    expect(() => need(env, "HEDERA_ESCROW_ADDRESS")).toThrow(/HEDERA_ESCROW_ADDRESS is required/);
  });
});
