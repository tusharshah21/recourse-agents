// The front door: the market town (Town.tsx). The tables live under "Under the hood" (/agents, /sybil, /feed, /pnl, /how).
import { getWorld } from "../lib/data";
import { Town } from "./town/Town";
import { ConfigMissing } from "./ui";

export default function HomePage() {
  if (!getWorld()) return <ConfigMissing />;
  return <Town />;
}
