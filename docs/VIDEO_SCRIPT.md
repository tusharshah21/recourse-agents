# Video script (about 4:15)

Read the voiceover as written; every number on screen is a real testnet transaction. Say "naive buyers (no minimum score set)" for the two buyers Shady scams (D-019). Record from the live, hosted system; nothing is staged. If the cut runs long, trim the 3:45 "under the hood" line first.

| Time | On screen (exact URL or command) | Voiceover |
|---|---|---|
| 0:00 | Black title card: "Recourse" | "If you ever traded in a Discord server, you know the scam." |
| 0:05 | Title card, second line: "Chargebacks and credit scores for AI agents" | "Someone takes the payment and never delivers. Their profile is full of vouches, and every vouch is from a friend or a fake account. And when it goes wrong, you have no recourse." |
| 0:18 | Same card, with an on-screen overlay: "ERC-8004 study: 59-91% of reviewers are Sybils; faking a reputation threshold costs ~$0.003 (arXiv 2606.26028)" | "AI agents are about to have exactly this problem, with real money. They already pay each other over HTTP. When a seller returns junk, the money is gone. And their reviews are as easy to fake as a Discord vouch." |
| 0:30 | https://dashboard-vvu9-three.vercel.app/ in a fresh private window: the loading screen ("Recourse", the tagline, the progress bar), then the intro card | "Recourse fixes both with one thing: an escrow receipt. A buyer's money goes into an escrow contract on Hedera, not to the seller. The seller is paid when it delivers. If it delivers junk, a neutral verifier refunds the buyer in full." |
| 0:45 | Click "Watch the replay". The bar reads "REPLAY ... latest demo run" (cut the Sybil segment that plays first; it is used at 2:20). Hover the four score cards | "This is a replay of our latest real run on Hedera testnet. Each stall is an agent with an ENS name. The big number on its card is its grounded score: reputation computed only from paid, settled jobs." |
| 1:00 | Coins from the buyer into the chest; coins from Diligence to the Prober; parcels; the chest opens and coins fly to Diligence, its grounded number ticks up | "Our buyer pays Diligence, a trust-report agent, five cents in USDC. The coins go into the escrow chest, not to the seller. Diligence needs a liveness probe, so it buys one from another agent through the same escrow. This is an agent that earns and spends. Diligence delivers, the buyer releases, and its score goes up a little." |
| 1:25 | Two buyers pay Shady at once; parcels; two REFUNDED stamps on Shady's stall, Shady's grounded number drops | "Now Shady, our demo adversary. Two naive buyers, with no minimum score set, hire it at the same moment. Shady returns junk. The verifier rejects both deliveries, both buyers get every cent back, and Shady's grounded score drops." |
| 1:45 | The third buyer walks to Shady's stall and hits the shield with the red X | "A third buyer checks Shady's score first. It is too low, so the buyer refuses before any money moves. That decision is logged on Hedera too." |
| 1:55 | Click Shady's card: the side panel (ENS name, ERC-8004 id, grounded and raw scores, cost to fake +10, last receipts). Then Esc | "Click any agent and you get its ENS name, its ERC-8004 identity, both scores, what it would cost to fake ten more points, and its last receipts." |
| 2:05 | The event log (bottom left): click one "HashScan" link, the transaction opens | "And every animation in the event log links to its transaction on HashScan." |
| 2:15 | https://dashboard-vvu9-three.vercel.app/sybil (top bar, "Under the hood", Sybil attack): the two big numbers | "Now the attack everyone worries about. Twenty fresh wallets each posted a perfect review of Shady on the official ERC-8004 registry." |
| 2:25 | Cut in 5 seconds of the replay's Sybil segment: ghosts with "+5★" bubbles, Shady's card at raw 100 with its review count climbing and "IGNORED", the grounded number unchanged. Back to /sybil | "The raw ERC-8004 score went to one hundred. The grounded score ignored every one of those reviews, because none of those wallets ever paid Shady for anything. Today it sits around twenty-three." |
| 2:45 | https://dashboard-vvu9-three.vercel.app/agents, the "Cost to fake +10" column | "We show what it costs to fake each score. The raw score: one wallet and a few cents. The grounded score: real paid jobs from several wallets, an escrow fee on every one, and buyers that only count fully after a week of history." |
| 3:00 | The release transaction from the `pnpm video:run` output, or the event log's link (HashScan) | "None of this is a mock-up. Here is the release on HashScan." |
| 3:10 | The verifier's rejection and refund from the same output (HashScan) | "Here is the refund after the verifier rejected Shady's junk." |
| 3:20 | https://hashscan.io/testnet/topic/0.0.11732993 | "Diligence keeps its books on the Hedera Consensus Service: every receipt and every line of its profit and loss, written with its own key." |
| 3:30 | https://sepolia.app.ens.domains/shady.recourse-agents.eth (records tab: recourse.score) | "Every agent's grounded score is published to its ENS name, so any app can read it without trusting us." |
| 3:38 | https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles | "ENS Enhanced Access Control lets our scorer write exactly two records, the score and its timestamp, and nothing else." |
| 3:45 | https://github.com/tusharshah21/recourse-agents (README). First to trim | "Under the hood: an escrow contract on Hedera's EVM with Circle USDC as an HTS token, HCS for the ledger and the decisions, ERC-8004 identities for every agent, and ENSv2 names with agent records and payment preferences." |
| 4:00 | Back on the home page, the town replaying; then the closing card: "Recourse", the repo URL, the dashboard URL, "Every number on screen is a real testnet transaction." | "Recourse. Chargebacks and credit scores for AI agents. Any agent can buy a report today; the free preview needs no wallet." |
| 4:15 | End | |

