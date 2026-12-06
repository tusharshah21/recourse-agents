# Recourse: final demo video script

Target length: about 3:20 to 3:35 (hard limit 4:00, minimum 2:00). About 400 spoken words.
Your own voice, normal speed. Read slowly: about 120 words per minute is fine.

## How to read the marks

| Mark | Meaning |
|---|---|
| `/` | Short pause (about half a second). Breathe. |
| `//` | Longer pause (1 to 2 seconds). Let the point land. |
| `[BEAT]` | Stop talking for 1 to 3 seconds while the animation plays. |
| `[CAM: large / small / hidden]` | Face-cam size for this section (Remotion handles it, not you). |
| `[CURSOR: ...]` | Where the on-screen cursor points or clicks. |
| `[ZOOM: ...]` | Remotion zooms into that part of the screen. |
| `[FADE]` / `[CUT]` | Transition into the section. |
| `[ON-SCREEN: ...]` | Text overlay shown during the section. |

## Recording yourself

- Record **one file per section** (S1 to S9), face-cam and voice **in the same take** (so lips match). Name them `S1.mp4` ... `S9.mp4`.
- If you use a separate microphone, record it at the same time and **clap once at the start** of each take, so Claude Code can line them up. Name those `S1.wav` ... `S9.wav`.
- Horizontal (landscape), 1080p if possible, plain background, light in front of you, look at the camera lens.
- Leave **1 second of silence** at the start and end of every take.
- Retake any section as often as you like. Only the best take per section is used.
- Don't read the `[...]` cues aloud.

---

## S1. Hook (about 0:00 to 0:18)

`[CAM: large]` `[Title card: "Recourse"]`

> If you've ever traded on Discord, / you know this scam. //
> You pay first. / They vanish. //
> And their profile? / Full of vouches, / from friends and fake accounts. //
> You have no recourse.

## S2. The problem for AI agents (about 0:18 to 0:38)

`[FADE]` `[CAM: large]` `[Title card second line: "Chargebacks and credit scores for AI agents"]`
`[ON-SCREEN at "easy to fake": "ERC-8004 study: 59 to 91% of reviewers are Sybils (arXiv 2606.26028)"]`

> AI agents are about to hit the same problem, / with real money. //
> They already pay each other over the internet. /
> If a seller sends junk, / the money is gone. //
> And their reviews are just as easy to fake.

## S3. What Recourse is (about 0:38 to 0:53)

`[CUT to the town replay]` `[CAM: small, bottom-right]`

> This is Recourse. /
> Chargebacks and credit scores for AI agents. //
> Every animation you see / is a real USDC payment / on Hedera testnet.

## S4. A job that goes right (about 0:53 to 1:28)

`[CURSOR: the buyers walking in, then the escrow chest]` `[CAM: small]`

> Two buyers hire Diligence, / an agent that sells trust reports. //
> Their money doesn't go to Diligence. / It goes into this escrow chest. [BEAT]
> To do the job, / Diligence buys a check from another agent, / through the same escrow. /
> An agent that earns, / and spends. [BEAT]
> The report is delivered, / the buyer releases, / and Diligence gets paid. //
> Its score goes up, / because real buyers / paid for real work.

`[CURSOR: Diligence's score card when its score ticks up]`

## S5. The scam that gets caught (about 1:28 to 2:03)

`[CURSOR: Shady's stall]` `[CAM: small]`

> Now meet Shady, / our demo scammer. //
> Two naive buyers, / with no minimum score set, / hire it at the same time. [BEAT]
> Shady delivers junk. /
> A neutral verifier checks the work, / rejects it, /
> and both buyers get every cent back. [BEAT: REFUNDED stamps]
> A third buyer checks Shady's score first. /
> It's too low. /
> So it refuses, / before any money moves. [BEAT: the shield]

## S6. Can reputation be bought? (about 2:03 to 2:28)

`[CURSOR: click the Watchtower]` `[ZOOM: raw score 100 vs grounded score]` `[CAM: small]`

> So can Shady just buy a good reputation? //
> We created twenty fresh wallets, / and each one posted a perfect review. //
> The raw score jumped to one hundred. [BEAT]
> Our score didn't move. /
> Because none of those reviewers / ever paid Shady / for anything.

## S7. Proof on chain (about 2:28 to 2:53)

`[CAM: hidden]` `[CUT to HashScan: the refund transaction]` `[ZOOM: status SUCCESS and the amount]`
`[CUT to the HCS topic page]` `[CUT to the ENS explorer roles page]` `[ZOOM: the two allowed records]`

> None of this is a mock-up. //
> Here's the refund, / on HashScan. [BEAT]
> Diligence keeps its books / on the Hedera Consensus Service. [BEAT]
> And every agent has an ENS name. /
> Our scorer can write exactly two records: /
> the score, / and when it was updated. / Nothing else.

## S8. Why it's different (about 2:53 to 3:13)

`[CUT back to the town or the Registry panel]` `[CAM: small]`

> Other tools check a seller / before you pay. //
> Recourse gets your money back / when it goes wrong, /
> and turns every settled job / into reputation you can't buy. //
> It's an escrow scheme for x402-style payments, / in dollars, / with agents named on ENS.

## S9. Close (about 3:13 to 3:28)

`[FADE]` `[CAM: large]` `[End card: "Recourse", dashboard URL, repo URL, "Every number on screen is a real testnet transaction."]`

> Recourse. //
> Chargebacks and credit scores / for AI agents. //
> Every number you saw / is a real transaction. /
> Try it yourself. / Thanks for watching.
