// With PLACES_ON, /agents, /sybil, /feed, /pnl and /how open the town with that building's panel open; `?page` (the
// panel's frame, and anyone who wants the plain page) gets the page itself. Flag off: always the page.
import { getWorld } from "../../lib/data";
import { PLACES_ON, type Place } from "../../lib/town";
import { ConfigMissing } from "../ui";
import { Town } from "./Town";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function townFor(place: Place, searchParams: SearchParams) {
  if (!PLACES_ON || (await searchParams).page !== undefined) return null;
  return getWorld() ? <Town place={place} /> : <ConfigMissing />;
}
