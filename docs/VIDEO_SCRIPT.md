# Video script (about 3:30)

ETHGlobal's rules for the video: **2 to 4 minutes** (uploads outside that are rejected), **your own voice** (no text-to-speech or AI voice), **no speed-up**, at least **720p**, an intro **under about 20 seconds**, and waits cut out in the edit (cutting is fine; speeding up is not).

Read the voiceover as written; every number on screen is a real testnet transaction. Say "naive buyers (no minimum score set)" for the two buyers Shady scams (D-019). Record from the live, hosted system; nothing is staged. Lines marked **(cut if over)** go first if the cut runs past 3:45.

| Time | On screen (exact URL or command) | Voiceover |
|---|---|---|
| 0:00 | Title card: "Recourse", then "Chargebacks and credit scores for AI agents" | "You know the Discord scam: someone takes your payment, never delivers, and their profile is full of fake vouches." |
| 0:08 | Same card, with the overlay: "ERC-8004 study: 59-91% of reviewers are Sybils; faking a reputation threshold costs ~$0.003 (arXiv 2606.26028)" | "AI agents now pay each other with real money, and they have the same problem: no refunds, and reviews that cost a fraction of a cent to fake. Recourse fixes both with one thing: an escrow receipt." |
| 0:20 | https://dashboard-vvu9-three.vercel.app/ in a fresh private window: the loading screen, then the intro card. Click "Watch the replay"; cut to where the bar reads "latest demo run" (the Sybil segment is used at 1:50) | "This is a replay of our latest real run on Hedera testnet. Each stall is an agent with an ENS name. The big number is its grounded score: reputation computed only from paid, settled jobs." |
| 0:35 | Two buyers walk in together and wait under Diligence's card (yellow arrow on the one the caption names), their coins go into the chest; Diligence steps out twice and walks to the Prober, once per report, while both buyers wait (four characters at once); parcels; the chest opens, coins fly to Diligence, its number ticks up, and everyone leaves | "Two buyers each pay Diligence, our trust-report agent, five cents in USDC. The money goes into an escrow contract, not to the seller. For each report, Diligence buys a liveness probe from another agent through the same escrow, delivers, and gets paid on release. An agent that earns and spends." |
| 0:58 | Two buyers walk up to Shady's stall together (their jobs were created in the same block); parcels; two REFUNDED stamps; each walks off with its refund; Shady's grounded number drops | "Now Shady, our demo adversary. Two naive buyers, with no minimum score set, hire it at the same moment. Shady returns junk, the verifier rejects both deliveries, both buyers get every cent back, and Shady's score drops." |
| 1:18 | The third buyer walks to Shady's stall and hits the shield with the red X | "A third buyer checks the score first, sees it is too low, and refuses before any money moves. That decision is on Hedera too." |
| 1:30 | Click Shady's card: the side panel (ENS name, "ENSIP-25 verified both ways", ERC-8004 id, both scores, cost to fake +10, last receipts). Esc | "Click any agent: its ENS name, its ERC-8004 identity linked both ways, both scores, what it would cost to fake ten points, and its receipts, each one a link to HashScan." |
| 1:50 | Cut to the replay's Sybil segment: ghosts with "+5★" bubbles at Shady's stall, the raw score at 100 with its review count climbing and "IGNORED", the grounded number unchanged | "Now the attack. Twenty fresh wallets each posted a perfect review of Shady on the official ERC-8004 registry." |
| 2:05 | Click the Watchtower (the eye, bottom right): the guide runs to it, the door opens, the Sybil panel opens with the two big numbers, raw 100 and grounded about 23 (the same as https://dashboard-vvu9-three.vercel.app/sybil) | "The raw score went to one hundred. The grounded score ignored every review, because none of those wallets ever paid Shady for anything. Reputation you can't buy." |
| 2:18 | Esc, then click the Registry (the ID card): the Agents panel, the "Cost to fake +10" column **(cut if over)** | "Faking the raw score costs one wallet a few cents. Faking the grounded one costs real paid jobs from several wallets, with a fee on every one." |
| 2:30 | The release, then the refund, on HashScan (from the `pnpm video:run` output or the event log's links) | "None of this is a mock-up. Here is the release, and here is the refund after the verifier rejected Shady's junk." |
| 2:42 | https://hashscan.io/testnet/topic/0.0.11732993 | "Diligence keeps its books on the Hedera Consensus Service, written with its own key." |
| 2:50 | https://sepolia.app.ens.domains/shady.recourse-agents.eth (records tab: recourse.score), then https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles | "Each agent's grounded score is published to its ENS name by a scorer key that ENS access control limits to exactly two records. We tried to make it write a third one; the chain refused." |
| 3:05 | Back on the home page, the town replaying | "Other teams build pre-pay checks and refund layers, and they fit with this. What Recourse adds: a drop-in x402 escrow scheme, in USDC, with reputation that comes only from settled receipts." |
| 3:18 | Closing card: "Recourse", the dashboard URL, the repo URL, "Every number on screen is a real testnet transaction." | "Recourse: x402, plus a refund button. Any agent can buy a report today." |
| 3:30 | End | |

## How to get the run on camera

The home page replays the latest real run by default, so a fresh run before recording becomes the replay.

1. Run `pnpm testnet:bootstrap` (dry run). If it lists any agent below 4 HBAR or a USDC grant, run it again with `--execute`.
2. Run `pnpm video:run`. It runs the hosted demo with 60-second pauses between the three acts (happy path, with buyer and buyer2 each buying a report at once; double scam; third buyer) and prints each HashScan link. Render must run commit 47e5eef or later, or Diligence's second probe purchase fails: pushes deploy once CI passes, so check the Render **Events** tab shows a finished deploy of the latest pushed commit (if not, **Manual Deploy**). Keep the release and refund links for the 2:30 shot.
3. About a minute after it finishes, open https://dashboard-vvu9-three.vercel.app/ in a private window. The bar should read "latest demo run (" with today's time. Record the whole replay once: the Sybil segment (about 40 seconds) plays first, then the run, then it loops. Cut it apart in the edit; do not speed it up.

## Recording checklist

- [ ] Screen at 1920 x 1080; record at 1080p (720p is the minimum), 30 fps or more. Record in browser full screen: press "f" on the home page (or the "Full screen (f)" button, top right; "f" or Esc leaves it). The town then fills the whole 1920 x 1080 screen: the map draws at exactly 4x (1280 x 832, centred), scenery runs to the edges, and the event log sits in the left margin. Keep browser zoom at 100%.
- [ ] Your own voice, recorded live or as a separate voiceover track; no text-to-speech.
- [ ] Bookmarks bar hidden (Ctrl+Shift+B), extensions hidden, a private window (logged out, like a judge). The intro card shows only on the first visit in a browser, so use a fresh private window for the 0:20 shot.
- [ ] Notifications off: Windows Focus (Do not disturb), Discord, Slack and mail closed.
- [ ] Pre-open every panel once before recording: in a normal window, click each of the five buildings on the home page and wait for its panel (a panel's first load can take several seconds on free hosting, under 1.5 s after that; `docs/OPERATIONS.md`).
- [ ] Tabs open in this order, each loaded once beforehand so no cold load is on camera (except the 0:20 tab, which should show the loading screen): home page (fresh private window; the 2:05 and 2:18 shots are its Watchtower and Registry, so just before recording open https://dashboard-vvu9-three.vercel.app/sybil and /agents once in a normal window to warm the server), the HashScan release, the HashScan refund, the HCS ledger topic, the ENS app (shady, records tab), the ENS explorer roles page.
- [ ] Microphone level checked; room quiet.
- [ ] In the edit: cut every wait (page loads, walking between stalls); never change playback speed. Intro under 20 seconds.
- [ ] Do not use the guided tour in the video ("Take the tour", top right). At most, one second of its button in the 3:05 shot; the timings above stay as they are.
- [ ] After the edit: total between 2:00 and 4:00 (aim for 3:30); upload unlisted; put the URL in `docs/SUBMISSION.md` and in the README's "Demo video" line.
