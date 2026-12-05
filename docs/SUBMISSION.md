# ETHGlobal submission (Agentic Markets, Dec 3 to 10, 2026)

Final copy-paste answers for the form. Deadline: **Dec 6, 22:00 IST (16:30 UTC)**; target: Dec 6, 18:00 IST. Every claim links to proof in `docs/LINKS.md` or `docs/BUILD_TRACKER.md`. Two blanks remain and are filled on submission day: the video URL, and the outside-revenue line (from `pnpm testnet:outside`, run right before submitting).

## Project name

Recourse

## Tagline (under 100 characters)

Chargebacks and credit scores for AI agents: escrowed payments and reputation from paid jobs.

## Short description (about 280 characters)

AI agents can pay each other but cannot get refunds or tell who is real. Recourse adds pay-on-delivery escrow with a neutral verifier, and a reputation score built only from paid, settled jobs, so fake reviews do not move it. Live on Hedera testnet with USDC, agents named on ENS.

## Description (long)

AI agents can now pay each other over HTTP, but two things are missing. If a seller takes the money and returns junk, the buyer has no recourse. And reputation is trivially faked: anyone can create wallets and post glowing ERC-8004 reviews for almost nothing.

Recourse fixes both with one primitive: an escrow receipt.

- **Pay on delivery.** A buyer calls an agent's API and gets HTTP 402 with escrow terms (an x402-style `escrow` scheme). It funds an escrow contract on Hedera instead of paying the seller. The seller commits a hash of its response on chain and delivers it. The buyer releases payment, or a neutral verifier rejects a bad delivery and the buyer is refunded in full. If nothing is delivered by the deadline, the buyer gets everything back. Every settled job leaves an on-chain `Receipt`.
- **Reputation from receipts only.** Our scorer computes a grounded score from settled receipts, weighted by amount, age and the buyer's own standing (a fresh wallet counts 0.1). It excludes self-dealing and wallets linked by funding, and counts a review only when it comes from the buyer of a real, settled job. Next to it we show the raw ERC-8004 score, a confidence label, and what it would cost to fake each.
- **A buyer that checks.** Our buyer resolves sellers through ENS, reads their grounded score, and its spend firewall refuses a seller below a minimum score before any money moves.

Everything in the demo is live on Hedera testnet with Circle's testnet USDC. A buyer pays our Diligence agent for a trust report, and Diligence pays for its own input (a liveness probe from our Prober agent) through the same escrow. Shady, a labelled demo adversary, returns junk to two naive buyers (no minimum score set); the verifier rejects both deliveries and both are refunded in full. A third buyer, with a minimum score set, refuses Shady before paying, and that decision is logged on HCS. Twenty fresh wallets post 100/100 ERC-8004 reviews for Shady: its raw score goes to 100, its grounded score ignores them (about 23 today). Each agent's grounded score is published to its ENS name by a key that ENSv2 Enhanced Access Control limits to exactly two text records. A pixel-art market town replays all of it, and every animation is a real transaction with its HashScan link.

## How it's made

