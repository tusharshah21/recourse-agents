# ETHGlobal submission (Agentic Markets, Dec 3 to 10, 2026)

Final copy-paste answers for the form. Deadline: **Dec 6, 22:00 IST (16:30 UTC)**; target: Dec 6, 18:00 IST. Every claim links to proof in `docs/LINKS.md` or `docs/process/BUILD_TRACKER.md`. Two blanks remain and are filled on submission day: the video URL, and the outside-revenue line (from `pnpm testnet:outside`, run right before submitting).

## Project name

Recourse

## Tagline (under 100 characters)

Chargebacks and credit scores for AI agents: escrowed payments and reputation from paid jobs.

## Positioning lines (for the form, the showcase and the video)

- Reputation you can't buy: every point is a settled escrow receipt.
- x402, plus a refund button.
- Pay on delivery, in dollars.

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
- **ENS (Sepolia, ENSv2).** `recourse-agents.eth` with owned subnames; records for addresses on Ethereum and Hedera, ENSIP-26 agent context and endpoint, an ENSIP-31 payment preference, an ENSIP-25 link to the ERC-8004 identity (checked both ways), and ENSIP-28 name-owned accounts with each agent's EIP-712 consent. The scorer's key holds a per-key grant for two text records, and a rejected write outside them is on chain.
- **Dashboard and market town (Next.js, Phaser 4).** Both scores per agent, the Sybil split screen, every job with HashScan links, Diligence's P&L (outside revenue and same-operator revenue kept apart), and a town where each chain event becomes an animation.

What was hard, and how we got through it:

- **Hedera has no mempool.** Concurrent sends from one account failed with WRONG_NONCE (two Shady deliveries at once broke the first testnet run). We found it from chain evidence and serialized sends per account (D-013).
- **HTS association.** On Hedera an account must associate a token before it can receive it, or a payout reverts and money is stuck. Circle's faucet also delivers only to explicitly associated accounts and still reports "sent". Every account now calls HRC-719 `associate()`, the buyer checks the seller and the fee recipient on the mirror node before funding, and the deploy refuses to finish unless the fee recipient can receive the token (D-014).
- **ENSv2 resolver discovery.** Our first registration was in an ENSv2 test deployment the official ENS app does not read, so the names were invisible there. We traced which contracts the app and the canonical universal resolver actually use, re-registered in that set, and found that its resolver scopes a setter grant per record key (resource = keccak256 of the key), which is what limits the scorer to two records (D-018, D-020).
- **Reading logs on Hashio.** Hashio caps an address-filtered `eth_getLogs` by time, not by block count (200k blocks pass, 300k are refused), so the indexer reads 100k blocks per call.
- **ERC-8004 on Hedera.** The live registry exposes an agent's wallet through `getMetadata(id, "agentWallet")`, not the `getAgentWallet` our first indexer assumed; without the fix every review would have been dropped.
- **Showing a refusal.** A refusal moves no money, so it leaves no escrow event to animate. The demo records each refusal on a second HCS topic and the town reads it from the mirror node, so nothing on screen is invented (D-024).

## Tech stack

Solidity, Foundry, OpenZeppelin, TypeScript, viem, Node.js, Next.js, React, Phaser 4, Hedera (EVM, HTS, HCS via @hashgraph/sdk, mirror node, HashScan), Circle USDC (Hedera testnet), ERC-8004 (Identity and Reputation registries), x402 (HTTP 402 payments), ENS (ENSv2 on Sepolia, Enhanced Access Control, ENSIP-11, ENSIP-25, ENSIP-26, ENSIP-28, ENSIP-31, ERC-7930), a UCP-style `/.well-known/ucp` discovery document, Gemini (@google/genai), Render, Upstash Redis, Vercel, zod, vitest.

## Links

