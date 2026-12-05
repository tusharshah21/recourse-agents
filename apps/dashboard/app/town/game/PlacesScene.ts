// The town with one character per job and the pages as buildings (PLACES_ON). Same real chain events as TownScene,
// but each job gets its own buyer character that walks in at JobCreated, waits at the seller's stall while the job is
// open and walks off once it settles, so jobs that overlap in time stand in the town together. A marker follows the
// character the caption is about. Five Kenney buildings with an emblem each open the pages as in-game panels.
import * as Phaser from "phaser";
import { OPERATOR_BUYER_LABEL, PLACES, REFUSED_BUYER_LABEL, townLayout, type Place, type TownEvent } from "../../../lib/town";
import { EventBus, type SceneRects, type TownCast } from "../EventBus";
import { type Actor, F, FONT, hash, type Pt, S, T, TownScene, WIDTH } from "./TownScene";

const lower = (a: string) => a.toLowerCase();
const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;
const MAX_WALKERS = 6; // readability: the oldest waiting character leaves when a seventh arrives
const QUEUE_Y = 6.8 * T; // below the stall score cards, which are taller at 3x (two-line names)
const SLOTS = [
  { dx: 0, dy: 0 },
  { dx: -1.2, dy: 0.5 },
  { dx: 1.2, dy: 0.5 },
  { dx: -0.6, dy: 1.1 },
  { dx: 0.6, dy: 1.1 },
];
const BUYER_FRAMES = [85, 88, 98, 99, 100, 86, 87]; // one per buyer wallet, in order of first appearance
const GUIDE = { frame: 109, home: { x: 11.2 * T, y: 10.6 * T } };
const ROAD = [13, 37] as const; // the square's top and bottom edge tiles: a two-tile dirt road with grass borders
const GRASS = [0, 0, 0, 0, 1, 2]; // plain, tufts, flowers
const TALL_TREES = [[4, 16], [3, 15]]; // [top, bottom]: always both halves
const SMALL_TREES = [27, 28];
/** The canvas is in device pixels (PhaserTown), so the layout is too. */
const layout = (w: number, h: number) => townLayout(w, h, window.devicePixelRatio || 1);

// Buildings: [column, row, frame] tiles of Kenney Tiny Town, the door [column, row, shut, open], the emblem's row.
const BUILDINGS: { place: Place; top: number; tiles: [number, number, number][]; door: [number, number, number, number] }[] = [
  { place: "pnl", top: 10, tiles: [[1, 10, 60], [2, 10, 61], [3, 10, 62], [1, 11, 88], [3, 11, 88]], door: [2, 11, 89, 78] },
  { place: "feed", top: 10, tiles: [[5, 10, 64], [6, 10, 66], [5, 11, 84]], door: [6, 11, 85, 74] },
  { place: "how", top: 10, tiles: [[8, 10, 67], [9, 11, 83]], door: [8, 11, 85, 74] },
  {
    place: "agents",
    top: 9,
    tiles: [[12, 9, 52], [13, 9, 53], [14, 9, 54], [12, 10, 64], [13, 10, 65], [14, 10, 66], [12, 11, 84], [14, 11, 84]],
    door: [13, 11, 85, 74],
  },
  { place: "sybil", top: 8, tiles: [[17, 8, 63], [17, 9, 88], [17, 10, 77]], door: [17, 11, 89, 78] },
];

