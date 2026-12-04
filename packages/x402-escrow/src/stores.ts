import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { Address, Hex } from "viem";
import type { EscrowRequirement } from "./wire";

/**
 * One purchase decision (PE-D-005). The nonce, and so the jobId, is fixed when the intent is created and never
 * changes across retries: a retried purchase finds its own job onchain instead of paying again.
 */
export interface PurchaseIntent {
  id: string;
  createdAt: number;
  updatedAt: number;
  buyer: Address;
  url: string;
  requirement: EscrowRequirement;
  nonce: Hex;
  jobId: Hex;
  status: "pending" | "funded" | "delivered" | "disputed" | "released" | "refunded" | "awaiting-refund";
  createTx?: Hex;
  settleTx?: Hex;
  note?: string;
}

export interface IntentStore {
  put(intent: PurchaseIntent): Promise<void>;
  get(id: string): Promise<PurchaseIntent | null>;
  list(): Promise<PurchaseIntent[]>;
}

/** A delivered response kept so a restarted seller serves the committed body and never redoes work (PE-D-026). */
export interface DeliveryRecord {
  jobId: Hex;
  resource: string;
  bodyBase64: string;
  responseHash: Hex;
  deliveryTx?: Hex;
  createdAt: number;
}

export interface DeliveryStore {
  put(record: DeliveryRecord): Promise<void>;
  get(jobId: Hex): Promise<DeliveryRecord | null>;
}

/** Money spent by intents created since `sinceMs` (refunded money came back and does not count). */
export async function spentSince(store: IntentStore, sinceMs: number): Promise<bigint> {
  let total = 0n;
  for (const i of await store.list()) {
    if (i.createdAt < sinceMs || i.status === "refunded" || i.status === "pending") continue;
    total += BigInt(i.requirement.amount);
  }
  return total;
}

class MemoryStore<T> {
  protected readonly items = new Map<string, T>();
  put(key: string, value: T): Promise<void> {
    this.items.set(key, structuredClone(value));
    return Promise.resolve();
  }
  get(key: string): Promise<T | null> {
    const v = this.items.get(key);
    return Promise.resolve(v === undefined ? null : structuredClone(v));
  }
  list(): Promise<T[]> {
    return Promise.resolve([...this.items.values()].map((v) => structuredClone(v)));
  }
}

/** Run synchronous file work so that any throw arrives as a rejected promise. */
function attempt<T>(fn: () => T): Promise<T> {
  try {
    return Promise.resolve(fn());
  } catch (e) {
    return Promise.reject(e instanceof Error ? e : new Error(String(e)));
  }
}

/** One JSON file per key, written atomically (temp file + rename), so a crash never leaves half a record. */
class FileStore<T> {
  constructor(private readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }
  private path(key: string) {
    if (!/^[0-9a-zA-Z_-]+$/.test(key)) throw new Error(`unsafe store key ${key}`);
    return join(this.dir, `${key}.json`);
  }
  put(key: string, value: T): Promise<void> {
    return attempt(() => {
      const path = this.path(key);
      writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2));
      renameSync(`${path}.tmp`, path);
    });
  }
  get(key: string): Promise<T | null> {
    return attempt(() => {
      const path = this.path(key);
      return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : null;
    });
  }
  list(): Promise<T[]> {
    return attempt(() =>
      readdirSync(this.dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(readFileSync(join(this.dir, f), "utf8")) as T),
    );
  }
}

/** Upstash Redis REST credentials: the hosted backend on a free tier with no persistent disk (D-008). */
export interface Upstash {
  url: string;
  token: string;
  fetchImpl?: typeof fetch;
}

/** One Redis hash per store, spoken over Upstash's REST API with fetch (no client library). */
class UpstashHash<T> {
  constructor(
    private readonly kv: Upstash,
    private readonly hash: string,
  ) {}
  private async cmd(...args: string[]): Promise<unknown> {
    const res = await (this.kv.fetchImpl ?? fetch)(this.kv.url, {
      method: "POST",
      headers: { authorization: `Bearer ${this.kv.token}`, "content-type": "application/json" },
      body: JSON.stringify(args),
    });
    const body = (await res.json().catch(() => ({}))) as { result?: unknown; error?: string };
    if (!res.ok || body.error) throw new Error(`upstash ${args[0]} ${this.hash} failed: ${res.status} ${body.error ?? ""}`.trim());
    return body.result;
  }
  async put(key: string, value: T): Promise<void> {
    await this.cmd("HSET", this.hash, key, JSON.stringify(value));
  }
  async get(key: string): Promise<T | null> {
    const v = await this.cmd("HGET", this.hash, key);
    return typeof v === "string" ? (JSON.parse(v) as T) : null;
  }
  async list(): Promise<T[]> {
    return ((await this.cmd("HVALS", this.hash)) as string[]).map((v) => JSON.parse(v) as T);
  }
}

export class UpstashIntentStore implements IntentStore {
  private readonly s: UpstashHash<PurchaseIntent>;
  constructor(kv: Upstash, hash: string) {
    this.s = new UpstashHash(kv, hash);
  }
  put = (i: PurchaseIntent) => this.s.put(i.id, i);
  get = (id: string) => this.s.get(id);
  list = () => this.s.list();
}

export class UpstashDeliveryStore implements DeliveryStore {
  private readonly s: UpstashHash<DeliveryRecord>;
  constructor(kv: Upstash, hash: string) {
    this.s = new UpstashHash(kv, hash);
  }
  put = (r: DeliveryRecord) => this.s.put(r.jobId, r);
  get = (jobId: Hex) => this.s.get(jobId);
}

export class MemoryIntentStore implements IntentStore {
  private readonly s = new MemoryStore<PurchaseIntent>();
  put = (i: PurchaseIntent) => this.s.put(i.id, i);
  get = (id: string) => this.s.get(id);
  list = () => this.s.list();
}

export class FileIntentStore implements IntentStore {
  private readonly s: FileStore<PurchaseIntent>;
  constructor(dir: string) {
    this.s = new FileStore(dir);
  }
  put = (i: PurchaseIntent) => this.s.put(i.id, i);
  get = (id: string) => this.s.get(id);
  list = () => this.s.list();
}

export class MemoryDeliveryStore implements DeliveryStore {
  private readonly s = new MemoryStore<DeliveryRecord>();
  put = (r: DeliveryRecord) => this.s.put(r.jobId, r);
  get = (jobId: Hex) => this.s.get(jobId);
}

export class FileDeliveryStore implements DeliveryStore {
  private readonly s: FileStore<DeliveryRecord>;
  constructor(dir: string) {
    this.s = new FileStore(dir);
  }
  put = (r: DeliveryRecord) => this.s.put(r.jobId, r);
  get = (jobId: Hex) => this.s.get(jobId);
}