- Code: https://github.com/tusharshah21/recourse-agents
- Live demo (the market town replays our latest real run; click a stall for its receipts): https://dashboard-vvu9-three.vercel.app/ (live mode: https://dashboard-vvu9-three.vercel.app/?live; the tables are the town's buildings, e.g. https://dashboard-vvu9-three.vercel.app/sybil)
- Live agents: https://recourse-agents.onrender.com/health; free preview: https://recourse-agents.onrender.com/diligence/preview/shady
- API and curl walkthrough: https://github.com/tusharshah21/recourse-agents/blob/main/docs/API.md
- Escrow on HashScan: https://hashscan.io/testnet/contract/0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361
- HCS: ledger https://hashscan.io/testnet/topic/0.0.11732993, decisions https://hashscan.io/testnet/topic/0.0.11733485
- ENS: https://sepolia.app.ens.domains/diligence.recourse-agents.eth and https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles
- Every link with what it proves: https://github.com/tusharshah21/recourse-agents/blob/main/docs/LINKS.md
- Demo video: [[PLACEHOLDER: video URL]]

## Prize: Hedera, Most Profitable Agent

Tags in brackets name the requirement each sentence answers: [Q1] own account that earns and spends, [Q2] ledger on HashScan, [Q3] revenue from others, [Q4] README with setup, architecture and economic model, [Q5] video, [X-HCS] [X-ERC8004] [X-OTHERS] [X-DISCOVER] the extra points.

