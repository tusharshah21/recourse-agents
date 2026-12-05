"use client";
// The home page: the market town (brief 3.9). Polls /town/data, feeds real chain events to the scene one at a time
// through the EventBus, and draws everything that must stay readable as HTML over the canvas: the stall score cards,
// the caption, the loading screen, the first-visit intro, the side panel and the event log. Nothing is ever invented.
// Modes: default, a looping replay of the latest real run (after the latest Sybil attack when that came first,
// replayPlan); `?live`, only new events; `?replay=N`, the last N events (the old /town?replay=N links).
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { OPERATOR_BUYER_LABEL, PLACES, PLACES_ON, REFUSED_BUYER_LABEL, TOUR_ON, devicePx, townLayout, townStart, type Place, type ReplaySegment, type Standing, type TownAgent, type TownData, type TownEvent } from "../../lib/town";
import { Ensip25Tag } from "../ensip25";
import { EventBus, type Selection } from "./EventBus";
import { Tour, tourDone } from "./Tour";

const PhaserTown = dynamic(() => import("./PhaserTown"), { ssr: false, loading: () => null });
const POLL_MS = 10_000;
const INTRO_KEY = "recourse.intro.seen";
const ART = { w: 320, h: 208 }; // the map in 16 px art pixels (20 x 13 tiles)
const RESERVED = 112; // px above and below the stage: top bar, mode bar, margins
const STALL_X = [3.5, 7.5, 12.5, 16.5]; // stall centres in tiles, as in TownScene
const OVERLAP_BLOCKS = 1; // with PLACES_ON, job events in the same or the next block (Shady's two scams) start together

type Mode = { kind: "plan" } | { kind: "live" } | { kind: "last"; n: number };
interface Line {
  key: string;
  text: string;
  href: string | null;
  tone: "good" | "bad" | "muted" | "";
}

const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;
const when = (ms: number | null) =>
  ms === null ? "time unknown" : `${new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" })} UTC`;
const usd = (v: number | null) => (v === null ? "n/a" : `$${v < 0.01 ? v.toFixed(4) : v.toFixed(2)}`);
const tone = (score: number) => (score >= 60 ? "good" : score >= 40 ? "warn" : "bad");
const storage = {
  seen: () => {
    try {
      return window.localStorage.getItem(INTRO_KEY) === "1";
    } catch {
      return false;
    }
  },
  markSeen: () => {
    try {
      window.localStorage.setItem(INTRO_KEY, "1");
    } catch {
      // private mode or storage blocked: the intro shows again next time
    }
  },
};

// The tour pauses the replay: the queue waits before its next event (and its fallback timer does not run out),
// and the scene freezes mid-animation; resuming lets both go on from where they were.
let gate: { wait: Promise<void>; open: () => void } | null = null;
const pauseReplay = () => {
  if (gate) return;
  let open = () => {};
  const wait = new Promise<void>((r) => (open = r));
  gate = { wait, open };
  EventBus.emit("pause", true);
};
const resumeReplay = () => {
  const g = gate;
  gate = null;
  EventBus.emit("pause", false);
  g?.open();
};
const unpaused = () => gate?.wait ?? Promise.resolve();

function naming(d: TownData) {
  const amount = (units: string) => `${(Number(units) / 10 ** d.tokenDecimals).toString()} ${d.tokenSymbol}`;
  const who = (a: string) => d.agents.find((x) => x.address.toLowerCase() === a.toLowerCase())?.name ?? (a.toLowerCase() === d.operator?.toLowerCase() ? OPERATOR_BUYER_LABEL : `visitor ${short(a)}`);
  return { amount, who };
}

