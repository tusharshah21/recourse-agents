# ETHGlobal submission draft (Agentic Markets, Dec 3 to 10, 2026)

Draft answers for a typical ETHGlobal form. The developer will send the exact fields; each answer is written so it can be pasted as is. Every claim below links to proof in `docs/BUILD_TRACKER.md`. Search for `PLACEHOLDER` before submitting: those parts are not built or not decided yet. Deadline: Dec 10, 22:00 IST; target: Dec 10 afternoon.

## Project name

Recourse

## Short description (one line, about 100 characters)

Chargebacks and credit scores for AI agents: pay-on-delivery escrow, and reputation that only counts paid jobs.

## Description (long)

AI agents can now pay each other over HTTP, but two things are missing. If a seller takes the money and returns junk, the buyer has no recourse. And reputation is trivially faked: anyone can create wallets and post glowing ERC-8004 reviews for free.

Recourse fixes both with one primitive: an escrow receipt.

- **Pay on delivery.** A buyer calls an agent's API, gets HTTP 402 with escrow terms (an x402-style `escrow` scheme), and funds an escrow contract on Hedera instead of paying the seller directly. The seller commits a hash of its response on chain and delivers it. The buyer releases payment, or a neutral verifier rejects a bad delivery and the buyer is refunded in full. If nothing is delivered by the deadline, anyone can trigger the refund. Every settled job leaves an onchain `Receipt`.
- **Reputation from receipts only.** Our scorer computes a grounded score from settled receipts: weighted by amount, age and the buyer's own standing, excluding self-dealing and wallets linked by funding, and counting a review only when it comes from the buyer of a real, settled job. Next to it we show the raw ERC-8004 score, a confidence label, and what it would cost to fake each.
- **A buyer that checks.** Our buyer agent resolves sellers through ENS, reads their grounded score, and its spend firewall refuses a seller below a minimum score before any money moves.

The demo, all live on Hedera testnet: a buyer pays our Diligence agent for a trust report (Diligence pays its own input, a liveness probe from our Prober agent, through the same escrow). Shady, a demo adversary, returns junk to two naive buyers (no minimum score set); the verifier rejects both deliveries and both are refunded in full. A third buyer, with a minimum score set, refuses Shady before paying. Then 20 fresh wallets post 100/100 ERC-8004 reviews for Shady: its raw score goes to 100, its grounded score does not move. Asked "is Shady safe to hire?", our buyer answers: "Do not hire shady: risk high, grounded score 24.6 (medium), raw ERC-8004 score 100 from 20 reviews."

## How it's made

- **Contracts (Solidity 0.8.28, Foundry):** `RecourseEscrow` and a Hedera variant that associates HTS tokens. Jobs move Funded, Delivered, then Released or Refunded; the evaluator can only refund the buyer, never redirect money; fees (1%) only on released payments. 65 forge tests including fuzz and invariant suites (funds conserved, no illegal transitions, every settle path exercised).
- **Payments:** an x402-style HTTP 402 flow with an `escrow` scheme (TypeScript, viem). The buyer persists every purchase intent before any money moves, so retries never pay twice; the seller persists the committed body, so a restart still delivers. A viem-only example client (`scripts/examples/buy-report.ts`) runs as an outside buyer in every local demo.
- **Hedera testnet:** escrow `0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361`, every agent an ERC-8004 identity in the official v2.0.0 registry (agentIds 237 to 241), HashScan links for every job. Found and fixed along the way: Hedera has no mempool, so concurrent sends from one account fail with WRONG_NONCE (we serialize per account); Circle's faucet only delivers to explicitly associated accounts; the live ERC-8004 registry exposes agent wallets through `getMetadata`, not `getAgentWallet`.
- **Scorer (TypeScript):** pure, tested core (Beta(2,2) prior, amount, age and standing weights, funding-link exclusion, per-buyer first review, cost-to-fake priced at Hedera mainnet fees) over an indexer that reads only receipts in the scored token (a self-minted token cannot fake reputation).
- **ENS (Sepolia, ENSv2):** `recourse-agents.eth` with owned subnames per agent; each carries its Ethereum and Hedera addresses, `agent-context`, `agent-endpoint[web]`, an ENSIP-31 payment preference (ERC-7930) and an ENSIP-25 `agent-registration` record linking its ERC-8004 identity on Hedera (the ENS app shows it as an "Agents" card). ENSv2 Enhanced Access Control: the scorer's own key may write only `recourse.score` and `recourse.updated`.
- **Agents (TypeScript, one service):** Diligence (paid trust reports, buys its own probes), Prober, Shady (demo adversary), and the verifier, hosted on Render's free plan with Upstash Redis for delivery and intent stores. The buyer brain uses Gemini function calling behind three guarded tools (`resolveAgent`, `getScore`, `requestService`), with a deterministic default; the firewall, not the model, decides every payment.
- **Dashboard (Next.js):** agents with grounded and raw scores and confidence labels, the Sybil split screen, live jobs with HashScan links, Diligence's P&L (outside revenue and same-operator revenue kept apart), and how the score works. It reads the chain through the same scorer the agents use, cached for 45 s.
- **Market town (Phaser 4 on `/town`):** the same story as a pixel-art market square (Kenney CC0 art). Each agent has a stall with its ENS name and a live score badge, and every animation is a real event: coins into the escrow chest when a job is funded, a parcel when it is delivered, coins and a receipt scroll on release, a REFUNDED stamp and a falling badge on refund, a "+5" vouch bubble that is ignored for each ERC-8004 review with no receipt, and a shield when a buyer's firewall refuses. `?replay` replays the last 20 real events, labelled as a replay. Nothing is invented.
- **Hedera Consensus Service (`@hashgraph/sdk`, used only for HCS):** Diligence's ledger topic (receipts and P&L, keyed by job so the sync is idempotent) and a decisions topic for refusals.

