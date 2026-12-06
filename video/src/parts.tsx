import { Video } from "@remotion/media";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
import React from "react";
import { AbsoluteFill, Easing, Freeze, Img, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { Cam, Cue } from "./script";

const { fontFamily: SANS } = loadInter("normal", { weights: ["500", "600", "700"], subsets: ["latin"] });
const { fontFamily: MONO } = loadMono("normal", { weights: ["500", "700", "800"], subsets: ["latin"] });

// The app's palette (apps/dashboard/app/globals.css).
export const C = { bg: "#12151b", panel: "#1a1f28", line: "#2e3542", text: "#eef0f4", muted: "#a3acbb", bad: "#ff6b6b", warn: "#fcc419", accent: "#8fb2ff" };
export const W = 1920;
export const H = 1080;

export type Rect = { x: number; y: number; w: number; h: number };
export type Hold = { at: number; w: number }; // seconds into the clip; w: share of the extra time

/**
 * A captured clip fitted to a section. Never sped up: if the take is shorter the clip is cut (keeping its start, or
 * with keep="end" its end), and if it is longer the clip holds still frames at the given moments.
 */
export const Footage: React.FC<{ src: string; clipFrames: number; frames: number; until?: number; keep?: "start" | "end"; holds?: Hold[] }> = ({ src, clipFrames, frames, until, keep = "start", holds }) => {
  const { fps } = useVideoConfig();
  const end = Math.min(clipFrames, until === undefined ? clipFrames : Math.round(until * fps));
  const file = staticFile(src);
  if (frames <= end) {
    const from = keep === "end" ? end - frames : 0;
    return <Video src={file} muted trimBefore={from} />;
  }
  const extra = frames - end;
  const hs = (holds?.length ? holds : [{ at: end / fps, w: 1 }]).map((h) => ({ f: Math.min(end - 1, Math.round(h.at * fps)), w: h.w })).sort((a, b) => a.f - b.f);
  const total = hs.reduce((n, h) => n + h.w, 0);
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let out = 0;
  let given = 0;
  hs.forEach((h, i) => {
    const len = h.f - cursor;
    if (len > 0) parts.push(<Sequence key={`p${i}`} from={out} durationInFrames={len} layout="none"><Video src={file} muted trimBefore={cursor} /></Sequence>);
    out += Math.max(0, len);
    cursor = Math.max(cursor, h.f);
    const hold = i === hs.length - 1 ? extra - given : Math.round((extra * h.w) / total);
    given += hold;
    if (hold > 0) parts.push(<Sequence key={`h${i}`} from={out} durationInFrames={hold} layout="none"><Freeze frame={h.f}><Video src={file} muted /></Freeze></Sequence>);
    out += hold;
  });
  if (end - cursor > 0) parts.push(<Sequence key="tail" from={out} durationInFrames={end - cursor} layout="none"><Video src={file} muted trimBefore={cursor} /></Sequence>);
  return <AbsoluteFill>{parts}</AbsoluteFill>;
};

/** Smooth zoom onto rectangles of the screen: keys are (frame, rect or null for the full screen). */
export const Zoom: React.FC<{ keys: { at: number; rect: Rect | null }[]; box?: Rect; children: React.ReactNode }> = ({ keys, box = { x: 90, y: 70, w: 1740, h: 760 }, children }) => {
  const frame = useCurrentFrame();
  const fit = (r: Rect | null) => {
    if (!r) return { s: 1, tx: 0, ty: 0 };
    const s = Math.min(box.w / r.w, box.h / r.h, 2.4);
    const tx = Math.min(0, Math.max(W - W * s, box.x + box.w / 2 - s * (r.x + r.w / 2)));
    const ty = Math.min(0, Math.max(H - H * s, box.y + box.h / 2 - s * (r.y + r.h / 2)));
    return { s, tx, ty };
  };
  const sorted = [...keys].sort((a, b) => a.at - b.at);
  let i = -1;
  sorted.forEach((k, j) => {
    if (k.at <= frame) i = j;
  });
  const cur = fit(i >= 0 ? sorted[i]!.rect : null);
  const prev = fit(i > 0 ? sorted[i - 1]!.rect : null);
  const k = i >= 0 ? interpolate(frame, [sorted[i]!.at, sorted[i]!.at + 24], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.45, 0, 0.2, 1) }) : 1;
  const s = prev.s + (cur.s - prev.s) * k;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={{ transformOrigin: "0 0", translate: `${prev.tx + (cur.tx - prev.tx) * k}px ${prev.ty + (cur.ty - prev.ty) * k}px`, scale: String(s) }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * The developer's take (one continuous recording, 1280 x 720): face-cam and voice. One video element for the whole
 * film so the voice never restarts; sections only change its frame. Crops are in take pixels: the camera looks up,
 * so the face sits at about x 575, y 375.
 */
const CROP = { small: { x: 385, y: 185, w: 380, h: 380 }, large: { x: 263, y: 0, w: 624, h: 720 } };
export const FaceCam: React.FC<{ mode: Cam; take: boolean; label: string }> = ({ mode, take, label }) => {
  const large = mode === "large";
  const box = large ? { left: 80, top: 90, width: 780, height: 900 } : { left: W - 44 - 280, top: H - 44 - 280, width: 280, height: 280 };
  const style: React.CSSProperties = large
    ? { borderRadius: 28, border: `3px solid ${C.line}`, boxShadow: "0 18px 50px rgba(0,0,0,.55)" }
    : { borderRadius: "50%", border: "4px solid rgba(255,255,255,.92)", boxShadow: "0 10px 30px rgba(0,0,0,.55)" };
  const c = CROP[large ? "large" : "small"];
  const k = box.height / c.h;
  return (
    <div style={{ position: "absolute", ...box, ...style, overflow: "hidden", background: C.panel, opacity: mode === "hidden" ? 0 : 1 }}>
      {take ? (
        <Video src={staticFile("takes/take.mp4")} style={{ position: "absolute", left: -c.x * k, top: -c.y * k, width: 1280 * k, height: 720 * k, maxWidth: "none" }} />
      ) : (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", color: C.muted, fontFamily: MONO, fontSize: large ? 34 : 26, textAlign: "center" }}>
          {large ? `face-cam (${label})` : `cam ${label}`}
        </AbsoluteFill>
      )}
    </div>
  );
};

/** A clearly marked video annotation (not part of the page underneath). */
export const LowerThird: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", left: 90, bottom: 150, background: "rgba(18,21,27,.92)", border: `2px solid ${C.line}`, borderLeft: `6px solid ${C.warn}`, borderRadius: 12, padding: "16px 26px", ...fadeUp(frame, 0) }}>
      <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 28, color: C.muted }}>{label}</div>
      <div style={{ fontFamily: MONO, fontWeight: 700, fontSize: 38, color: C.warn, marginTop: 6 }}>{value}</div>
    </div>
  );
};

