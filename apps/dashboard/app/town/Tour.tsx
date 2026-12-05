"use client";
// The guided tour (TOUR_ON): six steps over the town, an overlay only. Everything but one target is dimmed (a cut-out
// with a ring) and a small card explains it. Town pauses the replay while the tour is open and resumes it afterwards.
// Canvas targets come from the scene (EventBus "rects"), the rest from the DOM; both are measured again on resize.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { EventBus, type SceneRects, type TourRect } from "./EventBus";

const DONE_KEY = "recourse.tour.done";
export const tourDone = {
  get: () => {
    try {
      return window.localStorage.getItem(DONE_KEY) === "1";
    } catch {
      return false;
    }
  },
  set: () => {
    try {
      window.localStorage.setItem(DONE_KEY, "1");
    } catch {
      // storage blocked: the button just keeps saying "Take the tour"
    }
  },
};

const box = (e: Element): TourRect => {
  const r = e.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
const all = (sel: string) => [...document.querySelectorAll(sel)].map(box);
const union = (rs: (TourRect | null | undefined)[]): TourRect | null => {
  const ok = rs.filter((r): r is TourRect => !!r && r.w > 0);
  if (!ok.length) return null;
  const x = Math.min(...ok.map((r) => r.x));
  const y = Math.min(...ok.map((r) => r.y));
  return { x, y, w: Math.max(...ok.map((r) => r.x + r.w)) - x, h: Math.max(...ok.map((r) => r.y + r.h)) - y };
};
const card = (name: string) => {
  const e = [...document.querySelectorAll(".stall-card")].find((c) => c.querySelector(".stall-name")?.textContent?.startsWith(name));
  return e ? box(e) : null;
};

export const STEPS: { title: string; text: string | (() => string); target: (s: SceneRects | null) => TourRect | null }[] = [
  { title: "The town", text: "Every animation here is a real USDC payment on Hedera testnet.", target: () => union(all(".town-stage")) },
  { title: "The escrow chest", text: "Buyers pay into escrow, not to the seller. Money waits here until the work is delivered.", target: (s) => s?.chest ?? null },
  { title: "Two scores", text: "Grounded score: earned only from paid, settled jobs. Raw score: reviews anyone can post.", target: () => card("diligence") },
  {
    title: "Shady",
    text: "Shady takes money and delivers junk. The verifier refunds the buyer, and a careful buyer refuses before paying. Its raw review score (reviews anyone can post) is ignored.",
    target: (s) => union([s?.shady, card("shady")]),
  },
  {
    title: "The event log",
    // From the intro nothing has played yet, so the log is still empty.
    text: () =>
      document.querySelector(".event-log li")
        ? "Every event links to its transaction on HashScan. Check it yourself."
        : "As the replay plays, every event appears here with a link to its transaction on HashScan.",
    target: () => union(all(".event-log")),
  },
  {
    title: "Under the hood",
    text: "Look under the hood: Diligence's P&L at the Bank, the Sybil attack at the Watchtower, ENS names at the Registry.",
    target: (s) => union([s?.buildings, ...all(".place-label")]),
  },
];

const PAD = 8; // the ring sits this far outside the target

export function Tour({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<TourRect | null>(null);
  const [at, setAt] = useState<CSSProperties>({ left: -9999, top: 0 });
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const last = i === STEPS.length - 1;

  // Measure the target now and after every resize (the scene and the overlays refit in their own resize handlers).
  useEffect(() => {
    const measure = () => {
      let scene: SceneRects | null = null;
      EventBus.emit("rects", (r) => (scene = r));
      setRect(STEPS[i]!.target(scene));
    };
    measure();
    let t: ReturnType<typeof setTimeout> | undefined;
    const later = () => (clearTimeout(t), (t = setTimeout(measure, 80)));
    window.addEventListener("resize", later);
    nextRef.current?.focus();
    return () => (clearTimeout(t), window.removeEventListener("resize", later));
  }, [i]);

  // The card goes below the target, else above it, else at the bottom of the screen; always inside the window.
  useLayoutEffect(() => {
    const c = cardRef.current;
    if (!c) return;
    const [cw, ch, vw, vh] = [c.offsetWidth, c.offsetHeight, window.innerWidth, window.innerHeight];
    if (!rect) return setAt({ left: (vw - cw) / 2, top: (vh - ch) / 2 });
    const left = Math.min(Math.max(rect.x + rect.w / 2 - cw / 2, 12), vw - cw - 12);
    const below = rect.y + rect.h + PAD + 12;
    const above = rect.y - PAD - 12 - ch;
    setAt({ left, top: below + ch <= vh - 12 ? below : above >= 12 ? above : vh - ch - 24 });
  }, [rect, i]);

  // Back to whatever had the focus when the tour started.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => before?.focus?.();
  }, []);

  const go = (d: number) => (i + d < 0 ? undefined : i + d >= STEPS.length ? onClose() : setI(i + d));
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") return (e.preventDefault(), onClose());
    if (e.key === "ArrowRight") return go(1);
    if (e.key === "ArrowLeft") return go(-1);
    if (e.key !== "Tab") return;
    // Keep the focus on the card's buttons.
    const b = [...(cardRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const j = b.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    b[(j + (e.shiftKey ? -1 : 1) + b.length) % b.length]?.focus();
  };
  const step = STEPS[i]!;

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" onKeyDown={keys}>
      {rect ? <div className="tour-hole" style={{ left: rect.x - PAD, top: rect.y - PAD, width: rect.w + 2 * PAD, height: rect.h + 2 * PAD }} /> : <div className="tour-dim" />}
      <div className="tour-card" ref={cardRef} style={at}>
        <p className="tour-count">
          Step {i + 1} of {STEPS.length}
        </p>
        <h2 id="tour-title">{step.title}</h2>
        <p id="tour-text" aria-live="polite">
          {typeof step.text === "function" ? step.text() : step.text}
        </p>
        <div className="tour-buttons">
          <button type="button" className="tour-skip" onClick={onClose}>
            Skip
          </button>
          <button type="button" onClick={() => go(-1)} disabled={i === 0}>
            Back
          </button>
          <button type="button" className="tour-next" ref={nextRef} onClick={() => go(1)}>
            {last ? "Finish" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
