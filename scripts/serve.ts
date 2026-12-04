// pnpm agents:serve: the hosted agents service on Hedera testnet (D-008): Diligence, Prober, Shady (demo adversary)
// and the verifier on one port, /health for the keep-alive pinger. Https only: no Q20 relaxation here.
// Stores: Upstash Redis when UPSTASH_REDIS_REST_URL is set (free host, no disk), else files under DATA_DIR.
// Everything else (scores, receipts, jobs) is rebuilt from the chain on every start.
import { join } from "node:path";
import { need } from "@recourse/shared";
import { loadWorld } from "@recourse/shared/world";
import { startTestnetAgents } from "./testnet/agents";
import { assertHedera, ROOT, testnet } from "./testnet/common";
import { publisher } from "./testnet/publish";

async function main() {
  const t = testnet();
  await assertHedera(t);
  const world = loadWorld(join(ROOT, ".recourse", "world.testnet.json"));
  if (!world) throw new Error("no world config: set RECOURSE_WORLD_JSON (the bootstrap's .recourse/world.testnet.json)");
  const publicUrl = need(t.env, "AGENTS_PUBLIC_URL");
  if (!publicUrl.startsWith("https://")) throw new Error("AGENTS_PUBLIC_URL must be https when hosted");
  const kv = t.env.UPSTASH_REDIS_REST_URL ? { url: t.env.UPSTASH_REDIS_REST_URL, token: need(t.env, "UPSTASH_REDIS_REST_TOKEN") } : undefined;
  const { agents, log } = await startTestnetAgents(t, world, {
    port: t.env.AGENTS_PORT,
    publicUrl,
    local: false,
    kv,
    dataDir: kv ? undefined : join(ROOT, t.env.DATA_DIR, "hosted"),
    logLevel: t.env.LOG_LEVEL,
  });
  log.info("hosted agents up", { stores: kv ? "upstash" : "files", endpoints: agents.endpoints });
  // HCS ledger and ENS scores (testnet:publish): once a minute after start, then every PUBLISH_MINUTES, one pass at a time.
  if (t.env.PUBLISH_MINUTES > 0) {
    const publish = publisher(t, world, log.child("publisher"));
    let running = false;
    const tick = () => {
      if (running) return;
      running = true;
      void publish(true).finally(() => (running = false));
    };
    setTimeout(tick, 60_000);
    setInterval(tick, t.env.PUBLISH_MINUTES * 60_000);
  }
  const stop = () => void agents.close().then(() => process.exit(0));
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
});