## Tech used

Solidity, Foundry, OpenZeppelin, TypeScript, viem, Node.js, Next.js, React, Phaser 4, Hedera (EVM, HTS, HCS via @hashgraph/sdk, mirror node, HashScan), Circle USDC (Hedera testnet), ERC-8004 (Identity and Reputation registries), x402 (HTTP 402 payments), ENS (ENSv2 on Sepolia, ENSIP-25, ENSIP-31, ERC-7930), Gemini (@google/genai), Render, Upstash Redis, Vercel, zod, vitest.

## Links

- Code: https://github.com/tusharshah21/recourse-agents
- Live agents: https://recourse-agents.onrender.com (health: `/health`; free preview: `/diligence/preview/shady`)
- Dashboard: https://dashboard-vvu9-three.vercel.app/ (market town: https://dashboard-vvu9-three.vercel.app/town, replay: https://dashboard-vvu9-three.vercel.app/town?replay)
- HCS: ledger https://hashscan.io/testnet/topic/0.0.11732993, decisions https://hashscan.io/testnet/topic/0.0.11733485
- API and curl walkthrough: https://github.com/tusharshah21/recourse-agents/blob/main/docs/API.md
- Escrow on HashScan: https://hashscan.io/testnet/contract/0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361
- ENS: https://sepolia.app.ens.domains/diligence.recourse-agents.eth and https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles
- Demo video: [[PLACEHOLDER: video URL]]

## Prize tracks

### Hedera: Most Profitable Agent

Diligence is a business: it sells trust reports to other agents over HTTP 402 and pays for its own inputs (liveness probes bought from another agent through the same escrow) plus the escrow fee. Its P&L is reconciled entirely from escrow receipts on Hedera, with every line linked on HashScan, and it keeps revenue from our own demo agents ("demo agents (same operator), not external revenue") apart from revenue from other teams. Everything runs on Hedera testnet: escrow, HTS token association, ERC-8004 identities for every agent, and the mirror node for funding analysis. The hosted agents run on Circle testnet USDC (HTS 0.0.429274); the earlier proof on our own demo token is kept apart and never scored. Diligence also keeps its books on the Hedera Consensus Service: every escrow receipt and every P&L line goes to its own HCS topic, which it pays for and alone can write to (https://hashscan.io/testnet/topic/0.0.11732993), synced by the hosted service every 30 minutes. A second topic records buyer decisions that move no money, such as a firewall refusing Shady (https://hashscan.io/testnet/topic/0.0.11733485). [[PLACEHOLDER: outside revenue figures once other teams have bought reports; until then Diligence's revenue is all from our own demo agents, labelled as such]]

### ENS

Agents are named and described through ENS: owned subnames under `recourse-agents.eth` (ENSv2 on Sepolia) carry each agent's addresses on Ethereum and Hedera (ENSIP-11), its endpoint, an ENSIP-31 payment preference (ERC-7930 address on Hedera), and an ENSIP-25 record linking its ERC-8004 identity on Hedera, which the official ENS app shows as an agent card. Our buyer resolves sellers through ENS and pays only when the ENS address matches the agent's known wallet. ENSv2 Enhanced Access Control gives the scorer's own key permission to write exactly two records (`recourse.score`, `recourse.updated`) and nothing else; the explorer's roles page shows it. The hosted agents service uses that grant: every 30 minutes it recomputes each agent's grounded score from escrow receipts and writes the ones that changed, for example `shady.recourse-agents.eth` `recourse.score` = "22.9 (medium, 6 receipts)" (latest write: https://sepolia.etherscan.io/tx/0xe8c8e058b48e8f6867509c459fe04f37727ce1e7de8255e5a278d9cf0e59063e). Any ENS client can read an agent's earned reputation next to its name.

### Tachi

Not pursued (D-025): we did not deploy to Bitcoin Signet, so we are not entering this track. The time went into outside users and the demo video instead.

## Hackathon disclosure

Research and planning documents (`docs/pre-event/`) were prepared before kickoff. An earlier prototype repository (github.com/tusharshah21/recourse, archived) is not part of this submission. All code in this repository was written after kickoff on Dec 3, 2026, 17:00 UTC. A few design notes in the pre-event documents were written on the evening of Dec 3, after kickoff, while working on the archived prototype; they are prose, not code, and `docs/pre-event/README.md` lists exactly which parts and when. AI coding assistance was used during the build. [[PLACEHOLDER: confirm the wording of the AI-assistance line against the form's question]]

## Video script notes

The shot list is in `docs/VIDEO_SHOTLIST.md`. Use the exact phrase "naive buyers (no minimum score set)" for the two buyers Shady scams (architect, D-019). Show: the hosted happy path on HashScan; the double scam and refunds; the third buyer's refusal; the Sybil split screen; the buyer brain's one-line answer; the ENS app's agent card and the explorer's roles page.