// Emblems, 12 x 12 art pixels on a dark sign: a $ coin (bank), an eye (watchtower), a scroll (ledger), an ID card
// (registry), a pinned paper (notice board).
const INK: Record<string, number> = { k: 0x1b1b1b, y: 0xffc93c, w: 0xffffff, b: 0x4dabf7, n: 0x8b5a2b, p: 0xf4e4bc, r: 0xe03131 };
const EMBLEMS: Record<Place, string[]> = {
  pnl: ["....kkkk....", "..kkyyyykk..", ".kyyyykyyyk.", ".kyykkkkkyk.", "kyykyykyyyyk", "kyyykkkkyyyk", "kyyyyykykyyk", ".kykkkkkkyk.", ".kyyyykyyyk.", "..kkyyyykk..", "....kkkk....", "............"],
  sybil: ["............", "............", "...kkkkkk...", ".kkwwwwwwkk.", "kwwwbbbbwwwk", "kwwbbkkbbwwk", "kwwbbkkbbwwk", "kwwwbbbbwwwk", ".kkwwwwwwkk.", "...kkkkkk...", "............", "............"],
  feed: ["kkkkkkkkkkkk", "knnnnnnnnnnk", "kkkkkkkkkkkk", ".kppppppppk.", ".kpkkkkkkpk.", ".kppppppppk.", ".kpkkkkkppk.", ".kppppppppk.", ".kpkkkkkkpk.", "kkkkkkkkkkkk", "knnnnnnnnnnk", "kkkkkkkkkkkk"],
  agents: ["............", "kkkkkkkkkkkk", "kbbbbbbbbbbk", "kwwwwwwwwwwk", "kwnnnwwwwwwk", "kwnpnwkkkkwk", "kwnnnwwwwwwk", "kwpppwkkkwwk", "kwwwwwwwwwwk", "kkkkkkkkkkkk", "............", "............"],
  how: [".....rr.....", "....rrrr....", ".....rr.....", "..kkkkkkkk..", "..kppppppk..", "..kpkkkkpk..", "..kppppppk..", "..kpkkkppk..", "..kppppppk..", "..kpkkkkpk..", "..kppppppk..", "..kkkkkkkk.."],
};

interface Walker {
  key: string;
  buyer: string;
  seller: string;
  slot: number;
  spot: Pt;
  /** Our own agent buying (Diligence buying a probe) walks back to its stall instead of off the map. */
  home: Pt | null;
  box: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  tag: Phaser.GameObjects.Text;
}
interface Building {
  door: Phaser.GameObjects.Sprite;
  shut: number;
  open: number;
  at: Pt;
}
type Focusable = { x: number; y: number; active: boolean };

export class PlacesScene extends TownScene {
  protected override trees: Pt[] = [
    { x: 0, y: 1 },
    { x: 0, y: 4 },
    { x: 19, y: 1 },
    { x: 19, y: 4 },
    { x: 0, y: 9 },
    { x: 19, y: 11 },
    { x: 0, y: 12 },
  ];
  private walkers = new Map<string, Walker>();
  private frames = new Map<string, number>();
  private names = new Map<string, string>();
  private cur: Walker | null = null;
  private focused: Focusable | null = null;
  private focusTag: Phaser.GameObjects.Text | null = null;
  private glow!: Phaser.GameObjects.Graphics;
  private arrow!: Phaser.GameObjects.Graphics;
  private guide!: Phaser.GameObjects.Sprite;
  private buildings = new Map<Place, Building>();
  private visiting: { place: Place; finish: () => void } | null = null;
  private opened: Building | null = null;
  private reduce = false;

  override create() {
    this.reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.glow = this.add.graphics().fillStyle(0xffe066, 0.55).fillEllipse(0, 0, 56, 20).lineStyle(3, 0xffd43b).strokeEllipse(0, 0, 56, 20).setDepth(4).setVisible(false);
    this.arrow = this.add.graphics().fillStyle(0xffd43b).lineStyle(3, 0x1b1b1b).fillTriangle(-10, -7, 10, -7, 0, 8).strokeTriangle(-10, -7, 10, -7, 0, 8).setDepth(45).setVisible(false);
    for (const b of BUILDINGS) this.building(b);
    this.guide = this.tile("dungeon", GUIDE.frame, GUIDE.home.x, GUIDE.home.y, 5);
    this.label(GUIDE.home.x, GUIDE.home.y + 0.75 * T, "guide", 11).setDepth(4);
    const offs = [
      EventBus.on("visit", (p) => this.visit(p)),
      EventBus.on("closed", () => this.close()),
      EventBus.on("rects", (reply) => reply(this.tourRects())),
      EventBus.on("highlight", (e) => {
        const w = this.walkers.get(lower(e.jobId ?? e.key));
        this.focusOn(w?.box ?? this.sellers.get(lower(e.seller))?.actor.sprite ?? null, w?.tag);
      }),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => offs.forEach((f) => f()));
    this.road();
    this.pondTexture();
    this.fit();
    this.drawScenery();
    // A resize moves the camera at once (the overlays follow in React) and redraws the scenery once it settles.
    this.scale.on(Phaser.Scale.Events.RESIZE, () => {
      this.fit();
      this.sceneryTimer?.remove();
      this.sceneryTimer = this.time.delayedCall(150, () => this.drawScenery());
    });
    super.create(); // last: it emits "ready", and React may start playing at once
  }