Diligence is a business, not a tool. It has its own Hedera account (0.0.11725285) and sells trust reports to other agents over HTTP 402 for 0.05 USDC, paid into the escrow and released to it on delivery [Q1]. For each report it buys its own input, a 0.01 USDC liveness probe from the Prober agent, through the same escrow, and pays the 1% escrow fee [Q1]. Its economic model: 0.05 in, 0.0005 fee, 0.01 probe, so about 0.0395 USDC margin per report before HBAR gas; it raises its price up to 2x while busy and refuses work when its balance falls below 0.2 USDC, so it cannot sell a report it cannot pay inputs for [Q4]. Every revenue and cost line is reconciled from escrow receipts on Hedera and linked on HashScan from the dashboard's P&L page [Q2], and Diligence writes the same receipts and P&L lines to its own HCS topic with its own key (https://hashscan.io/testnet/topic/0.0.11732993) [X-HCS]. Every agent holds an ERC-8004 identity on the official registry on Hedera testnet (Diligence is agentId 238) [X-ERC8004], and other agents find it by its ENS name, `diligence.recourse-agents.eth`, whose records carry its endpoint and payment preference, and through a UCP-style discovery document at https://recourse-agents.onrender.com/.well-known/ucp that lists each agent's endpoint, paid routes, prices and the x402 escrow payment handler (modelled on the Universal Commerce Protocol's business profile; not a conformant UCP profile) [X-DISCOVER]. Revenue from our own demo agents is labelled "demo agents (same operator), not external revenue" and is never counted as outside revenue [Q3]. We announced the service to other teams on Dec 5 with a free preview and a copy-paste buyer. [[PLACEHOLDER: outside revenue from `pnpm testnet:outside` right before submitting: either "Outside revenue so far: N reports from M outside addresses, X USDC (links in docs/process/BUILD_TRACKER.md, real revenue log)" [Q3] [X-OTHERS], or "No outside team has bought a report yet; every revenue line so far is from our own demo agents and labelled as such." [Q3]]] Honest notes: Diligence's HBAR for gas is topped up by our bootstrap script when it falls below 4 HBAR, and Diligence is rule-based, so it pays for data (probes) but no inference. The README covers setup, architecture and the economic model [Q4], and the video (about 3:30) shows Diligence earning and spending [Q5].

## Prize: ENS, Best Integration of AI Agents with ENSv2

Tags: [R1] ENS clearly improves identity or discoverability, [R2] names registered on Sepolia and resolving, [R3] functional demo, no hard-coded values, [R4] live demo link; [B-SUBTREE] [B-EAC] [B-REACH] [B-REGISTRY] [B-PAY] the themes in the prize text.

Each agent is a name in our subtree, `diligence`, `prober`, `judge` and `shady` under `recourse-agents.eth`, registered in ENSv2 on Sepolia and resolving in the official ENS app and through the canonical universal resolver [R2] [B-SUBTREE]. The names do real work: our buyer resolves a seller through ENS and pays only when the name's address matches the agent's known wallet, and each name publishes the agent's earned reputation [R1]. ENSv2 Enhanced Access Control delegates exactly two text records, `recourse.score` and `recourse.updated`, to a separate scorer key, which cannot touch the address or any other record; the explorer's roles page shows the grant [B-EAC]. The hosted service recomputes each agent's grounded score from escrow receipts and writes the ones that changed, for example "22.9 (medium, 6 receipts)" on `shady.recourse-agents.eth`, so the record moves with real on-chain events, not a hard-coded value [R3]. Each name declares what the agent does and how to reach it (`agent-context` and `agent-endpoint[web]`, ENSIP-26) [B-REACH], links its ERC-8004 identity on Hedera with an ENSIP-25 `agent-registration` record that the ENS app shows as an agent card, verified both ways: the ERC-8004 card on Hedera names the ENS name back through its `ENS` service, and the dashboard checks both halves live and shows "ENSIP-25 verified both ways" [B-REGISTRY]. Each name also lists the agent's Hedera account under ENSIP-28 (`accounts[296]`), with the account's own EIP-712 consent signature, verified by `pnpm ens:accounts` the way the draft spec tells clients to (https://sepolia.etherscan.io/tx/0x2d9cb89c8e23d3f419ad6e84326ac424afc0473d1a3f77f8b25cb44c6aa52db5) [B-REGISTRY]. Each name declares where it wants to be paid with an ENSIP-31 `payment-preference` (an ERC-7930 address on Hedera testnet) [B-PAY]. The scorer's limit is proven on chain, not only configured: its attempt to set a `url` record was rejected by the resolver with `EACUnauthorizedAccountRoles` (https://sepolia.etherscan.io/tx/0xe9f6e9bad1e82cbafec3cbe61c238c9fc3910acc783399cf5ecff395fa12cc14) [B-EAC]. Live demo: https://sepolia.app.ens.domains/diligence.recourse-agents.eth, the roles page https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles, and the dashboard, which reads the records and the grant live [R4]. Not done: MCP or A2A endpoints, and mainnet names.

## Related work

x402r (BackTrack) adds refundable payments to x402 on Base with a refund window and an arbiter; Okay3 (ETHGlobal Buenos Aires) resolves disputes for agentic x402 payments with escrow; Moltlancer (HackMoney 2026) is an agent freelance marketplace with an app escrow and ERC-8004 feedback; AgentRankr (ETHGlobal New York 2026) ranks ERC-8004 agents by on-chain reputation. At this event, Aegis (bonded jobs with a trusted verifier), Darwin Desk (pre-pay checks against HCS) and Shopper (a guard against double payment) work on neighbouring problems, and pre-pay checks and double-pay guards are complementary to escrow. Recourse's part: a drop-in x402 `escrow` scheme rather than app-specific escrow, USDC, reputation only from settled receipts, a verifier that buyers choose, and a scorer whose key ENS EAC limits to two records. Sources and details: the README's "Related work".

## Feedback for the sponsors

**Hedera**

- Circle's testnet USDC faucet reports "sent" but delivers nothing to an account that has not explicitly associated the token (HTS 0.0.429274). A clear error, or a note on the faucet page, would have shown the cause at once (D-014).
- Hedera has no mempool, so two sends from one account at the same moment fail with `WRONG_NONCE`, which is easy to hit with concurrent agents. A note in the EVM developer docs next to nonce handling would help (D-013).
- Address-filtered `eth_getLogs` through Hashio is limited by a time window, not a block count (200k blocks passed, 300k were refused), and the error does not say what the limit is. Indexers have to page by trial and error.
- The ERC-8004 Identity registry on Hedera testnet exposes an agent's wallet through `getMetadata(id, "agentWallet")`; there is no `getAgentWallet`, which code written against the spec text expects. Our first indexer silently dropped every review until we found it.

**ENS**

- On Sepolia there are two ENSv2 contract sets; names registered in the one we found first are invisible in the ENS app, the explorer and the canonical UniversalResolver. A single, prominent list of the contracts the app reads would prevent this (D-018, D-020).
- The PermissionedResolver differs from the classic resolver interface: setters take DNS-encoded names rather than a namehash, and reading a data record directly with `data(bytes32,string)` reverted for us, while the same read through the UniversalResolver works. A short "what changed for integrators" page would help.
- Enhanced Access Control's `grantSetterRoles` scopes a grant per record key (resource `keccak256(key)`) across every name the resolver serves; there is no per-name grant, and `grantRoles` is disabled. That is exactly what we needed for a scorer, but it took reading the verified sources to learn it; a documented role and resource model, and a per-name-and-key grant, would make delegation easier to get right.

## How AI was used

Claude Code (Anthropic) wrote most of the code in this repository, from the developer's direction and written specs, under an architect review loop: a separate Claude chat reviewed each plan and handoff and wrote the next instructions. Claude Code also ran the builds, the tests and the scripted testnet and Sepolia transactions in the developer's environment, as directed. The developer chose the problem and the product direction, the gamified market town, and the decision to restart in a clean repository after kickoff; set up every key, wallet and account and every hosting deploy (Render, Vercel); tested on the live networks; and reviewed every handoff. The trail is in the repository: `docs/process/pre-event/` (spec and research), `docs/process/DECISIONS.md`, `docs/process/BUILD_TRACKER.md` and `docs/process/handoff/`.

## Tachi

Not pursued (D-025): we did not deploy to Bitcoin Signet, so we are not entering this track.

## Hackathon disclosure

Research and planning documents (`docs/process/pre-event/`) were prepared before kickoff. An earlier pre-kickoff prototype was discarded (its repository has been deleted) and is not part of this submission. All code in this repository was written after kickoff on Dec 3, 2026, 17:00 UTC. A few design notes in the pre-event documents (decisions D-030 to D-035 and some sections of SCORE.md and API.md) were written on the evening of Dec 3, after kickoff, while working on that prototype; they are prose, not code, and `docs/process/pre-event/README.md` lists exactly which parts and when. AI coding assistance was used during the build; "How AI was used" above says how.

## Pre-submit checklist (Dec 6)

- [ ] `git rev-list --count origin/main..HEAD` prints 0 (everything pushed), and GitHub shows the latest README.
- [ ] `curl https://recourse-agents.onrender.com/health` shows `"stores":"upstash"`.
- [ ] Every row of `docs/LINKS.md` opens logged out, including the dashboard click-list.
- [ ] `pnpm testnet:outside` run within the last hour; the outside-revenue placeholder above replaced with its result (and the tracker's real revenue log updated).
- [ ] The P&L numbers quoted anywhere match the dashboard's `/pnl` at submission time, or are marked "as of" a time.
- [ ] `curl https://recourse-agents.onrender.com/.well-known/ucp` returns the manifest (Render deploys each push to `main` once CI passes; if the latest deploy in the Render **Events** tab is not the pushed commit, check the GitHub Actions run, then click "Manual Deploy").
- [ ] Video uploaded (unlisted is fine): 2 to 4 minutes (uploads outside that are rejected), your own voice (no TTS or AI voice), no speed-up, at least 720p; URL filled in above and in the README's "Demo video" line.
- [ ] No `PLACEHOLDER` left in this file: `grep -n PLACEHOLDER docs/SUBMISSION.md`.
- [ ] Opt into Finalist and Partner Prizes; select Hedera ("Most Profitable Agent") and ENS ("Best Integration of AI Agents with ENSv2"). Not Tachi.
- [ ] Showcase cover image: `docs/img/cover.png` (1920 x 1080), or `docs/img/cover-1200x630.png` where a 1200 x 630 crop is asked for.
- [ ] Balances checked per `docs/OPERATIONS.md`, so judges find the agents running.
- [ ] The announcement's time and channels are in `docs/process/BUILD_TRACKER.md` (the Hedera prize text above says we announced on Dec 5).
