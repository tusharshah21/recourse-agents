// GET /town/data: the market town's agents and real chain events (lib/town.ts) as JSON, polled by the town view.
import { getWorld, townData } from "../../../lib/data";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!getWorld()) return Response.json({ error: "Configuration missing: set RECOURSE_WORLD_JSON" }, { status: 503 });
  return Response.json(await townData(), { headers: { "cache-control": "no-store" } });
}
