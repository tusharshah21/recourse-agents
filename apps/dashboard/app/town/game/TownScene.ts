// The market town scene (brief 3.9), Phaser 4. A spectator view: it draws the agents and plays one animation per real
// chain event that React sends through the EventBus, then reports "done". It never reads the chain itself.
// Art: Kenney Tiny Town and Tiny Dungeon (CC0, docs/CREDITS.md), 16 px tiles drawn at 3x.
import * as Phaser from "phaser";
import { OPERATOR_BUYER_LABEL, REFUSED_BUYER_LABEL, type TownAgent, type TownEvent } from "../../../lib/town";
import { EventBus, type TownCast } from "../EventBus";

const S = 3;
const T = 16 * S;
export const WIDTH = 20 * T;
export const HEIGHT = 13 * T;

// Frames in the two 12 x 11 sheets.
const F = {
  grass: [0, 0, 0, 1, 0, 0, 2],
  plaza: [
    [12, 13, 14],
    [24, 25, 26],
    [36, 37, 38],
  ],
  trees: [4, 16, 5, 28, 3],
  roof: { red: [64, 65, 66], blue: [60, 61, 62] },
  wall: { wood: [84, 85, 84], stone: [88, 89, 88] },
  coin: 93,
  sack: 107,
  scroll: 106,
  chestShut: 89,
  chestOpen: 91,
  shield: 102,
  ghost: 121,
  role: { diligence: 84, prober: 112, shady: 111, judge: 96, buyer: 85 } as Record<string, number>,
  visitors: [98, 99, 100, 88, 86, 87],
};
const STALL_LEFT = [2, 6, 11, 15]; // tile columns of the four stalls (3 tiles wide)
const BUYER_SLOTS = [3, 7, 13, 17, 10, 5, 15]; // tile columns on the bottom row
const CHEST = { x: 10 * T, y: 8 * T };
const FONT = { fontFamily: "ui-monospace, monospace", fontSize: "13px", color: "#ffffff", stroke: "#1b1b1b", strokeThickness: 4 };

type Pt = { x: number; y: number };
const lower = (a: string) => a.toLowerCase();
const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;
const badgeColor = (score: number) => (score >= 60 ? 0x2f9e44 : score >= 40 ? 0xc08a1e : 0xc92a2a);

interface Badge {
  box: Phaser.GameObjects.Graphics;
  text: Phaser.GameObjects.Text;
  value: number;
  x: number;
  y: number;
}
interface Actor {
  sprite: Phaser.GameObjects.Sprite;
  home: Pt;
}

export class TownScene extends Phaser.Scene {
  private sellers = new Map<string, { agent: TownAgent; stall: Pt; actor: Actor; badge: Badge }>();
  private buyers = new Map<string, Actor>();
  private chest!: Phaser.GameObjects.Sprite;
  private spark!: Phaser.GameObjects.Particles.ParticleEmitter;
  private puff!: Phaser.GameObjects.Particles.ParticleEmitter;
  private links = { escrow: "", account: "" };
  private operator: string | null = null;

  constructor() {
    super("town");
  }

