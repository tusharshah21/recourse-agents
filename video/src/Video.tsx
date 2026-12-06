import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import React from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import capture from "./capture.json";
import { Captions, EndCard, FaceCam, Footage, TitleCard, Zoom, type Rect } from "./parts";
import { cues, SECTIONS, type Section } from "./script";
import takes from "./takes.json";

export const FPS = 30;
export const FADE = 12; // 0.4 s cross-fades into S2 and S9
const TAKES = takes as Record<string, { seconds: number }>;
const clip = capture.clips as Record<string, number>;

/** Each section lasts as long as the developer's take (the script's estimate until the take exists). */
export const plan = () => SECTIONS.map((s) => ({ s, take: Boolean(TAKES[s.id]), seconds: TAKES[s.id]?.seconds ?? s.estimate }));
export const totalFrames = () => plan().reduce((n, p, i) => n + Math.round(p.seconds * FPS) - (p.s.fadeIn && i > 0 ? FADE : 0), 0);

const pad = (r: Rect, p: number): Rect => ({ x: r.x - p, y: r.y - p, w: r.w + 2 * p, h: r.h + 2 * p });
const union = (...rs: Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

const Screen: React.FC<{ s: Section; seconds: number }> = ({ s, seconds }) => {
  const { fps } = useVideoConfig();
  const frames = Math.round(seconds * fps);
  const at = cues(s.lines, seconds).map((c) => Math.round(c.start * fps)); // frame where each script line starts
  const foot = (id: string, extra: Partial<React.ComponentProps<typeof Footage>> = {}, len = frames) => <Footage src={`capture/${id}.mp4`} clipFrames={clip[id]!} frames={len} {...extra} />;
  switch (s.id) {
    case "S1":
      return <TitleCard />;
    case "S2":
      return <TitleCard second statAt={at[3]} />;
    case "S3": // the intro card; the click on "Watch the replay" lands about 1.2 s before the cut
      return foot("S3", { until: capture.S3.click + 1.2, keep: "end", holds: [{ at: capture.S3.click - 1.4, w: 1 }] });
    case "S4":
      return foot("S4", { holds: [{ at: capture.S4.chestRing, w: 1 }, { at: clip.S4! / fps, w: 1.5 }] });
    case "S5":
      return foot("S5", { holds: [{ at: capture.S5.refunded, w: 1 }, { at: capture.S5.refused, w: 1 }, { at: clip.S5! / fps, w: 0.6 }] });
    case "S6": // zoom on raw 100 against grounded once the Watchtower panel is open and the line about the raw score starts
      return (
        <Zoom keys={[{ at: 0, rect: null }, { at: Math.max(Math.round((capture.S6.panelAt + 1) * fps), at[2]!), rect: capture.S6.zoom }]}>
          {foot("S6")}
        </Zoom>
      );
    case "S7": {
      // The refund (lines 1 and 2), Diligence's HCS books (line 3), the scorer's two ENS roles (lines 4 to 6).
      const cutB = at[2]!;
      const cutC = at[3]!;
      const a = capture.S7a;
      const success = pad(union(a.success, { x: 65, y: a.success.y - 8, w: 140, h: 36 }), 14);
      const amount = pad(union(a.transfers, a.amount, a.to, { x: a.to.x, y: a.to.y, w: 320, h: a.to.h }), 14);
      const roles = pad(union(capture.S7c.account, capture.S7c.score, capture.S7c.updated), 18);
      const box = { x: 90, y: 90, w: 1740, h: 800 };
      return (
        <AbsoluteFill>
          <Sequence durationInFrames={cutB}>
            <Zoom box={box} keys={[{ at: 0, rect: null }, { at: 10, rect: success }, { at: at[1]!, rect: amount }]}>{foot("S7a", {}, cutB)}</Zoom>
          </Sequence>
          <Sequence from={cutB} durationInFrames={cutC - cutB}>
            {foot("S7b", {}, cutC - cutB)}
          </Sequence>
          <Sequence from={cutC}>
            <Zoom box={box} keys={[{ at: 0, rect: null }, { at: at[4]! - cutC, rect: roles }]}>{foot("S7c", {}, frames - cutC)}</Zoom>
          </Sequence>
        </AbsoluteFill>
      );
    }
    case "S8":
      return foot("S8");
    default:
      return <EndCard />;
  }
};

export const RecourseVideo: React.FC = () => (
  <TransitionSeries>
    {plan().flatMap(({ s, take, seconds }, i) => [
      ...(s.fadeIn && i > 0 ? [<TransitionSeries.Transition key={`fade-${s.id}`} presentation={fade()} timing={linearTiming({ durationInFrames: FADE })} />] : []),
      <TransitionSeries.Sequence key={s.id} name={s.id} durationInFrames={Math.round(seconds * FPS)}>
        <AbsoluteFill style={{ background: "#12151b" }}>
          <Screen s={s} seconds={seconds} />
          <FaceCam id={s.id} mode={s.cam} take={take} />
          <Captions cues={cues(s.lines, seconds)} right={s.cam === "large"} />
        </AbsoluteFill>
      </TransitionSeries.Sequence>,
    ])}
  </TransitionSeries>
);
