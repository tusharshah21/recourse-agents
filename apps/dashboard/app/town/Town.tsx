"use client";
// The town's controller (brief 3.9): polls /town/data, feeds real chain events to the scene one at a time through the
// EventBus, and shows a caption with the transaction behind each animation. `?replay` (or `?replay=N`) replays the last
// N real events (default 20) at a watchable pace, clearly labelled; nothing is ever invented.
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { OPERATOR_BUYER_LABEL, REFUSED_BUYER_LABEL, townStart, type TownData, type TownEvent } from "../../lib/town";
import { EventBus, type Selection } from "./EventBus";

const PhaserTown = dynamic(() => import("./PhaserTown"), { ssr: false, loading: () => <p className="muted">Loading the town (the first load may take a few seconds: free hosting)...</p> });
const POLL_MS = 10_000;

interface Line {
  key: string;
  text: string;
  href: string | null;
  tone: "good" | "bad" | "muted" | "";
}

const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;

function describe(e: TownEvent, d: TownData): Line {
  const who = (a: string) => d.agents.find((x) => x.address.toLowerCase() === a.toLowerCase())?.name ?? (a.toLowerCase() === d.operator?.toLowerCase() ? OPERATOR_BUYER_LABEL : `visitor ${short(a)}`);
  const amt = e.amount ? `${(Number(e.amount) / 10 ** d.tokenDecimals).toString()} ${d.tokenSymbol}` : "";
  const score = e.scoreBefore !== undefined && e.scoreAfter !== undefined ? `; ${who(e.seller)}'s grounded score ${e.scoreBefore} to ${e.scoreAfter}` : "";
  const href = e.link ?? (e.tx ? `${d.links.tx}${e.tx}` : null);
  const text = {
    created: `${who(e.buyer)} paid ${amt} into escrow to hire ${who(e.seller)}`,
    delivered: `${who(e.seller)} delivered to ${who(e.buyer)}; the escrow holds the money until it is checked`,
    released: `Escrow released ${amt} to ${who(e.seller)}${score}`,
    refunded: `REFUNDED: ${amt} back to ${who(e.buyer)} (${e.reason ?? "refund"})${score}`,
    vouch: `Reviewer ${short(e.buyer)} posted a ${e.value ?? "?"}/100 ERC-8004 review of ${who(e.seller)}: ignored (${e.reason ?? "no receipt"}); grounded score unchanged`,
    refusal: `${REFUSED_BUYER_LABEL} refused to pay ${who(e.seller)} before any money moved (${e.reason ?? "firewall"})`,
  }[e.kind];
  const tone = e.kind === "refunded" || e.kind === "refusal" ? "bad" : e.kind === "released" ? "good" : e.kind === "vouch" ? "muted" : "";
  return { key: e.key, text, href, tone };
}

export function Town() {
  const [replay, setReplay] = useState<number | null>(null);
  const [caption, setCaption] = useState<Line | null>(null);
  const [log, setLog] = useState<Line[]>([]);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("replay");
    const n = param === null ? null : Math.max(1, Math.floor(Number(param)) || 20);
    setReplay(n);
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
        const t = setTimeout(() => (off(), resolve()), 8000);
      });
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const begin = () => {
      if (!ready || !data) return;
      const start = townStart(data, n);
      EventBus.emit("cast", { agents: data.agents, scores: start.scores, links: { escrow: data.links.escrow, account: data.links.account }, operator: data.operator });
      for (const e of data.events) seen.add(e.key);
      queue.push(...start.queue);
      if (n === null) setCaption({ key: "live", text: "Live: waiting for the next real transaction on Hedera testnet (checked every 10 s).", href: null, tone: "muted" });
      void drain();
    };

    const drain = async () => {
      if (playing) return;
      playing = true;
      while (!stopped && queue.length && data) {
        const e = queue.shift()!;
        const line = describe(e, data);
        setCaption(line);
        setLog((l) => [line, ...l].slice(0, 14));
        EventBus.emit("play", e);
        await waitDone(e.key);
        await sleep(n === null ? 300 : 700);
      }
      playing = false;
      if (stopped || n === null || !data) return;
      setCaption({ key: "end", text: `Replay finished: the last ${Math.min(n, data.events.length)} real events. Starting again in 5 s.`, href: null, tone: "muted" });
      await sleep(5000);
      if (!stopped) begin();
    };

    const poll = async () => {
      try {
        const next = await fetchData();
        setError(null);
        const fresh = next.events.filter((e) => !seen.has(e.key));
        data = next;
        if (!seen.size) return begin(); // first load
        if (n !== null) return; // a replay plays its fixed window only
        fresh.forEach((e) => seen.add(e.key));
        queue.push(...fresh);
        void drain();
      } catch (e) {
        setError((e as Error).message);
      }
    };

    const offs = [
      EventBus.on("ready", () => {
        ready = true;
        begin();
      }),
      EventBus.on("select", setSelected),
    ];
    void poll();
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
      offs.forEach((f) => f());
    };
  }, []);

  return (
    <div className="town">
      {replay !== null && (
        <p className="badge warn town-replay">
          REPLAY of real transactions: the last {replay} events from Hedera testnet, at a watchable pace. <a href="/town">Watch live</a>
        </p>
      )}
      {error && <p className="bad">{error}</p>}
      <PhaserTown />
      <p className={`town-caption ${caption?.tone ?? ""}`}>
        {caption?.text ?? "Loading real events..."}{" "}
        {caption?.href && (
          <a href={caption.href} target="_blank" rel="noreferrer">
            HashScan
          </a>
        )}
      </p>
      {selected && (
        <p className="town-selected">
          <strong>{selected.title}</strong>:{" "}
          {selected.links.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer">
              {l.label}{" "}
            </a>
          ))}
          <button type="button" onClick={() => setSelected(null)}>
            close
          </button>
        </p>
      )}
      {log.length > 0 && (
        <ol className="town-log small">
          {log.map((l, i) => (
            <li key={`${l.key}-${i}`} className={l.tone}>
              {l.text}{" "}
              {l.href && (
                <a href={l.href} target="_blank" rel="noreferrer">
                  tx
                </a>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
