// Prober: a paid check that an agent's endpoint is live, quotes sane escrow terms, and pays the address the
// directory names for it (brief 3.7). Diligence buys these.
import { SCHEMA, type Directory, type ProberCheck } from "@recourse/shared";
import { escrowRequirement, hashSpec, paymentRequired, type PaidRoute } from "@recourse/x402-escrow";
import { getAddress, isAddress } from "viem";
import { z } from "zod";
import { safeFetch } from "./safe-fetch";

export interface ProberDeps {
  directory: Directory;
  chainId: number;
  price: bigint;
  /** A quote above this is not sane. */
  maxSanePrice: bigint;
  allowLocal: boolean;
  now?: () => number;
}

const index = z.object({ routes: z.array(z.object({ path: z.string(), minPrice: z.string() })).min(1) });

export function proberRoute(d: ProberDeps): PaidRoute {
  return {
    path: "/check/:target",
    schema: SCHEMA.proberCheck,
    description: "Liveness, 402 terms and payee check for one agent",
    price: () => d.price,
    minPrice: d.price,
    handle: ({ params }) => probe(d, params.target!),
  };
}

export async function probe(d: ProberDeps, target: string): Promise<ProberCheck> {
  const now = d.now ?? Date.now;
  const rec = await d.directory.resolve(target);
  if (!rec && !isAddress(target, { strict: false })) throw new Error(`unknown agent ${target}`);
  const address = rec?.address ?? getAddress(target);
  const out: ProberCheck = {
    schema: SCHEMA.proberCheck,
    target,
    address,
    endpoint: rec?.endpoint ?? null,
    live: false,
    latencyMs: null,
    quote: null,
    payeeMatches: null,
    priceSane: null,
    notes: [],
    checkedAt: Math.floor(now() / 1000),
  };
  if (!rec?.endpoint) {
    out.notes.push("no registered endpoint");
    return out;
  }
  const base = rec.endpoint.replace(/\/$/, "");
  const get = (url: string) => safeFetch(url, { allowLocal: d.allowLocal, timeoutMs: 5000 });

  let routes: z.infer<typeof index>["routes"];
  try {
    const t0 = now();
    const res = await get(`${base}/`);
    out.latencyMs = now() - t0;
    out.live = res.status === 200;
    if (!out.live) {
      out.notes.push(`index answered ${res.status}`);
      return out;
    }
    routes = index.parse(JSON.parse(res.body.toString("utf8"))).routes;
  } catch (e) {
    out.notes.push(`not reachable or no service index: ${(e as Error).message}`);
    return out;
  }

  // Ask the first route for terms about the agent itself; an honest seller answers 402 with escrow terms.
  const route = routes[0]!;
  try {
    const res = await get(base + route.path.replace(/:\w+/g, address));
    if (res.status !== 402) {
      out.notes.push(`${route.path} answered ${res.status}, expected 402`);
      return out;
    }
    const body = paymentRequired.parse(JSON.parse(res.body.toString("utf8")));
    const r = body.accepts.map((a) => escrowRequirement.safeParse(a)).find((p) => p.success && p.data.chainId === d.chainId)?.data;
    if (!r) {
      out.notes.push(`no escrow terms for chain ${d.chainId}`);
      return out;
    }
    out.quote = { amount: r.amount, token: r.token, seller: r.seller, escrow: r.escrow };
    out.payeeMatches = getAddress(r.seller) === address;
    const consistent = hashSpec(r.spec) === r.specHash && r.spec.amount === r.amount && getAddress(r.spec.seller) === getAddress(r.seller);
    out.priceSane = consistent && BigInt(r.amount) <= d.maxSanePrice;
    if (!consistent) out.notes.push("terms do not match their own spec hash");
    if (!out.payeeMatches) out.notes.push(`quotes payee ${r.seller}, directory says ${address}`);
  } catch (e) {
    out.notes.push(`terms unreadable: ${(e as Error).message.slice(0, 200)}`);
  }
  return out;
}