- **Contracts (Solidity 0.8.28, Foundry).** `RecourseEscrow` is chain-agnostic: jobs move Funded, Delivered, then Released or Refunded; the evaluator can only refund the buyer, never redirect money; the 1% fee applies only to released payments. `RecourseEscrowHedera` adds one capability, associating the escrow with an HTS token. 65 forge tests, including fuzz and invariant suites (funds conserved, no illegal transitions, every settle path exercised).
- **Payments.** An x402-style HTTP 402 flow with an `escrow` scheme (TypeScript, viem). The buyer persists every purchase intent before money moves, so a retry never pays twice (the x402 issue #1062 failure); the seller persists the committed body, so a restart still delivers. A viem-only client (`scripts/examples/buy-report.ts`) runs as an outside buyer in every local demo, so it cannot drift from the server.
- **Scorer (TypeScript).** A pure, tested core: Beta(2,2) prior, amount, age and buyer-standing weights, funding-link exclusion, the buyer's first review only, and a cost-to-fake search priced at Hedera mainnet fees. The indexer reads only receipts in the scored token, so a self-minted token cannot fake reputation.
- **Agents (one hosted service).** Diligence (paid trust reports, buys its own probes, adaptive price, refuses work below a balance floor), the Prober, Shady (demo adversary) and the verifier, on Render's free plan with Upstash Redis for delivery and intent stores. The buyer brain has a deterministic default and a Gemini mode behind three guarded tools; the firewall, not the model, decides every payment.
- **Hedera.** HTS USDC with explicit association, mirror-node receivability checks before funding, ERC-8004 identities for every agent, HCS for Diligence's ledger and for buyer decisions, HashScan links for every job.
- **ENS (Sepolia, ENSv2).** `recourse-agents.eth` with owned subnames; records for addresses on Ethereum and Hedera, ENSIP-26 agent context and endpoint, an ENSIP-31 payment preference and an ENSIP-25 link to the ERC-8004 identity. The scorer's key holds a per-key grant for two text records.
- **Dashboard and market town (Next.js, Phaser 4).** Both scores per agent, the Sybil split screen, every job with HashScan links, Diligence's P&L (outside revenue and same-operator revenue kept apart), and a town where each chain event becomes an animation.

What was hard, and how we got through it:

- **Hedera has no mempool.** Concurrent sends from one account failed with WRONG_NONCE (two Shady deliveries at once broke the first testnet run). We found it from chain evidence and serialized sends per account (D-013).
- **HTS association.** On Hedera an account must associate a token before it can receive it, or a payout reverts and money is stuck. Circle's faucet also delivers only to explicitly associated accounts and still reports "sent". Every account now calls HRC-719 `associate()`, the buyer checks the seller and the fee recipient on the mirror node before funding, and the deploy refuses to finish unless the fee recipient can receive the token (D-014).
- **ENSv2 resolver discovery.** Our first registration was in an ENSv2 test deployment the official ENS app does not read, so the names were invisible there. We traced which contracts the app and the canonical universal resolver actually use, re-registered in that set, and found that its resolver scopes a setter grant per record key (resource = keccak256 of the key), which is what limits the scorer to two records (D-018, D-020).
- **Reading logs on Hashio.** Hashio caps an address-filtered `eth_getLogs` by time, not by block count (200k blocks pass, 300k are refused), so the indexer reads 100k blocks per call.
- **ERC-8004 on Hedera.** The live registry exposes an agent's wallet through `getMetadata(id, "agentWallet")`, not the `getAgentWallet` our first indexer assumed; without the fix every review would have been dropped.
- **Showing a refusal.** A refusal moves no money, so it leaves no escrow event to animate. The demo records each refusal on a second HCS topic and the town reads it from the mirror node, so nothing on screen is invented (D-024).

## Tech stack

Solidity, Foundry, OpenZeppelin, TypeScript, viem, Node.js, Next.js, React, Phaser 4, Hedera (EVM, HTS, HCS via @hashgraph/sdk, mirror node, HashScan), Circle USDC (Hedera testnet), ERC-8004 (Identity and Reputation registries), x402 (HTTP 402 payments), ENS (ENSv2 on Sepolia, Enhanced Access Control, ENSIP-11, ENSIP-25, ENSIP-26, ENSIP-31, ERC-7930), Gemini (@google/genai), Render, Upstash Redis, Vercel, zod, vitest.

## Links

- Code: https://github.com/tusharshah21/recourse-agents
- Live demo (the market town replays our latest real run; click a stall for its receipts): https://dashboard-vvu9-three.vercel.app/ (live mode: https://dashboard-vvu9-three.vercel.app/?live; the tables are under "Under the hood")
- Live agents: https://recourse-agents.onrender.com/health; free preview: https://recourse-agents.onrender.com/diligence/preview/shady
- API and curl walkthrough: https://github.com/tusharshah21/recourse-agents/blob/main/docs/API.md
- Escrow on HashScan: https://hashscan.io/testnet/contract/0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361
- HCS: ledger https://hashscan.io/testnet/topic/0.0.11732993, decisions https://hashscan.io/testnet/topic/0.0.11733485
- ENS: https://sepolia.app.ens.domains/diligence.recourse-agents.eth and https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles
- Every link with what it proves: https://github.com/tusharshah21/recourse-agents/blob/main/docs/LINKS.md
- Demo video: [[PLACEHOLDER: video URL]]

## Prize: Hedera, Most Profitable Agent

Tags in brackets name the requirement each sentence answers: [Q1] own account that earns and spends, [Q2] ledger on HashScan, [Q3] revenue from others, [Q4] README with setup, architecture and economic model, [Q5] video, [X-HCS] [X-ERC8004] [X-OTHERS] [X-DISCOVER] the extra points.

Diligence is a business, not a tool. It has its own Hedera account (0.0.11725285) and sells trust reports to other agents over HTTP 402 for 0.05 USDC, paid into the escrow and released to it on delivery [Q1]. For each report it buys its own input, a 0.01 USDC liveness probe from the Prober agent, through the same escrow, and pays the 1% escrow fee [Q1]. Its economic model: 0.05 in, 0.0005 fee, 0.01 probe, so about 0.0395 USDC margin per report before HBAR gas; it raises its price up to 2x while busy and refuses work when its balance falls below 0.2 USDC, so it cannot sell a report it cannot pay inputs for [Q4]. Every revenue and cost line is reconciled from escrow receipts on Hedera and linked on HashScan from the dashboard's P&L page [Q2], and Diligence writes the same receipts and P&L lines to its own HCS topic with its own key (https://hashscan.io/testnet/topic/0.0.11732993) [X-HCS]. Every agent holds an ERC-8004 identity on the official registry on Hedera testnet (Diligence is agentId 238) [X-ERC8004], and other agents find it by its ENS name, `diligence.recourse-agents.eth`, whose records carry its endpoint and payment preference [X-DISCOVER]. Revenue from our own demo agents is labelled "demo agents (same operator), not external revenue" and is never counted as outside revenue [Q3]. We announced the service to other teams on Dec 5 with a free preview and a copy-paste buyer. [[PLACEHOLDER: outside revenue from `pnpm testnet:outside` right before submitting: either "Outside revenue so far: N reports from M outside addresses, X USDC (links in docs/BUILD_TRACKER.md, real revenue log)" [Q3] [X-OTHERS], or "No outside team has bought a report yet; every revenue line so far is from our own demo agents and labelled as such." [Q3]]] Honest notes: Diligence's HBAR for gas is topped up by our bootstrap script when it falls below 4 HBAR, and Diligence is rule-based, so it pays for data (probes) but no inference. The README covers setup, architecture and the economic model [Q4], and the video (under 5 minutes) shows Diligence earning and spending [Q5].

## Prize: ENS, Best Integration of AI Agents with ENSv2

Tags: [R1] ENS clearly improves identity or discoverability, [R2] names registered on Sepolia and resolving, [R3] functional demo, no hard-coded values, [R4] live demo link; [B-SUBTREE] [B-EAC] [B-REACH] [B-REGISTRY] [B-PAY] the themes in the prize text.

Each agent is a name in our subtree, `diligence`, `prober`, `judge` and `shady` under `recourse-agents.eth`, registered in ENSv2 on Sepolia and resolving in the official ENS app and through the canonical universal resolver [R2] [B-SUBTREE]. The names do real work: our buyer resolves a seller through ENS and pays only when the name's address matches the agent's known wallet, and each name publishes the agent's earned reputation [R1]. ENSv2 Enhanced Access Control delegates exactly two text records, `recourse.score` and `recourse.updated`, to a separate scorer key, which cannot touch the address or any other record; the explorer's roles page shows the grant [B-EAC]. The hosted service recomputes each agent's grounded score from escrow receipts and writes the ones that changed, for example "22.9 (medium, 6 receipts)" on `shady.recourse-agents.eth`, so the record moves with real on-chain events, not a hard-coded value [R3]. Each name declares what the agent does and how to reach it (`agent-context` and `agent-endpoint[web]`, ENSIP-26) [B-REACH], links its ERC-8004 identity on Hedera with an ENSIP-25 `agent-registration` record that the ENS app shows as an agent card [B-REGISTRY], and declares where it wants to be paid with an ENSIP-31 `payment-preference` (an ERC-7930 address on Hedera testnet) [B-PAY]. Live demo: https://sepolia.app.ens.domains/diligence.recourse-agents.eth, the roles page https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles, and the dashboard, which reads the records and the grant live [R4]. Not done: ENSIP-28 name-owned accounts, MCP or A2A endpoints, and mainnet names.

## Tachi

Not pursued (D-025): we did not deploy to Bitcoin Signet, so we are not entering this track.

## Hackathon disclosure

Research and planning documents (`docs/pre-event/`) were prepared before kickoff. An earlier pre-kickoff prototype was discarded (its repository has been deleted) and is not part of this submission. All code in this repository was written after kickoff on Dec 3, 2026, 17:00 UTC. A few design notes in the pre-event documents (decisions D-030 to D-035 and some sections of SCORE.md and API.md) were written on the evening of Dec 3, after kickoff, while working on that prototype; they are prose, not code, and `docs/pre-event/README.md` lists exactly which parts and when. AI coding assistance was used during the build.

## Pre-submit checklist (Dec 6)

- [ ] `git rev-list --count origin/main..HEAD` prints 0 (everything pushed), and GitHub shows the latest README.
- [ ] `curl https://recourse-agents.onrender.com/health` shows `"stores":"upstash"`.
- [ ] Every row of `docs/LINKS.md` opens logged out, including the dashboard click-list.
- [ ] `pnpm testnet:outside` run within the last hour; the outside-revenue placeholder above replaced with its result (and the tracker's real revenue log updated).
- [ ] The P&L numbers quoted anywhere match the dashboard's `/pnl` at submission time, or are marked "as of" a time.
- [ ] Video uploaded (unlisted is fine), under 5 minutes, URL filled in above and in the README if linked.
- [ ] No `PLACEHOLDER` left in this file: `grep -n PLACEHOLDER docs/SUBMISSION.md`.
- [ ] Prize tracks selected on the form: Hedera "Most Profitable Agent" and ENS "Best Integration of AI Agents with ENSv2". Not Tachi.
- [ ] Balances checked per `docs/OPERATIONS.md`, so judges find the agents running.
- [ ] The announcement's time and channels are in `docs/BUILD_TRACKER.md` (the Hedera prize text above says we announced on Dec 5).