  preload() {
    this.load.spritesheet("town", "/town/tiny-town.png", { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet("dungeon", "/town/tiny-dungeon.png", { frameWidth: 16, frameHeight: 16 });
  }

  create() {
    this.drawGround();
    const g = this.add.graphics();
    g.fillStyle(0xffffff).fillRect(0, 0, 3, 3);
    g.generateTexture("px", 3, 3);
    g.destroy();
    this.chest = this.tile("dungeon", F.chestShut, CHEST.x, CHEST.y, 4);
    this.label(CHEST.x, CHEST.y + 0.85 * T, "escrow");
    this.clickable(this.chest, () => ({ title: "Recourse escrow on Hedera testnet", links: [{ label: "HashScan contract", href: this.links.escrow }] }));
    this.spark = this.add.particles(0, 0, "px", { speed: { min: 60, max: 170 }, lifespan: 650, scale: { start: 1.6, end: 0 }, tint: [0xffe066, 0xffffff, 0xffc93c], gravityY: 260, emitting: false }).setDepth(30);
    this.puff = this.add.particles(0, 0, "px", { speed: { min: 15, max: 55 }, lifespan: 800, alpha: { start: 0.8, end: 0 }, scale: { start: 3, end: 0.5 }, tint: 0xd0d0d0, emitting: false }).setDepth(30);

    const offs = [EventBus.on("cast", (c) => this.setCast(c)), EventBus.on("play", (e) => void this.play(e).finally(() => EventBus.emit("done", e.key)))];
    const off = () => offs.forEach((f) => f());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
    this.events.once(Phaser.Scenes.Events.DESTROY, off);
    EventBus.emit("ready", undefined);
  }

  // ---- the map ----

  private tile(sheet: string, frame: number, x: number, y: number, depth = 1) {
    return this.add.sprite(x, y, sheet, frame).setScale(S).setDepth(depth);
  }

  private label(x: number, y: number, text: string, size = 13) {
    return this.add.text(x, y, text, { ...FONT, fontSize: `${size}px` }).setOrigin(0.5).setDepth(6);
  }

  private drawGround() {
    for (let y = 0; y < 13; y++) for (let x = 0; x < 20; x++) this.tile("town", F.grass[(x * 7 + y * 13) % F.grass.length]!, x * T + T / 2, y * T + T / 2, 0);
    // The town square, a 9-slice of dirt (columns 7..12, rows 6..9).
    for (let y = 6; y <= 9; y++)
      for (let x = 7; x <= 12; x++) {
        const row = y === 6 ? 0 : y === 9 ? 2 : 1;
        const col = x === 7 ? 0 : x === 12 ? 2 : 1;
        this.tile("town", F.plaza[row]![col]!, x * T + T / 2, y * T + T / 2, 0);
      }
    const trees: Pt[] = [
      { x: 0, y: 1 },
      { x: 0, y: 4 },
      { x: 0, y: 7 },
      { x: 0, y: 10 },
      { x: 19, y: 1 },
      { x: 19, y: 4 },
      { x: 19, y: 7 },
      { x: 19, y: 10 },
      { x: 5, y: 7 },
      { x: 14, y: 7 },
      { x: 1, y: 12 },
      { x: 18, y: 12 },
    ];
    trees.forEach((p, i) => this.tile("town", F.trees[i % F.trees.length]!, p.x * T + T / 2, p.y * T + T / 2, 2));
  }

  private setCast(c: TownCast) {
    // Recast (a replay restarting) keeps the map and resets badges and visitors.
    this.links = c.links;
    this.operator = c.operator && lower(c.operator);
    for (const b of this.buyers.values()) b.sprite.destroy();
    this.buyers.clear();
    const sellers = c.agents.filter((a) => a.role !== "buyer").slice(0, STALL_LEFT.length);
    sellers.forEach((a, i) => {
      const existing = this.sellers.get(lower(a.address));
      const score = c.scores[lower(a.address)] ?? a.score;
      if (existing) return this.setBadge(existing.badge, score);
      const left = STALL_LEFT[i]!;
      const stall = { x: (left + 1.5) * T, y: 2 * T };
      const judge = a.role === "judge";
      const roof = judge ? F.roof.blue : F.roof.red;
      const wall = judge ? F.wall.stone : F.wall.wood;
      const parts = [0, 1, 2].flatMap((k) => [this.tile("town", roof[k]!, (left + k) * T + T / 2, 1.5 * T), this.tile("town", wall[k]!, (left + k) * T + T / 2, 2.5 * T)]);
      const sprite = this.tile("dungeon", F.role[a.role] ?? F.visitors[0]!, stall.x, 3.55 * T, 5);
      this.label(stall.x, 4.35 * T, a.ens ?? a.name, 12);
      if (a.role === "shady") this.label(stall.x, 4.75 * T, "DEMO ADVERSARY", 10).setColor("#ff8787");
      const badge = this.makeBadge(stall.x, 0.55 * T, score);
      const select = () => ({
        title: `${a.ens ?? a.name} (${a.role}), grounded score ${this.sellers.get(lower(a.address))!.badge.value.toFixed(1)}`,
        links: [...(a.links.ens ? [{ label: "ENS app", href: a.links.ens }] : []), { label: "HashScan account", href: a.links.account }],
      });
      [sprite, ...parts].forEach((o) => this.clickable(o, select));
      this.sellers.set(lower(a.address), { agent: a, stall, actor: { sprite, home: { x: stall.x, y: 3.55 * T } }, badge });
    });
    // Our own buyer agent gets the first slot; everyone else is placed when they first appear.
    for (const a of c.agents.filter((x) => x.role === "buyer")) this.buyerActor(a.address, F.role.buyer!, a.name);
  }

  private makeBadge(x: number, y: number, score: number): Badge {
    const box = this.add.graphics().setDepth(7);
    const text = this.add.text(x, y, "", { ...FONT, fontSize: "14px", strokeThickness: 0 }).setOrigin(0.5).setDepth(8);
    const b = { box, text, value: score, x, y };
    this.setBadge(b, score);
    return b;
  }

  private setBadge(b: Badge, score: number) {
    b.value = score;
    b.text.setText(`score ${score.toFixed(1)}`);
    b.box.clear().fillStyle(badgeColor(score)).fillRoundedRect(b.x - 50, b.y - 12, 100, 24, 8).lineStyle(2, 0x1b1b1b).strokeRoundedRect(b.x - 50, b.y - 12, 100, 24, 8);
  }

  private clickable(o: Phaser.GameObjects.Sprite, what: () => { title: string; links: { label: string; href: string }[] }) {
    o.setInteractive({ useHandCursor: true }).on("pointerdown", () => EventBus.emit("select", what()));
  }

  private buyerActor(address: string, frame: number, name?: string, title = name): Actor {
    const key = lower(address);
    const seller = this.sellers.get(key);
    if (seller) return seller.actor; // Diligence buys from its own stall
    const known = this.buyers.get(key);
    if (known) return known;
    const col = BUYER_SLOTS[this.buyers.size % BUYER_SLOTS.length]!;
    const home = { x: col * T, y: 11.4 * T };
    const sprite = this.tile("dungeon", frame, home.x, home.y, 5).setAlpha(0);
    const text = this.label(home.x, home.y + 0.8 * T, name ?? `visitor ${short(address)}`, 11);
    this.tweens.add({ targets: sprite, alpha: 1, duration: 300 });
    this.clickable(sprite, () => ({ title: title ?? `visitor ${address}`, links: [{ label: "HashScan account", href: `${this.links.account}${address}` }] }));
    sprite.once(Phaser.GameObjects.Events.DESTROY, () => text.destroy());
    const actor = { sprite, home };
    this.buyers.set(key, actor);
    return actor;
  }

  private visitor(address: string, name?: string, title?: string) {
    const frame = F.visitors[this.buyers.size % F.visitors.length]!;
    // Full labels are too wide for a buyer slot: the sprite gets a short name, its click title and the captions say it all.
    if (lower(address) === this.operator) [name, title] = ["naive demo buyer 2", OPERATOR_BUYER_LABEL];
    return this.buyerActor(address, frame, name, title);
  }

  // ---- motion helpers ----

  private wait(ms: number) {
    return new Promise<void>((r) => this.time.delayedCall(ms, r));
  }

  /** A parabolic hop from `from` to `to`, `height` px above the straight line at its middle. */
  private arc(o: Phaser.GameObjects.Components.Transform, from: Pt, to: Pt, height: number, duration: number, ease = "Sine.easeInOut") {
    return new Promise<void>((done) =>
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration,
        ease,
        onUpdate: (tw) => {
          const t = tw.getValue() ?? 0;
          o.setPosition(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - height * 4 * t * (1 - t));
        },
        onComplete: () => done(),
      }),
    );
  }