/** Burned-in captions, one script line at a time. */
export const Captions: React.FC<{ cues: Cue[]; right?: boolean }> = ({ cues, right }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const cue = cues.find((c) => t >= c.start && t < c.end);
  if (!cue) return null;
  return (
    <div style={{ position: "absolute", bottom: right ? 96 : 64, left: right ? 960 : 360, right: right ? 80 : 360, display: "flex", justifyContent: "center" }}>
      <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 42, lineHeight: 1.25, color: "#fff", background: "rgba(10,12,16,.8)", padding: "12px 26px", borderRadius: 14, textAlign: "center", boxShadow: "0 6px 20px rgba(0,0,0,.35)" }}>
        {cue.text}
      </div>
    </div>
  );
};

const Backdrop: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Img src={staticFile("capture/town-still.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover", filter: "blur(16px) brightness(0.32) saturate(0.8)", scale: "1.08" }} />
    <AbsoluteFill style={{ background: "linear-gradient(90deg, rgba(18,21,27,.55), rgba(18,21,27,.15))" }} />
  </AbsoluteFill>
);

const fadeUp = (frame: number, at: number) => ({
  opacity: interpolate(frame, [at, at + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
  translate: `0px ${interpolate(frame, [at, at + 14], [18, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) })}px`,
});

/** S1 and S2: the title card, right of the large face-cam. */
export const TitleCard: React.FC<{ second?: boolean; statAt?: number }> = ({ second, statAt }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: "absolute", left: 960, right: 80, top: 250 }}>
        <div style={{ fontFamily: MONO, fontWeight: 800, fontSize: 150, color: C.warn, letterSpacing: -4, lineHeight: 1 }}>Recourse</div>
        {second && <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 52, color: C.text, marginTop: 28, lineHeight: 1.2, ...fadeUp(frame, 6) }}>Chargebacks and credit scores for AI agents</div>}
        {statAt !== undefined && (
          <div style={{ marginTop: 56, background: C.panel, border: `2px solid ${C.line}`, borderLeft: `6px solid ${C.bad}`, borderRadius: 12, padding: "22px 28px", ...fadeUp(frame, statAt) }}>
            <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 40, color: C.text, lineHeight: 1.25 }}>ERC-8004 study: 59 to 91% of reviewers are Sybils</div>
            <div style={{ fontFamily: MONO, fontWeight: 500, fontSize: 28, color: C.muted, marginTop: 10 }}>arXiv 2606.26028</div>
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

/** S9: the end card. */
export const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const row = (label: string, value: string, at: number) => (
    <div style={{ display: "flex", gap: 22, alignItems: "baseline", marginTop: 18, ...fadeUp(frame, at) }}>
      <span style={{ fontFamily: SANS, fontWeight: 500, fontSize: 28, color: C.muted, width: 110 }}>{label}</span>
      <span style={{ fontFamily: MONO, fontWeight: 700, fontSize: 30, color: C.accent }}>{value}</span>
    </div>
  );
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: "absolute", left: 960, right: 60, top: 200 }}>
        <div style={{ fontFamily: MONO, fontWeight: 800, fontSize: 140, color: C.warn, letterSpacing: -4, lineHeight: 1 }}>Recourse</div>
        <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 46, color: C.text, marginTop: 24, marginBottom: 36 }}>Chargebacks and credit scores for AI agents</div>
        {row("Try it", "dashboard-vvu9-three.vercel.app", 10)}
        {row("Code", "github.com/tusharshah21/recourse-agents", 18)}
        <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 32, color: C.warn, marginTop: 48, ...fadeUp(frame, 28) }}>Every number on screen is a real testnet transaction.</div>
      </div>
    </AbsoluteFill>
  );
};
