// The only link between React and the Phaser scene (brief 3.9): React feeds real chain events in, the scene reports
// its loading progress, when it is ready, when an animation finished and what was clicked. No Phaser import, so it is
// safe during SSR.
import type { TownAgent, TownEvent } from "../../lib/town";

export interface TownCast {
  agents: TownAgent[];
  /** HashScan links: the escrow contract, and the prefix an account id or address is appended to. */
  links: { escrow: string; account: string };
  /** The escrow's fee recipient (our deployer), named instead of shown as a visitor. */
  operator: string | null;
}
/** What was clicked: one of our agents (by address), the escrow chest, or a visitor (buyer wallet). */
export type Selection = { kind: "agent"; address: string } | { kind: "escrow" } | { kind: "visitor"; address: string; title: string };

type Events = { progress: number; ready: undefined; cast: TownCast; play: TownEvent; done: string; select: Selection };

const target = new EventTarget();
export const EventBus = {
  emit<K extends keyof Events>(type: K, detail: Events[K]) {
    target.dispatchEvent(new CustomEvent(type, { detail }));
  },
  on<K extends keyof Events>(type: K, fn: (detail: Events[K]) => void) {
    const h = (e: Event) => fn((e as CustomEvent<Events[K]>).detail);
    target.addEventListener(type, h);
    return () => target.removeEventListener(type, h);
  },
};