  // ---- the full-screen world: integer zoom, the map placed as townLayout says, scenery to the edges ----

  private scenery: Phaser.GameObjects.Layer | null = null;
  private sceneryTimer: Phaser.Time.TimerEvent | null = null;

  /** Camera: zoom k/S (k device px per art pixel), origin top-left, so world (0, 0) lands on the map's corner. */
  private fit() {
    const { k, ox, oy } = layout(this.scale.width, this.scale.height);
    const z = k / S;
    this.cameras.main.setOrigin(0, 0).setZoom(z).setScroll(-ox / z, -oy / z);
  }

  /** The road the buyers walk in on, rows 6 and 7, from the map's edges into the square (scenery carries it on). */
  private road() {
    for (let x = 0; x < 20; x++) {
      if (x >= 7 && x <= 12) continue;
      this.tile("town", ROAD[0], x * T + T / 2, 6 * T + T / 2, 0);
      this.tile("town", ROAD[1], x * T + T / 2, 7 * T + T / 2, 0);
    }
    // Open the square's sides where the road joins it.
    for (const x of [7, 12]) {
      this.tile("town", ROAD[0], x * T + T / 2, 6 * T + T / 2, 0);
      this.tile("town", 25, x * T + T / 2, 7 * T + T / 2, 0);
    }
  }

  /** Tiny Town has no water tiles: a 2 x 2-tile pond rasterised on the same 16 px art grid. */
  private pondTexture() {
    if (this.textures.exists("pond")) return;
    const g = this.add.graphics();
    for (let j = 0; j < 32; j++)
      for (let i = 0; i < 32; i++) {
        const d = ((i + 0.5 - 16) / 14.5) ** 2 + ((j + 0.5 - 16) / 11.5) ** 2;
        if (d > 1.15) continue;
        const c = d > 1 ? 0x2b3a4a : d > 0.78 ? 0x1c7ed6 : (i + 2 * j) % 11 === 0 && d < 0.5 ? 0xa5d8ff : 0x4dabf7;
        g.fillStyle(c).fillRect(i * S, j * S, S, S);
      }
    g.generateTexture("pond", 32 * S, 32 * S);
    g.destroy();
  }

