// pnpm testnet:world-json [--demo-token]: the world config to paste into RECOURSE_WORLD_JSON on Render and Vercel.
// Records the hosted endpoints (AGENTS_PUBLIC_URL) in .recourse/world.testnet.json, then writes
// .recourse/world.hosted.json: the same world, with the D-012 demo token in place of USDC when --demo-token is given
// (the hosted agents quote, and the scorer counts, whatever token the world names). Addresses and URLs only.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { need } from "@recourse/shared";
import { readWorld } from "@recourse/shared/world";
import { DEMO_TOKEN, ROOT, testnet, TOKEN_LABEL } from "./common";

const t = testnet();
const path = join(ROOT, ".recourse", "world.testnet.json");
const world = readWorld(path);
if (!world) throw new Error(".recourse/world.testnet.json is missing: run pnpm testnet:bootstrap --execute first");
const base = need(t.env, "AGENTS_PUBLIC_URL").replace(/\/$/, "");
if (!base.startsWith("https://")) throw new Error("AGENTS_PUBLIC_URL must be https");
for (const a of world.agents) a.endpoint = a.role === "buyer" ? null : `${base}/${a.name}`;
world.hcsTopic = t.env.HCS_TOPIC_ID ?? world.hcsTopic; // the ledger topic, from pnpm testnet:hcs --execute
world.hcsDecisionsTopic = t.env.HCS_DECISIONS_TOPIC_ID ?? world.hcsDecisionsTopic; // pnpm testnet:hcs --decisions --execute
writeFileSync(path, JSON.stringify(world, null, 2));
const hosted = DEMO_TOKEN ? { ...world, token: t.token, tokenSymbol: TOKEN_LABEL } : world;
const out = join(ROOT, ".recourse", "world.hosted.json");
writeFileSync(out, JSON.stringify(hosted));
console.log(`endpoints set to ${base}/<agent>; token ${hosted.tokenSymbol} ${hosted.token}`);
console.log(`paste the contents of ${out} into RECOURSE_WORLD_JSON (WSL: cat ${out})`);