function describe(e: TownEvent, d: TownData): Line {
  const { amount, who } = naming(d);
  const amt = e.amount ? amount(e.amount) : "";
  const score = e.scoreBefore !== undefined && e.scoreAfter !== undefined ? `; ${who(e.seller)}'s grounded score ${e.scoreBefore} to ${e.scoreAfter}` : "";
  const href = e.link ?? (e.tx ? `${d.links.tx}${e.tx}` : null);
  const text = {
    created: `${who(e.buyer)} paid ${amt} into escrow to hire ${who(e.seller)}`,
    delivered: `${who(e.seller)} delivered to ${who(e.buyer)}; the escrow holds the money until it is checked`,
    released: `Escrow released ${amt} to ${who(e.seller)}, paid by ${who(e.buyer)}${score}`,
    refunded: `${who(e.buyer)} paid ${who(e.seller)} ${amt}: REFUNDED (${e.reason ?? "refund"})${score}`,
    vouch: `Fake review: ${short(e.buyer)} gave ${who(e.seller)} ${e.value ?? "?"}/100 on ERC-8004. Raw score ${e.rawAfter?.toFixed(1) ?? "?"} from ${e.reviewsAfter ?? "?"} review${e.reviewsAfter === 1 ? "" : "s"}; grounded score unchanged (ignored: ${e.reason ?? "no receipt"})`,
    refusal: `${REFUSED_BUYER_LABEL} refused to pay ${who(e.seller)} before any money moved (${e.reason ?? "firewall"})`,
  }[e.kind];
  const t = e.kind === "refunded" || e.kind === "refusal" ? "bad" : e.kind === "released" ? "good" : e.kind === "vouch" ? "muted" : "";
  return { key: e.key, text, href, tone: t };
}

const withScores = (all: Record<string, Standing>, seg: ReplaySegment) =>
  Object.fromEntries(Object.entries(all).map(([a, s]) => [a, { ...s, ...seg.scores[a] }]));

function modeFromUrl(): Mode {
  const q = new URLSearchParams(window.location.search);
  if (q.has("live")) return { kind: "live" };
  const n = q.get("replay");
  if (n !== null) return { kind: "last", n: Math.max(1, Math.floor(Number(n)) || 20) };
  return { kind: "plan" };
}

