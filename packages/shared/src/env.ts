import { getAddress, isAddress, type Address, type Hex } from "viem";
import { z } from "zod";

/** EVM address, normalised to its checksummed form. */
export const address = z
  .string()
  .refine((v) => isAddress(v, { strict: false }), "not an EVM address")
  .transform((v): Address => getAddress(v));

/** 0x-prefixed 32-byte hex private key. Never logged: errors name the key, not the value. */
export const privateKey = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "expected a 0x-prefixed 32-byte hex private key")
  .transform((v): Hex => v as Hex);

/** Comma-separated list of addresses ("" is an empty list). */
export const addressList = z
  .string()
  .transform((v) => v.split(",").map((s) => s.trim()).filter((s) => s.length > 0))
  .pipe(z.array(address));

/** "true"/"false"/"1"/"0" to a boolean. Read as input so the default goes through the transform too. */
const flag = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1");

/** A token amount in whole units as a decimal string, e.g. "0.05". Converted to base units where used. */
export const decimalAmount = z.string().regex(/^\d+(\.\d+)?$/, "expected a decimal amount like 0.05");

const port = z.coerce.number().int().min(1).max(65535);
const hederaEntityId = z.string().regex(/^0\.0\.\d+$/, "expected a Hedera id like 0.0.1234");