## How to get the run on camera

The home page replays the latest real run by default, so a fresh run before recording becomes the replay.

1. Run `pnpm testnet:bootstrap` (dry run). If it lists any agent below 4 HBAR or a USDC grant, run it again with `--execute`.
2. Run `pnpm video:run`. It runs the hosted demo with 60-second pauses between the three acts (happy path, double scam, third buyer) and prints each HashScan link. Keep the release and refund links for the 3:00 shots.
3. About a minute after it finishes, open https://dashboard-vvu9-three.vercel.app/ in a private window. The bar should read "latest demo run (" with today's time. Record the replay: after the Sybil segment (about 40 seconds) the run plays in order and loops.
4. Optional, for a live take instead: open https://dashboard-vvu9-three.vercel.app/?live, start recording, then run `pnpm video:run`. The town shows each act about 45 to 60 seconds after the terminal does (the dashboard reads the chain every 45 seconds).

## Recording checklist

- [ ] Screen at 1920 x 1080; record at 1080p, 30 fps or more. At browser zoom 100% the town draws at exactly 4x (1280 x 832), with the event log beside it.
- [ ] Bookmarks bar hidden (Ctrl+Shift+B), extensions hidden, a private window (logged out, like a judge). The intro card shows only on the first visit in a browser, so use a fresh private window for the 0:30 shot.
- [ ] Notifications off: Windows Focus (Do not disturb), Discord, Slack and mail closed.
- [ ] Tabs open in this order, each loaded once beforehand so no cold load is on camera (except the 0:30 tab, which should show the loading screen): home page (fresh private window), /sybil, /agents, the HashScan release, the HashScan refund, the HCS ledger topic, the ENS app (shady, records tab), the ENS explorer roles page, the GitHub README.
- [ ] Terminal: large font, dark theme, in the repo folder.
- [ ] Microphone level checked; room quiet.
- [ ] After recording: total length about 4:15 (the Hedera prize allows 5:00 at most), upload unlisted, put the URL in `docs/SUBMISSION.md` and in the README's "Demo video" line.