/** `place`: a deep link (/sybil and the rest, with PLACES_ON) opens the town with that building's panel open. */
export function Town({ place = null }: { place?: Place | null }) {
  const [panel, setPanel] = useState<Place | null>(place);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [data, setData] = useState<TownData | null>(null);
  const [standing, setStanding] = useState<Record<string, Standing>>({});
  const [progress, setProgress] = useState(0);
  const [started, setStarted] = useState(false);
  const [intro, setIntro] = useState(false);
  const [segment, setSegment] = useState<ReplaySegment | null>(null);
  const [caption, setCaption] = useState<Line | null>(null);
  const [log, setLog] = useState<Line[]>([]);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [k, setK] = useState(3);
  const [margin, setMargin] = useState(0); // px beside the stage, where the event log sits when it fits
  const [pos, setPos] = useState({ ox: 0, oy: 0 }); // PLACES_ON: where the map sits in the full-screen canvas
  const [tour, setTour] = useState(false);
  const [toured, setToured] = useState(false);
  const startRef = useRef<() => void>(() => {});
  const introDone = useRef(false);

  // Stage size: the largest whole multiple of the art that fits the window (crisp pixels), at least 2x.
  useEffect(() => {
    const fit = () => {
      if (PLACES_ON) {
        // Full screen: the same layout the scene's camera uses, so the overlays sit exactly over the map.
        // In device pixels like the scene's camera, then back to CSS pixels (k may be fractional in CSS, e.g. 3.2 at 125%).
        const d = window.devicePixelRatio || 1;
        const l = townLayout(devicePx(window.innerWidth, d), devicePx(window.innerHeight, d), d);
        setK(l.k / d);
        setPos({ ox: l.ox / d, oy: l.oy / d });
        setMargin(l.ox / d - 24);
        return;
      }
      const next = Math.max(2, Math.min(6, Math.floor(Math.min((window.innerWidth - 32) / ART.w, (window.innerHeight - RESERVED) / ART.h))));
      setK(next);
      setMargin((window.innerWidth - ART.w * next) / 2 - 24);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    const m = modeFromUrl();
    setMode(m);
    introDone.current = storage.seen();
    setIntro(!introDone.current);
    let stopped = false;
    let ready = false;
    let data: TownData | null = null;
    const seen = new Set<string>();
    const queue: TownEvent[] = [];
    let playing = false;

    const fetchData = async (): Promise<TownData> => {
      const r = await fetch("/town/data", { cache: "no-store" });
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `town data: HTTP ${r.status}`);
      return (await r.json()) as TownData;
    };
    const waitDone = (key: string) =>
      new Promise<void>((resolve) => {
        const off = EventBus.on("done", (k) => k === key && (off(), clearTimeout(t), resolve()));
        // The fallback does not run out while the tour has the replay paused: it starts again on resume.
        const arm = (): ReturnType<typeof setTimeout> => setTimeout(() => (gate ? void unpaused().then(() => (t = arm())) : (off(), resolve())), 8000);
        let t = arm();
      });
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const idle = (d: TownData) =>
      setCaption({ key: "live", text: `Live: watching Hedera testnet for the next real transaction (checked every 10 s). Last one: ${when(d.lastEventAt)}.`, href: null, tone: "muted" });

    const begin = () => {
      if (!ready || !data) return;
      const d = data;
      const replayQueue = m.kind === "live" ? null : m.kind === "last" ? d.events.slice(-m.n) : d.events.filter((e) => d.replay.keys.includes(e.key));
      const start = townStart(d, replayQueue);
      EventBus.emit("cast", { agents: d.agents, links: { escrow: d.links.escrow, account: d.links.account }, operator: d.operator });
      // A planned replay starts each segment from the grounded scores at that segment's own time.
      const first = m.kind === "plan" ? d.replay.segments[0] : undefined;
      setStanding(first ? withScores(start.standing, first) : start.standing);
      setStarted(true);
      if (!introDone.current) return; // the queue starts once the intro is dismissed
      for (const e of d.events) seen.add(e.key);
      queue.push(...start.queue);
      if (m.kind === "live") idle(d);
      void drain();
    };
    startRef.current = begin;

    // After an animation, the seller's card takes the values that event left behind (a changed number flashes).
    const settle = (e: TownEvent) => {
      if (e.scoreAfter === undefined && e.rawAfter === undefined) return;
      const key = e.seller.toLowerCase();
      setStanding((all) => {
        const s = all[key];
        if (!s) return all;
        const next = { ...s };
        if (e.scoreAfter !== undefined) [next.score, next.label] = [e.scoreAfter, e.labelAfter ?? next.label];
        if (e.rawAfter !== undefined && e.reviewsAfter !== undefined) [next.raw, next.reviews] = [e.rawAfter, e.reviewsAfter];
        return { ...all, [key]: next };
      });
    };

    const drain = async () => {
      if (playing) return;
      playing = true;
      while (!stopped && queue.length && data) {
        await unpaused();
        const e = queue.shift();
        if (!e || stopped) break;
        const seg = data.replay.segments.find((g) => g.firstKey === e.key);
        if (m.kind === "plan" && seg) {
          setSegment(seg);
          setStanding((all) => withScores(all, seg));
        }
        const line = describe(e, data);
        setCaption(line);
        setFocusKey(line.key);
        setLog((l) => [line, ...l].slice(0, 8));
        // A settlement's card starts at the score its caption quotes, so the two always agree.
        if (e.scoreBefore !== undefined) {
          const [key, score, label] = [e.seller.toLowerCase(), e.scoreBefore, e.labelBefore];
          setStanding((all) => (all[key] ? { ...all, [key]: { ...all[key], score, label: label ?? all[key].label } } : all));
        }
        EventBus.emit("play", e);
        const finished = waitDone(e.key).then(() => settle(e));
        // Jobs that overlapped on chain overlap in the town: the next job's event starts while this one still plays.
        const next = queue[0];
        if (PLACES_ON && next && e.kind !== "vouch" && next.kind !== "vouch" && next.block - e.block <= OVERLAP_BLOCKS && (next.jobId ?? next.key) !== (e.jobId ?? e.key))
          await Promise.race([finished, sleep(900)]);
        else await finished;
        await sleep(e.kind === "vouch" ? 150 : m.kind === "live" ? 300 : 700);
      }
      playing = false;
      if (stopped || !data) return;
      if (m.kind === "live") return idle(data);
      setCaption({ key: "end", text: "Replay finished: every event above is a real transaction on Hedera testnet (or a real ERC-8004 review). Starting again in 5 s.", href: null, tone: "muted" });
      await sleep(5000);
      await unpaused();
      if (!stopped) begin();
    };

    const poll = async () => {
      try {
        const next = await fetchData();
        setError(null);
        setData(next);
        const fresh = next.events.filter((e) => !seen.has(e.key));
        data = next;
        if (!seen.size) return begin(); // first load (or the intro is still open)
        if (m.kind !== "live") return; // a replay plays its fixed window only
        fresh.forEach((e) => seen.add(e.key));
        queue.push(...fresh);
        void drain();
      } catch (e) {
        setError((e as Error).message);
      }
    };

    const offs = [
      EventBus.on("progress", setProgress),
      EventBus.on("ready", () => {
        ready = true;
        setProgress(1);
        begin();
      }),
      EventBus.on("select", setSelected),
      EventBus.on("open", (p) => {
        setPanel(p);
        window.history.replaceState(null, "", `/${p}${window.location.search}`);
      }),
    ];
    void poll();
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
      offs.forEach((f) => f());
    };
  }, []);

  useEffect(() => setToured(tourDone.get()), []);
  const startTour = () => {
    pauseReplay();
    setTour(true);
  };
  const endTour = () => {
    tourDone.set();
    setToured(true);
    setTour(false);
    resumeReplay();
  };

  const dismissIntro = () => {
    storage.markSeen();
    introDone.current = true;
    setIntro(false);
    startRef.current();
  };

  // The scene runs the guide to the building and answers "open"; before it is ready, the panel opens straight away.
  const visit = (p: Place) => (started ? EventBus.emit("visit", p) : setPanel(p));
  const closePanel = () => {
    setPanel(null);
    EventBus.emit("closed", undefined);
    window.history.replaceState(null, "", `/${window.location.search}`);
  };
  const pick = (key: string) => {
    setFocusKey(key);
    const e = data?.events.find((x) => x.key === key);
    if (e) EventBus.emit("highlight", e);
  };

  const sellers = data ? data.agents.filter((a) => a.role !== "buyer").slice(0, STALL_X.length) : [];
  const stage = { width: ART.w * k, height: ART.h * k, "--k": k } as CSSProperties;
  const pct = Math.round((0.1 + 0.45 * progress + (data ? 0.45 : 0)) * 100);

  return (
    <div className={PLACES_ON ? "home places full" : "home"}>
      {PLACES_ON && <PhaserTown />}
      <div className={PLACES_ON ? "top-bar" : "mode-bar"} style={PLACES_ON ? undefined : { width: ART.w * k }}>
        {PLACES_ON && <PlacesMenu visit={visit} />}
        {mode?.kind === "live" ? (
          <span>
            <span className="pill live">LIVE</span> Real transactions on Hedera testnet as they happen
          </span>
        ) : (
          <span>
            <span className="pill replay">REPLAY</span> Replay of real transactions:{" "}
            {mode?.kind === "last"
              ? `the last ${mode.n} events`
              : segment?.kind === "sybil"
                ? `Sybil attack (${when(segment.at)})`
                : segment
                  ? `latest demo run (${when(segment.at)})`
                  : "latest demo run"}
          </span>
        )}
        <span className="bar-right">
          <span className="toggle" role="group" aria-label="Mode">
            <a href="/" aria-current={mode?.kind !== "live" ? "true" : undefined}>
              Replay
            </a>
            <a href="/?live" aria-current={mode?.kind === "live" ? "true" : undefined}>
              Live
            </a>
          </span>
          {TOUR_ON && started && (
            <button type="button" className="fs tour-start" onClick={startTour}>
              {toured ? "Tour" : "Take the tour"}
            </button>
          )}
          {PLACES_ON && <FullscreenButton />}
        </span>
      </div>

      <div className="town-stage" style={PLACES_ON ? { ...stage, left: pos.ox, top: pos.oy } : stage}>
        {!PLACES_ON && <PhaserTown />}
        {started && !intro && (
          <p className={`town-caption ${caption?.tone ?? ""}`}>
            {caption?.text ?? "Ready."}{" "}
            {caption?.href && (
              <a href={caption.href} target="_blank" rel="noreferrer">
                HashScan
              </a>
            )}
          </p>
        )}
        {started &&
          sellers.map((a, i) => {
            const s = standing[a.address.toLowerCase()] ?? { score: a.score, label: a.label, raw: a.raw, reviews: a.reviews };
            const ignored = a.ignoredReviews > 0 && s.raw !== null && Math.abs(s.raw - s.score) >= 10;
            return (
              <button key={a.address} type="button" className="stall-card" style={{ left: `${(STALL_X[i]! / 20) * 100}%` }} onClick={() => setSelected({ kind: "agent", address: a.address })}>
                <span className="stall-name">
                  {a.name}
                  <span className="ens-parent">{a.ens ? a.ens.slice(a.name.length) : ""}</span>
                  {a.role === "shady" && <span className="tag bad">adversary</span>}
                </span>
                <span className={`stall-grounded ${tone(s.score)}`}>
                  <small>grounded</small> <b key={s.score}>{s.score.toFixed(1)}</b> <small>{s.label}</small>
                </span>
                <span className="stall-raw">
                  raw {s.raw === null ? "none" : s.raw.toFixed(0)} <span key={s.reviews}>({s.reviews} review{s.reviews === 1 ? "" : "s"})</span> {ignored && <em>ignored</em>}
                </span>
              </button>
            );
          })}
        {PLACES_ON &&
          started &&
          (Object.keys(PLACES) as Place[]).map((p) => (
            <button key={p} type="button" className="place-label" style={{ left: `${(PLACES[p].x / 20) * 100}%` }} onClick={() => visit(p)}>
              {PLACES[p].building}
              <small>{PLACES[p].title}</small>
            </button>
          ))}
        {!started && (
          <div className="town-loading" role="status">
            <h1>Recourse</h1>
            <p className="tagline">Chargebacks and credit scores for AI agents</p>
            <p>Pay-on-delivery escrow for agent-to-agent payments, and a reputation score built only from paid, settled jobs.</p>
            <div className="bar" aria-label={`Loading, ${pct}%`}>
              <span style={{ width: `${pct}%` }} />
            </div>
            <p className="small muted">{error ?? (data ? "Drawing the town..." : "Reading Hedera testnet (the first load can take a few seconds on free hosting)...")}</p>
          </div>
        )}
        {started && intro && (
          <div className="town-intro" role="dialog" aria-modal="true" aria-labelledby="intro-title">
            <h2 id="intro-title">Every animation here is a real USDC payment on Hedera testnet.</h2>
            <p>Watch a scammer get caught, and fake reviews get ignored.</p>
            <ul className="small">
              <li>Coins into the chest: a buyer pays into escrow, not to the seller.</li>
              <li>A parcel: the seller delivers. Coins to the seller: the buyer released payment.</li>
              <li>REFUNDED: the verifier rejected junk and the buyer got every cent back.</li>
              <li>A ghost with +5★: a fake ERC-8004 review. The raw score counts it; the grounded score ignores it.</li>
              <li>A shield: a buyer with a minimum score refuses before any money moves.</li>
            </ul>
            <p className="small">Click any stall for its ENS name, receipts and what it would cost to fake its score.</p>
            {PLACES_ON && (
              <p className="small">
                The buildings open the details: the Registry (agents and ENS names), the Watchtower (the Sybil attack), the Ledger office (every job), the Bank (Diligence&apos;s
                P&amp;L) and the Notice board (how the score works).
              </p>
            )}
            <button type="button" onClick={dismissIntro} autoFocus>
              {mode?.kind === "live" ? "Start watching" : "Watch the replay"}
            </button>
            {TOUR_ON && (
              <button
                type="button"
                className="intro-tour"
                onClick={() => {
                  startTour(); // paused first, so the replay waits at its first event
                  dismissIntro();
                }}
              >
                Take a 30-second tour
              </button>
            )}
          </div>
        )}
      </div>
      {error && started && <p className="bad small">{error}</p>}

      <details className="event-log" open={margin >= 240} style={{ width: margin >= 240 ? margin : 320 }}>
        <summary>Event log</summary>
        {log.length === 0 ? (
          <p className="small muted">No events yet.</p>
        ) : (
          <ol>
            {log.map((l, i) => (
              <li key={`${l.key}-${i}`} className={PLACES_ON && l.key === focusKey ? `${l.tone} current` : l.tone}>
                {PLACES_ON ? (
                  <button type="button" className="log-pick" onClick={() => pick(l.key)} title="Show who this is about">
                    {l.text}
                  </button>
                ) : (
                  l.text
                )}{" "}
                {l.href && (
                  <a href={l.href} target="_blank" rel="noreferrer">
                    HashScan
                  </a>
                )}
              </li>
            ))}
          </ol>
        )}
      </details>

      {selected && data && <SidePanel sel={selected} data={data} onClose={() => setSelected(null)} />}
      {panel && <PlacePanel place={panel} onClose={closePanel} />}
      {tour && <Tour onClose={endTour} />}
    </div>
  );
}

