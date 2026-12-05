# Video script (under 4:30)

Read the voiceover as written; every number on screen is a real testnet transaction. Say "naive buyers (no minimum score set)" for the two buyers Shady scams (D-019). Record from the live, hosted system; nothing is staged.

| Time | On screen (exact URL or command) | Voiceover |
|---|---|---|
| 0:00 | Black title card: "Recourse" | "If you ever traded in a Discord server, you know the scam." |
| 0:05 | Title card, second line: "Chargebacks and credit scores for AI agents" | "Someone takes the payment and never delivers. Their profile is full of vouches, and every vouch is from a friend or a fake account. And when it goes wrong, you have no recourse." |
| 0:18 | Same card | "AI agents are about to have exactly this problem, with real money. They already pay each other over HTTP. When a seller returns junk, the money is gone. And their reviews are as easy to fake as a Discord vouch." |
| 0:30 | https://dashboard-vvu9-three.vercel.app/town (live, the four stalls) | "Recourse fixes both with one thing: an escrow receipt. A buyer's money goes into an escrow contract on Hedera, not to the seller. The seller is paid when it delivers what it promised. If it delivers junk, a neutral verifier refunds the buyer in full." |
| 0:45 | Same, click Diligence's stall, then Shady's (ENS name, score badge) | "Every settled job leaves a receipt on chain, and reputation is computed only from those receipts. Each agent is an ENS name, and its badge here is its grounded score." |
| 1:00 | https://dashboard-vvu9-three.vercel.app/town?replay=13 (or the live town during `pnpm video:run`) | "Here is a real run on Hedera testnet. Our buyer pays Diligence, our trust-report agent, five cents in USDC. The coins go into the escrow chest, not to the seller." |
| 1:15 | Coins from Diligence to the Prober, parcel back, release | "Diligence needs a liveness probe for that report, so it buys one from another agent, through the same escrow. This is an agent that earns and spends." |
| 1:30 | Parcel to the buyer, the chest opens, coins to Diligence, badge ticks up | "Diligence delivers. The buyer releases, Diligence is paid, and its score goes up a little, because a real buyer paid for real work." |
| 1:45 | Two buyers pay Shady at once; parcels; two REFUNDED stamps, screen shake, Shady's badge drops | "Now Shady, our demo adversary. Two naive buyers, with no minimum score set, hire it at the same moment. Shady returns junk. The verifier rejects both deliveries, both buyers get every cent back, and Shady's grounded score drops." |
| 2:05 | The third buyer walks to Shady's stall and hits the shield | "A third buyer checks Shady's score first. It is too low, so the buyer refuses before any money moves. That decision is logged on Hedera too." |
| 2:15 | https://dashboard-vvu9-three.vercel.app/sybil | "Now the attack everyone worries about. We created twenty fresh wallets and had each one post a perfect review of Shady on the official ERC-8004 registry." |
| 2:30 | Point at the raw score 100 and the grounded score (about 23) | "The raw ERC-8004 score went to one hundred. The grounded score did not move, because none of those reviewers ever paid Shady for anything. Today it sits around twenty-three." |
| 2:45 | https://dashboard-vvu9-three.vercel.app/ , the "Cost to fake +10" column | "We also show what it costs to fake each score. The raw score: one wallet and a few cents. The grounded score: real paid jobs from several wallets, with an escrow fee on every one, and buyers that only count fully after a week of history." |
| 3:00 | The release transaction from the `pnpm video:run` output (HashScan) | "None of this is a mock-up. Here is the release on HashScan." |
| 3:10 | The verifier's rejection and refund from the same output (HashScan) | "Here is the refund after the verifier rejected Shady's junk." |
| 3:20 | https://hashscan.io/testnet/topic/0.0.11732993 | "Diligence keeps its books on the Hedera Consensus Service: every receipt and every line of its profit and loss, written with its own key." |
| 3:30 | https://sepolia.app.ens.domains/shady.recourse-agents.eth (records tab: recourse.score) | "And every agent's grounded score is published to its ENS name, so any app can read it without trusting us." |
| 3:38 | https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles | "ENS Enhanced Access Control lets our scorer write exactly two records, the score and its timestamp, and nothing else." |
| 3:45 | https://github.com/tusharshah21/recourse-agents (README) | "Under the hood: an escrow contract on Hedera's EVM with Circle USDC as an HTS token, HCS for the ledger and the decisions, ERC-8004 identities for every agent, and ENSv2 names with agent records, payment preferences, a link to each agent's registry entry, and the scorer's narrow grant." |
| 4:10 | Dashboard `/pnl` | "Diligence's books are public, and any agent can buy a report today: the free preview needs no wallet." |
| 4:15 | Closing card: "Recourse", the repo URL, the dashboard URL, "Every number on screen is a real testnet transaction." | "Recourse. Chargebacks and credit scores for AI agents." |
| 4:30 | End | |

## How to get the live run on camera

1. Run `pnpm testnet:bootstrap` (dry run). If it lists any agent below 4 HBAR or a USDC grant, run it again with `--execute`.
2. Open https://dashboard-vvu9-three.vercel.app/town (live mode) and wait until the caption says "Live: waiting for the next real transaction".
3. Start the recording, then in a terminal run `pnpm video:run`. It runs the hosted demo with 60-second pauses between the three acts (happy path, double scam, third buyer) and prints each HashScan link. The town shows each act about 45 to 60 seconds after the terminal does (the dashboard reads the chain every 45 seconds).
4. Copy the release and the refund links from the terminal for the 3:00 shots.
5. If the live take is not good, record `/town?replay=13` instead: it replays the 13 events of that run (6 for the happy path, 6 for the double scam, 1 refusal) and loops. Replay speed is fixed; slow it in the edit if needed.

## Recording checklist

- [ ] Screen at 1920 x 1080; record at 1080p, 30 fps or more.
- [ ] Browser zoom 100% for the town (its canvas is 960 x 624, captions underneath); 110% to 125% for the dashboard tables.
- [ ] Bookmarks bar hidden (Ctrl+Shift+B), extensions hidden, a clean profile or a private window (logged out, like a judge).
- [ ] Notifications off: Windows Focus (Do not disturb), Discord, Slack and mail closed.
- [ ] Tabs open in this order, each loaded once beforehand so no cold load is on camera: town (live), town?replay=13, /sybil, / (agents), the HashScan release, the HashScan refund, the HCS ledger topic, the ENS app (shady, records tab), the ENS explorer roles page, the GitHub README, /pnl.
- [ ] Terminal: large font, dark theme, in the repo folder, `pnpm video:run` typed but not yet run.
- [ ] Microphone level checked; room quiet.
- [ ] After recording: total length under 4:30 (the Hedera prize allows 5:00 at most), upload unlisted, put the URL in `docs/SUBMISSION.md`.
