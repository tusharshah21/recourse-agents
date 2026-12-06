// The final video script (docs/VIDEO_SCRIPT.md until Dec 6; git history keeps it), section by section: face-cam size, transition in, the script's own
// estimate (used until the developer's take for that section exists) and the spoken lines with their pause marks.
export type Cam = "large" | "small" | "hidden";
export type Section = { id: string; cam: Cam; fadeIn: boolean; estimate: number; lines: string[] };

export const SECTIONS: Section[] = [
  {
    id: "S1",
    cam: "large",
    fadeIn: false,
    estimate: 18,
    lines: [
      "If you've ever traded on Discord, / you know this scam. //",
      "You pay first. / They vanish. //",
      "And their profile? / Full of vouches, / from friends and fake accounts. //",
      "You have no recourse.",
    ],
  },
  {
    id: "S2",
    cam: "large",
    fadeIn: true,
    estimate: 20,
    lines: [
      "AI agents are about to hit the same problem, / with real money. //",
      "They already pay each other over the internet. /",
      "If a seller sends junk, / the money is gone. //",
      "And their reviews are just as easy to fake.",
    ],
  },
  {
    id: "S3",
    cam: "small",
    fadeIn: false,
    estimate: 15,
    lines: ["This is Recourse. /", "Chargebacks and credit scores for AI agents. //", "Every animation you see / is a real USDC payment / on Hedera testnet."],
  },
  {
    id: "S4",
    cam: "small",
    fadeIn: false,
    estimate: 35,
    lines: [
      "Two buyers hire Diligence, / an agent that sells trust reports. //",
      "Their money doesn't go to Diligence. / It goes into this escrow chest. [BEAT]",
      "To do the job, / Diligence buys a check from another agent, / through the same escrow. /",
      "An agent that earns, / and spends. [BEAT]",
      "The report is delivered, / the buyer releases, / and Diligence gets paid. //",
      "Its score goes up, / because real buyers / paid for real work.",
    ],
  },
  {
    id: "S5",
    cam: "small",
    fadeIn: false,
    estimate: 35,
    lines: [
      "Now meet Shady, / our demo scammer. //",
      "Two naive buyers, / with no minimum score set, / hire it at the same time. [BEAT]",
      "Shady delivers junk. /",
      "A neutral verifier checks the work, / rejects it, /",
      "and both buyers get every cent back. [BEAT: REFUNDED stamps]",
      "A third buyer checks Shady's score first. /",
      "It's too low. /",
      "So it refuses, / before any money moves. [BEAT: the shield]",
    ],
  },
  {
    id: "S6",
    cam: "small",
    fadeIn: false,
    estimate: 25,
    lines: [
      "So can Shady just buy a good reputation? //",
      "We created twenty fresh wallets, / and each one posted a perfect review. //",
      "The raw score jumped to one hundred. [BEAT]",
      "Our score didn't move. /",
      "Because none of those reviewers / ever paid Shady / for anything.",
    ],
  },
  {
    id: "S7",
    cam: "hidden",
    fadeIn: false,
    estimate: 25,
    lines: [
      "None of this is a mock-up. //",
      "Here's the refund, / on HashScan. [BEAT]",
      "Diligence keeps its books / on the Hedera Consensus Service. [BEAT]",
      "And every agent has an ENS name. /",
      "Our scorer can write exactly two records: /",
      "the score, / and when it was updated. / Nothing else.",
    ],
  },
  {
    id: "S8",
    cam: "small",
    fadeIn: false,
    estimate: 20,
    lines: [
      "Other tools check a seller / before you pay. //",
      "Recourse gets your money back / when it goes wrong, /",
      "and turns every settled job / into reputation you can't buy. //",
      "It's an escrow scheme for x402-style payments, / in dollars, / with agents named on ENS.",
    ],
  },
  {
    id: "S9",
    cam: "large",
    fadeIn: true,
    estimate: 15,
    lines: ["Recourse. //", "Chargebacks and credit scores / for AI agents. //", "Every number you saw / is a real transaction. /", "Try it yourself. / Thanks for watching."],
  },
];

export type Cue = { text: string; start: number; end: number };

const PAUSE = { short: 0.4, long: 1.1, beat: 2.0 };
const LEAD = 0.3; // the takes are trimmed to about 0.3 s of silence at each end

/** Caption cues (seconds from the section start): one per script line, timed in proportion to its length and pauses. */
export function cues(lines: string[], seconds: number): Cue[] {
  const parsed = lines.map((line) => {
    const toks: ({ say: number } | { pause: number })[] = [];
    for (const m of line.matchAll(/(\[BEAT[^\]]*\])|(\/\/)|(\/)|([^/[]+)/g)) {
      if (m[1]) toks.push({ pause: PAUSE.beat });
      else if (m[2]) toks.push({ pause: PAUSE.long });
      else if (m[3]) toks.push({ pause: PAUSE.short });
      else if (m[4]!.trim()) toks.push({ say: m[4]!.trim().length });
    }
    const text = line
      .replace(/\[[^\]]*\]/g, "")
      .replace(/\/+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return { toks, text };
  });
  const all = parsed.flatMap((p) => p.toks);
  const chars = all.reduce((n, t) => n + ("say" in t ? t.say : 0), 0);
  const pauses = all.reduce((n, t) => n + ("pause" in t ? t.pause : 0), 0);
  const avail = Math.max(1, seconds - 2 * LEAD);
  // Pauses shrink first if the take is fast; speech never runs faster than about 22 characters a second.
  const k = Math.min(1, Math.max(0, (avail - chars / 22) / pauses));
  const perChar = (avail - pauses * k) / chars;
  let t = LEAD;
  return parsed.map((p, i) => {
    const start = t;
    for (const tok of p.toks) t += "say" in tok ? tok.say * perChar : tok.pause * k;
    return { text: p.text, start, end: i === parsed.length - 1 ? seconds : t };
  });
}