// Browser full screen for the whole page (for recording); "f" toggles it too, except while typing.
const toggleFullscreen = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined);

function FullscreenButton() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "f" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      toggleFullscreen();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <button type="button" className="fs" onClick={toggleFullscreen} title="Full screen (f)">
      Full screen (f)
    </button>
  );
}

/** The corner menu: the five buildings, for keyboard users and fast access. */
function PlacesMenu({ visit }: { visit: (p: Place) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details className="menu places-menu" ref={ref}>
      <summary>Places</summary>
      <nav>
        {(Object.keys(PLACES) as Place[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              if (ref.current) ref.current.open = false;
              visit(p);
            }}
          >
            {PLACES[p].building}: {PLACES[p].title}
          </button>
        ))}
      </nav>
    </details>
  );
}

/** A building's page as an in-game panel: the standalone page (`?page`) in a frame, so it is the same live content. */
function PlacePanel({ place, onClose }: { place: Place; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    // Esc inside the frame: the page posts "recourse:close" (layout.tsx).
    const msg = (e: MessageEvent) => e.origin === window.location.origin && e.data === "recourse:close" && onClose();
    window.addEventListener("keydown", key);
    window.addEventListener("message", msg);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("message", msg);
    };
  }, [onClose]);
  const p = PLACES[place];
  return (
    <div className="panel-backdrop" onClick={onClose}>
      <section className="place-panel" role="dialog" aria-modal="true" aria-labelledby="place-title" onClick={(e) => e.stopPropagation()}>
        <div className="place-head">
          <h2 id="place-title">
            {p.building}: {p.title}
          </h2>
          <a href={`/${place}?page`} target="_blank" rel="noreferrer">
            Open as a page
          </a>
          <button type="button" className="close" onClick={onClose} aria-label="Close" autoFocus>
            ×
          </button>
        </div>
        <iframe src={`/${place}?page`} title={p.title} />
      </section>
    </div>
  );
}