  private squash(o: Phaser.GameObjects.Sprite | Phaser.GameObjects.Text, base = S) {
    this.tweens.killTweensOf(o);
    o.setScale(base * 1.3, base * 0.7);
    this.tweens.add({ targets: o, scaleX: base, scaleY: base, duration: 260, ease: "Back.easeOut" });
  }

  private wobble(o: Phaser.GameObjects.Sprite) {
    this.tweens.add({ targets: o, angle: { from: -9, to: 9 }, duration: 70, yoyo: true, repeat: 3, onComplete: () => o.setAngle(0) });
  }

  private tweenBadge(b: Badge, to: number, duration: number) {
    const from = b.value;
    return new Promise<void>((done) =>
      this.tweens.addCounter({ from, to, duration, ease: "Cubic.easeOut", onUpdate: (tw) => this.setBadge(b, tw.getValue() ?? to), onComplete: () => (this.setBadge(b, to), done()) }),
    );
  }

  private where(address: string): Actor {
    return this.sellers.get(lower(address))?.actor ?? this.visitor(address);
  }

  // ---- one animation per chain event ----

  private async play(e: TownEvent) {
    const seller = this.sellers.get(lower(e.seller));
    if (!seller) return; // not one of the four stalls
    if (e.kind === "created") return this.created(e, seller);
    if (e.kind === "delivered") return this.delivered(e, seller);
    if (e.kind === "released") return this.released(e, seller);
    if (e.kind === "refunded") return this.refunded(e, seller);
    if (e.kind === "vouch") return this.vouch(seller);
    if (e.kind === "refusal") return this.refusal(e, seller);
  }

