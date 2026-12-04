import { getWorld } from "../../lib/data";
import { ConfigMissing } from "../ui";
import { Town } from "./Town";

export default function TownPage() {
  if (!getWorld()) return <ConfigMissing />;
  return (
    <>
      <h1>Market town</h1>
      <p className="muted">
        The same story as the other pages, drawn as a market square. Gamers already invented escrow (the Discord middleman) and reputation (vouches), and
        scammers broke both. Here the middleman is a contract that cannot run off, and a vouch only counts when it comes with a paid receipt. Every animation
        is a real transaction on Hedera testnet (or a real ERC-8004 review); click a stall or a character for its ENS name and HashScan account.
      </p>
      <Town />
      <p className="small muted">
        Coins into the chest: a buyer funds the escrow. Parcel: the seller delivers. Coins to the seller and a receipt: released. Coins back and a REFUNDED
        stamp: the verifier rejected the delivery, or nothing arrived. A ghost&apos;s &quot;+5&quot; bubble: an ERC-8004 review with no receipt behind it,
        which the grounded score ignores. Art: Kenney Tiny Town and Tiny Dungeon (CC0).
      </p>
    </>
  );
}