function SidePanel({ sel, data, onClose }: { sel: Selection; data: TownData; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const agent = sel.kind === "agent" ? data.agents.find((a) => a.address.toLowerCase() === sel.address.toLowerCase()) : undefined;
  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="side-panel" role="dialog" aria-modal="true" aria-label="Details" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="close" onClick={onClose} aria-label="Close">
          ×
        </button>
        {agent ? (
          <AgentPanel a={agent} data={data} />
        ) : sel.kind === "escrow" ? (
          <>
            <h2>Recourse escrow</h2>
            <p>
              Buyers pay into this contract on Hedera testnet, not to the seller. It releases the money when the buyer accepts the delivery, and refunds the buyer in full
              when the neutral verifier rejects it or nothing arrives in time. Every settlement leaves a receipt on chain.
            </p>
            <p>
              <a href={data.links.escrow} target="_blank" rel="noreferrer">
                The contract on HashScan
              </a>
            </p>
          </>
        ) : sel.kind === "visitor" ? (
          <>
            <h2>{sel.title}</h2>
            <p className="small">A buyer wallet seen in the escrow&apos;s events.</p>
            <p>
              <a href={`${data.links.account}${sel.address}`} target="_blank" rel="noreferrer">
                Its account on HashScan
              </a>
            </p>
          </>
        ) : null}
        <p className="small muted">Chain data as of {when(data.at)}; every value here is read from Hedera testnet and Sepolia ENS.</p>
      </aside>
    </div>
  );
}