export const envSchema = z.object({
  RECOURSE_MODE: z.enum(["local", "testnet"]).default("local"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  // agents:serve publishes (HCS ledger sync, ENS scores) this often; 0 turns it off.
  PUBLISH_MINUTES: z.coerce.number().min(0).default(30),

  // Hedera testnet (brief 4.1)
  HEDERA_RPC_URL: z.url().default("https://testnet.hashio.io/api"),
  HEDERA_CHAIN_ID: z.coerce.number().int().default(296),
  HEDERA_MIRROR_URL: z.url().default("https://testnet.mirrornode.hedera.com"),
  HEDERA_OPERATOR_ID: hederaEntityId.optional(),
  HEDERA_OPERATOR_KEY: privateKey.optional(),
  HCS_TOPIC_ID: hederaEntityId.optional(),
  HCS_DECISIONS_TOPIC_ID: hederaEntityId.optional(),
  HEDERA_ESCROW_ADDRESS: address.optional(),
  /** Block the escrow was deployed in: where indexers start. */
  HEDERA_ESCROW_FROM_BLOCK: z.coerce.number().int().nonnegative().optional(),
  HEDERA_TESTUSD_ADDRESS: address.optional(),
  // Circle testnet USDC, HTS 0.0.429274 (PE-D-009, PE-D-012)
  HEDERA_STABLECOIN_ADDRESS: address.prefault("0x0000000000000000000000000000000000068cda"),
  // Official ERC-8004 v2.0.0 registries on Hedera testnet (PE-D-007)
  ERC8004_IDENTITY_REGISTRY: address.prefault("0x8004A818BFB912233c491871b3d84c89A494BD9e"),
  ERC8004_REPUTATION_REGISTRY: address.prefault("0x8004B663056A597Dffe9eCcC1965A193B7388713"),
  ERC8004_VALIDATION_REGISTRY: address.prefault("0x8004Cb1BF31DAf7788923b405b754f57acEB4272"),

  // ENS on Sepolia (brief 4.2)
  SEPOLIA_RPC_URL: z.url().optional(),
  SEPOLIA_CHAIN_ID: z.coerce.number().int().default(11155111),
  ENS_PARENT_NAME: z.string().default("recourse-agents.eth"),
  // ENSv2 on Sepolia, official deployment sepolia-official-v1-20260525-r2 (ensdomains/contracts-v2, D-010)
  ENSV2_ETH_REGISTRAR: address.prefault("0x8c2e866b439358c41ae05de9cbe8a00bfefaffca"),
  ENSV2_VERIFIABLE_FACTORY: address.prefault("0xd2a632d8a8b67c2c4398c255cbd7af8dd7236198"),
  ENSV2_PERMISSIONED_RESOLVER_IMPL: address.prefault("0xdce5205a553573ffd47629327dddf36186022ffa"),
  ENSV2_ETH_REGISTRY: address.prefault("0xdedb92913a25abe1f7bcdd85d8a344a43b398b67"),
  ENSV2_USER_REGISTRY_IMPL: address.prefault("0x0f99e7ea74903afcb7224d0354fd7428a6f92917"),
  // Circle testnet USDC on Sepolia: pays the name registration
  SEPOLIA_USDC_ADDRESS: address.prefault("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238"),
  /** Our PermissionedResolver proxy, written by ens:setup --execute. */
  ENS_RESOLVER_ADDRESS: address.optional(),
  ENS_USER_REGISTRY_ADDRESS: address.optional(),
  // The ENSv2 contract set the official ENS app reads (D-020); the ENSV2_* keys above are the superseded r2 set.
  ENS_APP_REGISTRAR: address.prefault("0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3"),
  ENS_APP_FACTORY: address.prefault("0xDa70306C98E97eCe36F997a21368e53298572991"),
  ENS_APP_RESOLVER_IMPL: address.prefault("0x115eb53F0c60696633855F90b138178Fb40b2b2C"),
  ENS_APP_USER_REGISTRY_IMPL: address.prefault("0x0822d199699f0a9D378617817a1439663234a126"),
  ENS_APP_RESOLVER_ADDRESS: address.optional(),
  ENS_APP_USER_REGISTRY_ADDRESS: address.optional(),

  // Tachi on Bitcoin Signet (brief 4.3)
  TACHI_RPC_URL: z.url().default("https://rpc-signet.tachibtc.com"),
  TACHI_CHAIN_ID: z.coerce.number().int().default(0x54434849),
  TACHI_TESTUSD_ADDRESS: address.optional(),
  TACHI_ESCROW_ADDRESS: address.optional(),

  // One key per role (PE-D-011)
  DEPLOYER_PRIVATE_KEY: privateKey.optional(),
  BUYER_PRIVATE_KEY: privateKey.optional(),
  /** The hosted demo's second naive buyer, so the operator wallet never buys (architect, 2026-12-05). */
  BUYER2_PRIVATE_KEY: privateKey.optional(),
  DILIGENCE_PRIVATE_KEY: privateKey.optional(),
  PROBER_PRIVATE_KEY: privateKey.optional(),
  SHADY_PRIVATE_KEY: privateKey.optional(),
  JUDGE_PRIVATE_KEY: privateKey.optional(),
  ENS_OWNER_PRIVATE_KEY: privateKey.optional(),
  SCORER_PRIVATE_KEY: privateKey.optional(),
  TACHI_PRIVATE_KEY: privateKey.optional(),

  // Gemini (brief 4.4); the model name is config, never code
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  GEMINI_ENABLED: flag.prefault("false"),

  // Escrow terms
  ESCROW_FEE_BPS: z.coerce.number().int().min(0).max(200).default(100),
  ESCROW_FEE_RECIPIENT: address.optional(),
  ESCROW_DEADLINE_SECONDS: z.coerce.number().int().positive().default(600),
  ESCROW_REVIEW_WINDOW_SECONDS: z.coerce.number().int().positive().default(300),

  // Buyer spend firewall (brief 3.5)
  BUYER_PER_CALL_CAP: decimalAmount.default("0.5"),
  BUYER_DAILY_CAP: decimalAmount.default("5"),
  BUYER_MIN_GROUNDED_SCORE: z.coerce.number().min(0).max(100).default(40),
  BUYER_TOKEN_ALLOWLIST: addressList.prefault(""),
  BUYER_EVALUATOR_ALLOWLIST: addressList.prefault(""),
  BUYER_QUOTE_MEDIAN_MULTIPLIER: z.coerce.number().positive().default(5),

  // Sellers
  DILIGENCE_PRICE: decimalAmount.default("0.05"),
  PROBER_PRICE: decimalAmount.default("0.01"),
  DILIGENCE_BALANCE_FLOOR: decimalAmount.default("0.2"),
  AGENTS_PORT: port.default(8080),
  AGENTS_PUBLIC_URL: z.url().optional(),
  DATA_DIR: z.string().default(".recourse"),
  // Hosted stores on a free tier with no disk (D-008): Upstash Redis REST
  UPSTASH_REDIS_REST_URL: z.url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),

  // Scorer (PE-D-030)
  SCORER_IGNORE_FUNDERS: addressList.prefault(""),
  SCORER_DEMO_AGENT_EXEMPTIONS: addressList.prefault(""),

  // Sybil demo (PE-D-031: 20 reviewers)
  SYBIL_REVIEWER_COUNT: z.coerce.number().int().positive().default(20),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Parse environment variables. Empty values count as unset (an `.env` line like `HCS_TOPIC_ID=`),
 * values are trimmed, and unknown keys are dropped.
 */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    const trimmed = value?.trim();
    if (trimmed) cleaned[key] = trimmed;
  }
  const parsed = envSchema.safeParse(cleaned);
  if (!parsed.success) {
    // prettifyError names the key and the rule; values are not echoed for regex or refine failures.
    throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

/** Return a value that is optional in the schema but required by the caller, or throw naming the key. */
export function need<K extends keyof Env>(env: Env, key: K): NonNullable<Env[K]> {
  const value = env[key];
  if (value === undefined || value === null) {
    throw new Error(`${String(key)} is required for this command (set it in .env)`);
  }
  return value;
}