  /** JobCreated: a coin arcs from the buyer into the chest, which wobbles shut. */
  private async created(e: TownEvent, _s: { stall: Pt }) {
    const buyer = this.where(e.buyer);
    this.chest.setFrame(F.chestOpen);
    this.squash(this.chest);
    const coin = this.tile("town", F.coin, buyer.home.x, buyer.home.y, 20);
    await this.arc(coin, buyer.home, { x: CHEST.x, y: CHEST.y - 8 }, 110, 850);
    coin.destroy();
    this.chest.setFrame(F.chestShut);
    this.squash(this.chest);
    this.wobble(this.chest);
    this.spark.explode(4, CHEST.x, CHEST.y - 12);
    await this.wait(650);
  }

  /** Delivered: a parcel slides from the seller's stall to the buyer. */
  private async delivered(e: TownEvent, s: { actor: Actor }) {
    const buyer = this.where(e.buyer);
    const parcel = this.tile("town", F.sack, s.actor.home.x, s.actor.home.y + 10, 20);
    await this.arc(parcel, { x: s.actor.home.x, y: s.actor.home.y + 10 }, { x: buyer.home.x, y: buyer.home.y - 10 }, 28, 1000, "Cubic.easeOut");
    this.squash(parcel);
    this.squash(buyer.sprite);
    await this.wait(380);
    this.tweens.add({ targets: parcel, alpha: 0, duration: 250, onComplete: () => parcel.destroy() });
    await this.wait(250);
  }

  /** Released: the chest pops, coins arc to the seller with a sparkle, a receipt scroll rises. */
  private async released(e: TownEvent, s: { actor: Actor; badge: Badge }) {
    this.chest.setFrame(F.chestOpen);
    this.squash(this.chest);
    const to = { x: s.actor.home.x, y: s.actor.home.y - 6 };
    const flights = [0, 1, 2].map(async (i) => {
      await this.wait(i * 140);
      const coin = this.tile("town", F.coin, CHEST.x, CHEST.y, 20);
      await this.arc(coin, CHEST, to, 120, 800);
      coin.destroy();
      this.spark.explode(6, to.x, to.y);
    });
    const scroll = this.tile("town", F.scroll, CHEST.x, CHEST.y, 21).setAlpha(0);
    const word = this.label(CHEST.x, CHEST.y - 26, "receipt", 12).setAlpha(0).setDepth(21);
    this.tweens.add({ targets: [scroll, word], alpha: 1, y: "-=40", duration: 700, ease: "Back.easeOut" });
    await Promise.all(flights);
    this.squash(s.actor.sprite);
    if (e.scoreAfter !== undefined) await this.tweenBadge(s.badge, e.scoreAfter, 500);
    this.chest.setFrame(F.chestShut);
    this.tweens.add({ targets: [scroll, word], alpha: 0, duration: 400, onComplete: () => (scroll.destroy(), word.destroy()) });
    await this.wait(450);
  }

  /** Refunded: coins fly back to the buyer, a REFUNDED stamp slams on the stall, the badge drops. */
  private async refunded(e: TownEvent, s: { stall: Pt; badge: Badge }) {
    const buyer = this.where(e.buyer);
    this.chest.setFrame(F.chestOpen);
    this.squash(this.chest);
    await Promise.all(
      [0, 1, 2].map(async (i) => {
        await this.wait(i * 120);
        const coin = this.tile("town", F.coin, CHEST.x, CHEST.y, 20);
        await this.arc(coin, CHEST, { x: buyer.home.x, y: buyer.home.y - 8 }, 100, 760);
        coin.destroy();
      }),
    );
    this.squash(buyer.sprite);
    this.chest.setFrame(F.chestShut);
    const stamp = this.add
      .text(s.stall.x, s.stall.y + 0.9 * T, "REFUNDED", { ...FONT, fontSize: "26px", color: "#e03131", stroke: "#ffffff", strokeThickness: 6, fontStyle: "bold" })
      .setOrigin(0.5)
      .setDepth(40)
      .setAngle(-12)
      .setScale(2.6)
      .setAlpha(0);
    await new Promise<void>((done) => this.tweens.add({ targets: stamp, scale: 1, alpha: 1, duration: 170, ease: "Quad.easeIn", onComplete: () => done() }));
    this.cameras.main.shake(170, 0.006);
    this.puff.explode(12, s.stall.x, s.stall.y + 0.9 * T);
    this.squash(stamp, 1);
    if (e.scoreAfter !== undefined) await this.tweenBadge(s.badge, e.scoreAfter, 700);
    await this.wait(900);
    this.tweens.add({ targets: stamp, alpha: 0, duration: 450, onComplete: () => stamp.destroy() });
    await this.wait(300);
  }