function AgentPanel({ a, data }: { a: TownAgent; data: TownData }) {
  const { amount, who } = naming(data);
  const d = a.detail;
  return (
    <>
      <h2>
        {a.ens ?? a.name} {a.role === "shady" && <span className="badge bad">DEMO ADVERSARY</span>}
      </h2>
      <p className="small">
        {a.links.ens && (
          <>
            <a href={a.links.ens} target="_blank" rel="noreferrer">
              Open in ENS app
            </a>
            {" · "}
          </>
        )}
        <a href={a.links.account} target="_blank" rel="noreferrer">
          HashScan account
        </a>
        {" · "}ERC-8004 agentId {a.erc8004Id ?? "none"}
        {a.ensip25 && <Ensip25Tag v={a.ensip25} />}
      </p>
      <div className="panel-scores">
        <div>
          <div className="muted small">Grounded (receipts only)</div>
          <div className={`hero-sm ${tone(a.score)}`}>{a.score.toFixed(1)}</div>
          <div className="small">
            {a.label}, confidence {(a.confidence * 100).toFixed(0)}%
          </div>
        </div>
        <div>
          <div className="muted small">Raw ERC-8004 (any review)</div>
          <div className="hero-sm muted">{a.raw === null ? "none" : a.raw.toFixed(1)}</div>
          <div className="small">
            {a.reviews} review{a.reviews === 1 ? "" : "s"}{a.ignoredReviews > 0 && `, ${a.ignoredReviews} ignored (no paid receipt behind them)`}
          </div>
        </div>
      </div>
      {d && (
        <>
          <p className="small">
            From receipts: {d.released} released, {d.rejected} rejected by the verifier, {d.noDelivery} not delivered.
            {d.sameOperator > 0 && ` ${d.sameOperator} between our own demo agents (same operator).`}
            {d.excluded > 0 && ` ${d.excluded} excluded (self-dealing or funding-linked).`}
          </p>
          <h3>Cost to fake +10</h3>
          <p className="small">
            Raw: <strong>{usd(d.costToFake.rawUsd)}</strong>. Grounded: <strong>{usd(d.costToFake.groundedUsd)}</strong> ({d.costToFake.requirement}).
          </p>
          <h3>Last receipts</h3>
          {d.receipts.length === 0 ? (
            <p className="small muted">None yet.</p>
          ) : (
            <ul className="receipts small">
              {d.receipts.map((r) => (
                <li key={r.jobId}>
                  {r.sold ? `sold to ${who(r.counterparty)}` : `bought from ${who(r.counterparty)}`}, {amount(r.amount)}:{" "}
                  <span className={r.outcome === 0 ? "good" : "bad"}>{["released", "refunded (nothing delivered)", "refunded (rejected by the verifier)"][r.outcome] ?? `outcome ${r.outcome}`}</span>, {when(r.at * 1000)}{" "}
                  {r.tx && (
                    <a href={`${data.links.tx}${r.tx}`} target="_blank" rel="noreferrer">
                      HashScan
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
          {d.pnl && (
            <>
              <h3>P&amp;L (from escrow receipts)</h3>
              <table className="small">
                <tbody>
                  <tr>
                    <td>Outside revenue</td>
                    <td>{amount(d.pnl.outsideRevenue)}</td>
                  </tr>
                  <tr>
                    <td>Revenue from our own demo agents (not external)</td>
                    <td>{amount(d.pnl.demoRevenue)}</td>
                  </tr>
                  <tr>
                    <td>Costs: probes bought through the escrow</td>
                    <td>-{amount(d.pnl.costs)}</td>
                  </tr>
                  <tr>
                    <td>Net including demo-agent revenue</td>
                    <td>{amount(d.pnl.net)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="small">
                <a href="/pnl">Full P&amp;L</a>
              </p>
            </>
          )}
        </>
      )}
    </>
  );
}
