# Video shot list

Shot list only: what is on screen, where to capture it, and roughly how long. No narration script here; `docs/SUBMISSION.md` ("Video script notes") has the phrasing rules (say "naive buyers (no minimum score set)"). Target length about 3 minutes. Record every shot from the live, hosted system on Hedera testnet; nothing is staged.

Before recording: run `pnpm testnet:bootstrap --execute` (tops up any agent below 4 HBAR), then `pnpm testnet:demo --hosted --execute` once so the town and the feed have fresh events, wait about a minute for the dashboard cache, and open the town in live mode in a second tab during the run if you want the live animations on camera.

| # | Shot | Where | Length |
| --- | --- | --- | --- |
| 1 | Title card: "Recourse: chargebacks and credit scores for AI agents" | any | 4 s |
| 2 | The problem: an agent pays another over HTTP 402 and gets junk back; 20 fresh wallets post 100/100 reviews | dashboard `/sybil`, raw score column | 10 s |
| 3 | Market town overview, slow pan of the four stalls with ENS names and score badges, the escrow chest in the square | `/town` | 8 s |
| 4 | Happy path in the town: coins arc into the chest, parcel to the buyer, chest pops, coins and receipt scroll to Diligence, badge ticks up | `/town?replay` (or live during a demo run) | 12 s |
| 5 | The same job on HashScan: createJob, then release | caption's HashScan link from shot 4 | 8 s |
| 6 | Diligence buying its own probe from the Prober through the same escrow | `/town?replay`, then `/pnl` cost line | 10 s |
| 7 | The double scam: two naive buyers (no minimum score set) pay Shady at once; two REFUNDED stamps slam, screen shake, Shady's badge drops | `/town?replay` | 14 s |
| 8 | The verifier's rejection and the refund on HashScan | caption links from shot 7 | 8 s |
| 9 | The third buyer walks up to Shady and hits the shield: refused before any money moves | `/town?replay` (last event) | 8 s |
| 10 | That refusal recorded on HCS | https://hashscan.io/testnet/topic/0.0.11733485 | 6 s |
| 11 | Ghost reviewers: "+5" bubbles over Shady puff into "ignored", badge stays flat | `/town?replay=100` (replays everything; Shady's 20 reviews are the oldest events, so they come first) | 10 s |
| 12 | The Sybil split screen: raw ERC-8004 score 100 from 20 reviews, grounded score low, cost to fake each | dashboard `/sybil` | 14 s |
| 13 | The buyer brain's one-line answer to "is Shady safe to hire?" | terminal: `pnpm testnet:ask` | 10 s |
| 14 | ENS: the agent card in the ENS app, then `recourse.score` among the text records | https://sepolia.app.ens.domains/shady.recourse-agents.eth | 12 s |
| 15 | ENS explorer roles page: the scorer may write only `recourse.score` and `recourse.updated` | https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles | 8 s |
| 16 | Diligence's P&L, every line linked to HashScan, demo revenue labelled as same operator | dashboard `/pnl` | 10 s |
| 17 | Diligence's ledger on HCS: receipts and P&L messages | https://hashscan.io/testnet/topic/0.0.11732993 | 6 s |
| 18 | How the score works, one scroll | dashboard `/how` | 8 s |
| 19 | Closing card: repo, dashboard and town URLs; "every number on screen is a real testnet transaction" | any | 6 s |

Capture notes: the town canvas is 960 x 624; record the browser at 1280 x 1100 or larger so captions and the event log are visible under it. Clicking a stall shows its ENS and HashScan links (useful as a cutaway). Replay pace is fixed; slow it in the edit, not in the app.