  /** An ERC-8004 review with no receipt: a "+5" vouch bubble pops and fades as ignored; the badge stays flat. */
  private async vouch(s: { actor: Actor }) {
    const x = s.actor.home.x + Phaser.Math.Between(-60, 60);
    const y = s.actor.home.y + 1.7 * T;
    const ghost = this.tile("dungeon", F.ghost, x, y, 22).setAlpha(0);
    this.tweens.add({ targets: ghost, alpha: 0.85, y: y - 8, duration: 300 });
    const bubble = this.add.container(x, y - 46).setDepth(41).setScale(0);
    const g = this.add.graphics().fillStyle(0xffffff).fillRoundedRect(-30, -14, 60, 28, 10).lineStyle(2, 0x1b1b1b).strokeRoundedRect(-30, -14, 60, 28, 10);
    bubble.add([g, this.add.text(0, 0, "+5★", { ...FONT, color: "#2b8a3e", stroke: "#ffffff", strokeThickness: 0, fontSize: "16px", fontStyle: "bold" }).setOrigin(0.5)]);
    await new Promise<void>((done) => this.tweens.add({ targets: bubble, scale: 1, duration: 260, ease: "Back.easeOut", onComplete: () => done() }));
    this.tweens.add({ targets: bubble, y: "-=14", duration: 600, ease: "Sine.easeOut" });
    await this.wait(650);
    const ignored = this.label(x, y - 60, "ignored", 12).setColor("#cfcfcf").setDepth(42);
    this.puff.explode(10, x, y - 60);
    this.tweens.add({ targets: [bubble, ghost], alpha: 0, duration: 380 });
    this.tweens.add({ targets: ignored, alpha: 0, y: "-=12", delay: 450, duration: 450, onComplete: () => (ignored.destroy(), bubble.destroy(), ghost.destroy()) });
    await this.wait(700);
  }

  /** A buyer's firewall refuses before paying: a shield with an X, and the buyer turns away. */
  private async refusal(e: TownEvent, s: { actor: Actor }) {
    const buyer = this.sellers.get(lower(e.buyer))?.actor ?? this.visitor(e.buyer, "demo buyer 3", REFUSED_BUYER_LABEL);
    // The shield stands in front of the seller's stall; the buyer walks up to it, then turns back.
    const mid = { x: s.actor.home.x, y: s.actor.home.y + 1.5 * T };
    const near = { x: mid.x + (buyer.home.x < mid.x ? -0.9 : 0.9) * T, y: mid.y + 0.9 * T };
    buyer.sprite.setFlipX(near.x < buyer.home.x);
    await new Promise<void>((done) => this.tweens.add({ targets: buyer.sprite, x: near.x, y: near.y, duration: 600, ease: "Sine.easeInOut", onComplete: () => done() }));
    const shield = this.tile("dungeon", F.shield, mid.x, mid.y, 41).setScale(0);
    const x = this.add.graphics().setDepth(42).lineStyle(5, 0xe03131).lineBetween(mid.x - 22, mid.y - 22, mid.x + 22, mid.y + 22).lineBetween(mid.x + 22, mid.y - 22, mid.x - 22, mid.y + 22).setAlpha(0);
    await new Promise<void>((done) => this.tweens.add({ targets: shield, scale: S * 1.8, duration: 260, ease: "Back.easeOut", onComplete: () => done() }));
    this.tweens.add({ targets: x, alpha: 1, duration: 120 });
    this.puff.explode(8, mid.x, mid.y);
    await this.wait(500);
    buyer.sprite.setFlipX(!buyer.sprite.flipX);
    await new Promise<void>((done) => this.tweens.add({ targets: buyer.sprite, x: buyer.home.x, y: buyer.home.y, duration: 600, ease: "Sine.easeInOut", onComplete: () => done() }));
    buyer.sprite.setFlipX(false);
    this.tweens.add({ targets: [shield, x], alpha: 0, duration: 350, onComplete: () => (shield.destroy(), x.destroy()) });
    await this.wait(350);
  }
}