  /** Decoration only, the same for the same tile every time: grass, flowers, trees, bushes, fences, ponds. */
  private drawScenery() {
    this.scenery?.destroy();
    const layer = this.add.layer().setDepth(-1);
    this.scenery = layer;
    // The visible tiles, from the layout (camera.worldView only updates at the next render).
    const { k, ox, oy } = layout(this.scale.width, this.scale.height);
    const px = 16 * k; // device px per tile
    const x0 = Math.floor(-ox / px) - 1;
    const y0 = Math.floor(-oy / px) - 1;
    const x1 = Math.ceil((this.scale.width - ox) / px);
    const y1 = Math.ceil((this.scale.height - oy) / px);
    const inMap = (x: number, y: number) => x >= 0 && x < 20 && y >= 0 && y < 13;
    const isRoad = (y: number) => y === 6 || y === 7;
    const taken = new Set<string>();
    // Decorations keep a one-tile clearing around the map and the road, and stay inside the drawn grass.
    const free = (x: number, y: number) =>
      !(x >= -1 && x <= 20 && y >= -1 && y <= 13) && !(y >= 5 && y <= 8) && !taken.has(`${x},${y}`) && x >= x0 && x <= x1 && y >= y0 && y <= y1;
    const use = (x: number, y: number) => taken.add(`${x},${y}`);
    const put = (frame: number, x: number, y: number) => {
      layer.add(this.add.sprite(x * T + T / 2, y * T + T / 2, "town", frame).setScale(S));
    };
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (inMap(x, y)) continue;
        if (isRoad(y)) {
          put(ROAD[y - 6]!, x, y);
          continue;
        }
        put(GRASS[Math.floor(hash(x, y, 1) * GRASS.length)]!, x, y);
      }
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (!free(x, y)) continue;
        const h = hash(x, y, 2);
        const pick = hash(x, y, 3);
        if (h < 0.03 && free(x + 1, y) && free(x, y + 1) && free(x + 1, y + 1)) {
          layer.add(this.add.image((x + 1) * T, (y + 1) * T, "pond"));
          for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) use(x + dx, y + dy);
        } else if (h < 0.05 && free(x + 1, y) && free(x + 2, y)) {
          [80, 81, 82].forEach((f, i) => (put(f, x + i, y), use(x + i, y)));
        } else if (h < 0.15 && free(x, y - 1)) {
          const [top, bottom] = TALL_TREES[pick < 0.6 ? 0 : 1]!;
          put(top!, x, y - 1);
          put(bottom!, x, y);
          use(x, y - 1);
          use(x, y);
        } else if (h < 0.21) put(SMALL_TREES[pick < 0.6 ? 0 : 1]!, x, y);
        else if (h < 0.26) put(5, x, y);
        else if (h < 0.275) put(29, x, y);
      }
  }

  override update(time: number) {
    const o = this.focused;
    const on = !!o?.active;
    this.glow.setVisible(on);
    this.arrow.setVisible(on);
    if (!o || !on) return;
    const bob = this.reduce ? 0 : Math.sin(time / 140) * 4;
    this.arrow.setPosition(o.x, o.y - 0.85 * T + bob);
    this.glow.setPosition(o.x, o.y + 0.42 * T).setAlpha(this.reduce ? 0.9 : 0.75 + 0.25 * Math.sin(time / 260));
  }

  /** The marker, the glow and a yellow name tag go to the character the caption (or a clicked log row) is about. */
  private focusOn(o: Focusable | null, tag?: Phaser.GameObjects.Text) {
    if (this.focusTag?.active) this.focusTag.setColor("#ffffff");
    this.focusTag = tag ?? null;
    tag?.setColor("#ffd43b");
    this.focused = o;
  }

  /** For the tour (read only): where the chest, Shady's stall and the five buildings are on screen, in CSS pixels. */
  private tourRects(): SceneRects {
    const cam = this.cameras.main; // origin top-left (fit), so screen = (world - scroll) * zoom, in device pixels
    const d = window.devicePixelRatio || 1;
    const screen = (x0: number, y0: number, x1: number, y1: number) => ({
      x: ((x0 - cam.scrollX) * cam.zoom) / d,
      y: ((y0 - cam.scrollY) * cam.zoom) / d,
      w: ((x1 - x0) * cam.zoom) / d,
      h: ((y1 - y0) * cam.zoom) / d,
    });
    const c = this.chest.getBounds();
    const shady = [...this.sellers.values()].find((s) => s.agent.role === "shady");
    const cols = BUILDINGS.flatMap((b) => [...b.tiles.map((t) => t[0]), b.door[0]]);
    return {
      chest: screen(c.left, c.top, c.right, c.bottom),
      // the house (rows 1 and 2) and the seller standing below it
      shady: shady ? screen(shady.stall.x - 1.5 * T, T, shady.stall.x + 1.5 * T, 4.1 * T) : null,
      // every building with its emblem
      buildings: screen(Math.min(...cols) * T, (Math.min(...BUILDINGS.map((b) => b.top)) - 1) * T, (Math.max(...cols) + 1) * T, 12 * T),
    };
  }

  // ---- buildings ----

  private building(b: (typeof BUILDINGS)[number]) {
    const tap = <O extends Phaser.GameObjects.Sprite>(o: O) => o.setInteractive({ useHandCursor: true }).on("pointerdown", () => this.visit(b.place));
    for (const [c, r, f] of b.tiles) tap(this.tile("town", f, c * T + T / 2, r * T + T / 2, 1));
    const [dc, dr, shut, open] = b.door;
    const door = this.tile("town", shut, dc * T + T / 2, dr * T + T / 2, 1);
    tap(door);
    const key = `emblem-${b.place}`;
    if (!this.textures.exists(key)) {
      const u = S; // one art pixel, as in the tiles, so the emblem sits on the same pixel grid
      const g = this.add.graphics();
      g.fillStyle(0xf1f3f5).fillRect(u, 0, 12 * u, 14 * u).fillRect(0, u, 14 * u, 12 * u);
      g.fillStyle(0x2b3a4a).fillRect(u, u, 12 * u, 12 * u);
      EMBLEMS[b.place].forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && g.fillStyle(INK[ch]!).fillRect((x + 1) * u, (y + 1) * u, u, u)));
      g.generateTexture(key, 14 * u, 14 * u);
      g.destroy();
    }
    // Centred on whole art pixels, its bottom two art pixels above the roof; static (no tween ever targets it).
    tap(this.add.sprite(PLACES[b.place].x * T, b.top * T - T / 2 - S, key).setDepth(7));
    this.buildings.set(b.place, { door, shut, open, at: { x: dc * T + T / 2, y: 11.75 * T } });
  }

  /** A building was clicked (or picked in the Places menu): the guide runs to its door, the door opens, the panel opens. */
  private visit(place: Place) {
    if (this.visiting) return this.visiting.finish(); // a second click skips the run
    const b = this.buildings.get(place)!;
    const open = () => {
      this.visiting = null;
      this.tweens.killTweensOf(this.guide);
      this.guide.setPosition(b.at.x, b.at.y);
      this.opened?.door.setFrame(this.opened.shut);
      b.door.setFrame(b.open);
      this.opened = b;
      EventBus.emit("open", place);
    };
    if (this.reduce) return open();
    this.visiting = { place, finish: open };
    const ms = Phaser.Math.Clamp(Phaser.Math.Distance.BetweenPoints(this.guide, b.at) / 0.9, 600, 1000);
    this.guide.setFlipX(b.at.x < this.guide.x);
    this.tweens.add({ targets: this.guide, x: b.at.x, y: b.at.y, duration: ms, ease: "Sine.easeInOut", onComplete: () => this.visiting?.place === place && open() });
  }

  private close() {
    this.opened?.door.setFrame(this.opened.shut);
    this.opened = null;
    this.guide.setFlipX(GUIDE.home.x < this.guide.x);
    if (this.reduce) this.guide.setPosition(GUIDE.home.x, GUIDE.home.y);
    else this.tweens.add({ targets: this.guide, x: GUIDE.home.x, y: GUIDE.home.y, duration: 500, ease: "Sine.easeInOut" });
  }

  // ---- one character per job ----

  protected override castBuyers(c: TownCast) {
    for (const w of this.walkers.values()) w.box.destroy();
    this.walkers.clear();
    this.focused = null;
    this.frames.clear();
    this.names.clear();
    for (const a of c.agents.filter((x) => x.role === "buyer")) this.names.set(lower(a.address), a.name);
    if (c.operator) this.names.set(lower(c.operator), "naive demo buyer 2");
  }

  private frameOf(buyer: string) {
    if (!this.frames.has(buyer)) this.frames.set(buyer, BUYER_FRAMES[this.frames.size % BUYER_FRAMES.length]!);
    return this.frames.get(buyer)!;
  }

  private walker(e: TownEvent, s: { stall: Pt; actor: Actor }): Walker {
    const key = lower(e.jobId ?? e.key);
    const known = this.walkers.get(key);
    if (known) return known;
    if (this.walkers.size >= MAX_WALKERS) this.leave(this.walkers.values().next().value!);
    const buyer = lower(e.buyer);
    const seller = lower(e.seller);
    const taken = new Set([...this.walkers.values()].filter((w) => w.seller === seller).map((w) => w.slot));
    const slot = SLOTS.findIndex((_, i) => !taken.has(i));
    const d = SLOTS[slot === -1 ? 0 : slot]!;
    const spot = { x: s.stall.x + d.dx * T, y: QUEUE_Y + d.dy * T };
    const own = this.sellers.get(buyer); // one of our sellers buying (Diligence buying a probe)
    const refused = e.kind === "refusal";
    const name = own?.agent.name ?? (refused ? "demo buyer 3" : (this.names.get(buyer) ?? short(e.buyer)));
    const frame = own ? (F.role[own.agent.role] ?? BUYER_FRAMES[0]!) : this.frameOf(buyer);
    const arriving = e.kind === "created" || refused;
    const below = own && { x: own.actor.home.x, y: QUEUE_Y }; // our seller steps out below its own card
    const start = !arriving ? spot : (below ?? { x: spot.x < WIDTH / 2 ? -0.6 * T : WIDTH + 0.6 * T, y: spot.y });
    const sprite = this.add.sprite(0, 0, "dungeon", frame).setScale(S);
    const tag = this.add.text(0, 0.8 * T, name, { ...FONT, fontSize: "11px" }).setOrigin(0.5);
    const box = this.add.container(start.x, start.y, [sprite, tag]).setDepth(5);
    if (!arriving || below || start.x < 0 || start.x > WIDTH) {
      box.setAlpha(0);
      this.tweens.add({ targets: box, alpha: 1, duration: 300 });
    }
    const title = own ? undefined : refused ? REFUSED_BUYER_LABEL : buyer === lower(this.operator ?? "") ? OPERATOR_BUYER_LABEL : this.names.has(buyer) ? undefined : `visitor ${e.buyer}`;
    this.clickable(sprite, () => (own || (this.ours.has(buyer) && !title) ? { kind: "agent", address: e.buyer } : { kind: "visitor", address: e.buyer, title: title ?? `visitor ${e.buyer}` }));
    const w: Walker = { key, buyer, seller, slot, spot, home: below || null, box, sprite, tag };
    this.walkers.set(key, w);
    return w;
  }

  private walk(w: Walker, to: Pt) {
    const ms = Phaser.Math.Clamp(Phaser.Math.Distance.BetweenPoints(w.box, to) / 0.45, 350, 1100);
    if (Math.abs(to.x - w.box.x) > 2) w.sprite.setFlipX(to.x < w.box.x);
    const step = this.reduce ? null : this.tweens.add({ targets: w.sprite, y: -4, duration: 120, yoyo: true, repeat: -1 });
    return new Promise<void>((done) =>
      this.tweens.add({
        targets: w.box,
        x: to.x,
        y: to.y,
        duration: ms,
        ease: "Sine.easeInOut",
        onComplete: () => {
          step?.remove();
          w.sprite.setY(0);
          done();
        },
      }),
    );
  }

  /** A settled job's character walks off the map (or back to its own stall) without holding up the next event. */
  private leave(w: Walker) {
    if (this.walkers.get(w.key) === w) this.walkers.delete(w.key);
    const to = w.home ?? { x: w.box.x < WIDTH / 2 ? -0.8 * T : WIDTH + 0.8 * T, y: w.box.y };
    void this.walk(w, to).then(() => this.tweens.add({ targets: w.box, alpha: 0, duration: 250, onComplete: () => w.box.destroy() }));
  }

  /** The base animations find the buyer through where(): during a job event that is this job's character. */
  protected override where(address: string): Actor {
    const w = this.cur;
    return w && w.buyer === lower(address) ? { sprite: w.sprite, home: w.spot } : super.where(address);
  }

  protected override async play(e: TownEvent) {
    const s = this.sellers.get(lower(e.seller));
    if (!s) return;
    if (e.kind === "vouch") {
      this.focusOn(s.actor.sprite);
      return this.vouch(s);
    }
    const w = this.walker(e, s);
    this.focusOn(w.box, w.tag);
    if (e.kind === "refusal") return this.refuse(w, s);
    if (e.kind === "created" && (w.box.x !== w.spot.x || w.box.y !== w.spot.y)) await this.walk(w, w.spot);
    this.cur = w; // set right before each base animation, which reads it synchronously
    if (e.kind === "created") return this.created(e, s);
    if (e.kind === "delivered") return this.delivered(e, s);
    if (e.kind === "released") await this.released(e, s);
    if (e.kind === "refunded") await this.refunded(e, s);
    this.leave(w);
  }

  /** A buyer's firewall refuses before paying: it walks up, a shield with an X appears, and it walks off. */
  private async refuse(w: Walker, s: { actor: Actor }) {
    const mid = { x: s.actor.home.x, y: s.actor.home.y + 3.2 * T };
    await this.walk(w, { x: mid.x + (w.box.x < mid.x ? -0.9 : 0.9) * T, y: mid.y + 0.9 * T });
    const shield = this.tile("dungeon", F.shield, mid.x, mid.y, 41).setScale(0);
    const x = this.add.graphics().setDepth(42).lineStyle(5, 0xe03131).lineBetween(mid.x - 22, mid.y - 22, mid.x + 22, mid.y + 22).lineBetween(mid.x + 22, mid.y - 22, mid.x - 22, mid.y + 22).setAlpha(0);
    await new Promise<void>((done) => this.tweens.add({ targets: shield, scale: S * 1.8, duration: 260, ease: "Back.easeOut", onComplete: () => done() }));
    this.tweens.add({ targets: x, alpha: 1, duration: 120 });
    this.puff.explode(8, mid.x, mid.y);
    await this.wait(700);
    this.leave(w);
    this.tweens.add({ targets: [shield, x], alpha: 0, delay: 400, duration: 350, onComplete: () => (shield.destroy(), x.destroy()) });
  }
}

