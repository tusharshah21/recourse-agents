import React from "react";
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import capture from "./capture.json";
import { Captions, EndCard, FaceCam, Footage, LowerThird, TitleCard, Zoom, type Rect } from "./parts";
import { cues, SECTIONS, type Cam, type Cue, type Section } from "./script";
import takes from "./takes.json";

export const FPS = 30;
export const FADE = 12; // 0.4 s cross-fades into S2 and S9
type Take = { seconds: number; sections: Record<string, [number, number]>; cues: Cue[]; words: [number, number, string][] };
const TAKE = "sections" in takes ? (takes as unknown as Take) : null;
const clip = capture.clips as Record<string, number>;

/** Section times: from the developer's take when it exists, otherwise the script's estimates back to back. */
export const plan = () => {
  let t = 0;
  return SECTIONS.map((s) => {
    const [start, end] = TAKE?.sections[s.id] ?? [t, t + s.estimate];
    t = end;
    return { s, start, seconds: end - start };
  });
};
export const totalFrames = () => {
  const p = plan();
  return Math.round((p[p.length - 1]!.start + p[p.length - 1]!.seconds) * FPS);
};

const pad = (r: Rect, p: number): Rect => ({ x: r.x - p, y: r.y - p, w: r.w + 2 * p, h: r.h + 2 * p });
const union = (...rs: Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};
const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

const Screen: React.FC<{ s: Section; start: number; seconds: number }> = ({ s, start, seconds }) => {
  const { fps } = useVideoConfig();
  const frames = Math.round(seconds * fps);
  const est = cues(s.lines, seconds).map((c) => Math.round(c.start * fps));
  // Frame (within the section) where line n starts: the first spoken word matching `word` in the take, else the script's estimate.
  const at = (n: number, word?: string) => {
    const w = word ? TAKE?.words.find(([a, , x]) => a >= start && a < start + seconds && norm(x) === word) : undefined;
    return w ? Math.max(0, Math.round((w[0] - start) * fps) - 3) : est[n]!;
  };
  const foot = (id: string, extra: Partial<React.ComponentProps<typeof Footage>> = {}, len = frames) => <Footage src={`capture/${id}.mp4`} clipFrames={clip[id]!} frames={len} {...extra} />;
  switch (s.id) {
    case "S1":
      return <TitleCard />;
    case "S2":
      return <TitleCard second statAt={at(3, "reviews")} />;
    case "S3": // the intro card; the click on "Watch the replay" lands about 1.2 s before the cut
      return foot("S3", { until: capture.S3.click + 1.2, keep: "end", holds: [{ at: capture.S3.click - 1.4, w: 1 }] });
    case "S4":
      return foot("S4", { holds: [{ at: capture.S4.chestRing, w: 1 }, { at: clip.S4! / fps, w: 1.5 }] });
    case "S5":
      return foot("S5", { holds: [{ at: capture.S5.refunded, w: 1 }, { at: capture.S5.refused, w: 1 }, { at: clip.S5! / fps, w: 0.6 }] });
    case "S6": // zoom on raw 100 against grounded once the Watchtower panel is open and the line about the raw score starts
      return (
        <Zoom keys={[{ at: 0, rect: null }, { at: Math.max(Math.round((capture.S6.panelAt + 1) * fps), at(2, "raw")), rect: capture.S6.zoom }]}>
          {foot("S6")}
        </Zoom>
      );
    case "S7": {
      // The refund (lines 1 and 2), Diligence's HCS books (line 3), the scorer's two ENS roles (lines 4 to 6).
      const cutB = at(2, "diligence");
      const cutC = at(3, "every");
      const a = capture.S7a;
      const success = pad(union(a.success, { x: 65, y: a.success.y - 8, w: 140, h: 36 }), 14);
      const amount = pad(union(a.transfers, a.amount, a.to, { x: a.to.x, y: a.to.y, w: 320, h: a.to.h }), 14);
      const roles = pad(union(capture.S7c.account, capture.S7c.score, capture.S7c.updated), 18);
      const box = { x: 90, y: 90, w: 1740, h: 800 };
      const rolesAt = Math.max(0, at(4, "our") - cutC);
      return (
        <AbsoluteFill>
          <Sequence durationInFrames={cutB}>
            <Zoom box={box} keys={[{ at: 0, rect: null }, { at: 10, rect: success }, { at: at(1, "heres"), rect: amount }]}>{foot("S7a", {}, cutB)}</Zoom>
          </Sequence>
          <Sequence from={cutB} durationInFrames={cutC - cutB}>
            {foot("S7b", {}, cutC - cutB)}
          </Sequence>
          <Sequence from={cutC}>
            <Zoom box={box} keys={[{ at: 0, rect: null }, { at: rolesAt, rect: roles }]}>{foot("S7c", {}, frames - cutC)}</Zoom>
            <Sequence from={rolesAt + 20} layout="none">
              <LowerThird label="The scorer may set only" value='"recourse.score" and "recourse.updated"' />
            </Sequence>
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

const Fade: React.FC<{ on: boolean; children: React.ReactNode }> = ({ on, children }) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: on ? interpolate(frame, [0, FADE], [0, 1], { extrapolateRight: "clamp" }) : 1 }}>{children}</AbsoluteFill>;
};

export const RecourseVideo: React.FC = () => {
  const frame = useCurrentFrame();
  const p = plan();
  const cur = [...p].reverse().find((x) => frame >= Math.round(x.start * FPS)) ?? p[0]!;
  const mode: Cam = cur.s.cam;
  const caps: Cue[] = TAKE ? TAKE.cues : p.flatMap(({ s, start, seconds }) => cues(s.lines, seconds).map((c) => ({ ...c, start: c.start + start, end: c.end + start })));
  return (
    <AbsoluteFill style={{ background: "#12151b" }}>
      {p.map(({ s, start, seconds }, i) => {
        const from = Math.round(start * FPS);
        const len = Math.round((start + seconds) * FPS) - from + (p[i + 1]?.s.fadeIn ? FADE : 0); // stays under the next section while it fades in
        return (
          <Sequence key={s.id} name={s.id} from={from} durationInFrames={len}>
            <Fade on={s.fadeIn && i > 0}>
              <Screen s={s} start={start} seconds={seconds} />
            </Fade>
          </Sequence>
        );
      })}
      <FaceCam mode={mode} take={Boolean(TAKE)} label={cur.s.id} />
      <Captions cues={caps} right={mode === "large"} />
    </AbsoluteFill>
  );
};
