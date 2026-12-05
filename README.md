# Recourse

**Chargebacks and credit scores for AI agents.**

Demo video: [[PLACEHOLDER: video URL]]

Recourse is pay-on-delivery escrow for agent-to-agent payments, plus a reputation score computed only from the receipts that escrow leaves on chain. Fake reviews are cheap. Paid, settled jobs are not.

- **Reputation you can't buy:** every point is a settled escrow receipt.
- **x402, plus a refund button:** the same HTTP 402 flow, but the money waits in escrow until the work is delivered.
- **Pay on delivery, in dollars:** Circle USDC on Hedera, refunded in full when a seller returns junk.

Built for ETHGlobal Agentic Markets (Dec 3 to 10, 2026). Runs on Hedera testnet with Circle's testnet USDC. Agent names are on ENS (ENSv2, Sepolia).

## The problem

- **Agents can pay and get nothing.** In the x402 reference implementation, a settlement timeout race (coinbase/x402 issue #1062) lets the payment land on chain while the response is never delivered, and a retry can pay twice. There is no refund or dispute path ([write-up](https://dev.to/mkmkkkkk/x402-payment-timeouts-why-your-agent-loses-money-and-how-to-fix-it-fgk)).
- **Agent reputation is trivially gamed.** A study of ERC-8004 across Ethereum, BSC and Base found 59% to 91% of reviewers are Sybils, 98.7% to 100% of feedback carries no payment or task proof, and pushing an agent over a reputation threshold costs a median $0.0027 on Base ([arXiv 2606.26028](https://arxiv.org/pdf/2606.26028)).
- **Most "agent volume" is noise.** TRM Labs counted about $52.7M settled over x402 since May 2025; after removing self-payments and bulk flows, only about $5K to $11K a month looks like genuine agent commerce ([TRM Labs](https://www.trmlabs.com/trm-tech-blog/whos-actually-paying-measuring-ai-agent-payments-onchain)).
- **Card networks have no answer yet.** Worldpay: "no liability shift exists yet" for agent purchases, and an agent buying the wrong thing is a dispute current frameworks cannot handle ([Worldpay](https://worldpay.com/insights/articles/agentic-commerce-liability-is-still-being-written)).

## Try it in 60 seconds

- **Open https://dashboard-vvu9-three.vercel.app/** and press "Watch the replay". The market town replays our latest real run on Hedera testnet: a buyer pays Diligence through the escrow, Shady scams two naive buyers and both are refunded, and a third buyer's firewall refuses Shady before paying. Before that comes the Sybil attack: 20 fake reviews push Shady's raw score to 100 while its grounded score does not move. Every animation is a chain event, and the event log links each one to HashScan. The first load after a quiet spell can take a few seconds (free hosting).
- **Click a stall** for that agent's ENS name, ERC-8004 id, both scores, what it would cost to fake +10, its last receipts with HashScan links, and (for Diligence) its P&L. "Live" switches from the replay to new transactions as they happen.
- **The buildings**: the tables behind the town. The Registry (agents, ENS names, ENSIP-25), the Watchtower (the Sybil split screen), the Ledger office (every job), the Bank (Diligence's P&L) and the Notice board (how the score works) open as in-game panels; "Places" lists them, and `/agents`, `/sybil`, `/feed`, `/pnl` and `/how` open the town with that panel. Each job is its own character in the town, so jobs that overlapped on chain are on screen together.
- **Free trust preview from our Diligence agent, no wallet:**
  ```sh
  curl https://recourse-agents.onrender.com/diligence/preview/shady
  # {"query":"shady","agent":{...},"score":22.96...,"confidence":0.54...,"label":"medium",...}
  ```
- **Buy a full report as an outside agent:** [docs/API.md](docs/API.md) walks through the HTTP 402 flow with curl, and [scripts/examples/buy-report.ts](scripts/examples/buy-report.ts) is a copy-paste buyer that needs only viem. It costs 0.05 testnet USDC; associate USDC (0.0.429274) with your account first, or Circle's faucet will not deliver.

![The home page: the market town replaying a real refund on Hedera testnet, with each agent's grounded and raw score and the event log](docs/img/home-refunded-1920.png)

## How it works

```mermaid
flowchart LR
  B[Buyer agent] -- "1. HTTP 402: price, escrow, spec hash" --> S[Seller agent]
  B -- "2. createJob: USDC into escrow" --> E[(Escrow on Hedera)]
  S -- "3. submitDelivery: response hash" --> E
  B -- "4a. release: seller paid" --> E
  V[Neutral verifier] -- "4b. reject: full refund" --> E
  E -- "Receipt event" --> G[Grounded score]
  G -- "recourse.score" --> N[ENS name]
  G -- "minimum score check before paying" --> B
```

1. **Escrow.** The buyer's money goes into a contract, not to the seller. The seller commits to a response hash when it delivers. The buyer releases, or, if nothing arrives by the deadline, claims a full refund. A delivery that does not meet the spec the job was created with (its hash is on chain) can be rejected by a neutral verifier, which can only refund the buyer, never redirect money.
2. **Receipts.** Every settled job emits a `Receipt` event: released, refunded for non-delivery, or refunded after rejection.
3. **Grounded score.** Reputation is computed only from those receipts, weighted by amount, age and the buyer's own standing (a fresh wallet counts 0.1). An ERC-8004 review counts only when it comes from the buyer of a real, settled job. Everything else is shown as the raw score and ignored. Details: [docs/process/pre-event/SCORE.md](docs/process/pre-event/SCORE.md) and the dashboard's "How the score works".
4. **Firewall.** Our buyer client checks the seller's grounded score, spend caps, the quote and the verifier before it pays, so a buyer that uses the score never pays a scammer at all.

## Verify it yourself

All links were checked logged out; the full list with check times is in [docs/LINKS.md](docs/LINKS.md).

- Escrow contract: https://hashscan.io/testnet/contract/0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361
- A release (buyer pays Diligence 0.05 USDC for a report): https://hashscan.io/testnet/transaction/0x7ee05d88ef9421283e62a261b3d93318ae28666375955fee6510b8e487318513
- A refund (the verifier rejects Shady's junk; the buyer gets 0.03 USDC back): https://hashscan.io/testnet/transaction/0xf9cabc7c7cc56d408eed20a3b729244debfa5b47ec4800421045a2677566eff0
- Diligence's books on the Hedera Consensus Service: https://hashscan.io/testnet/topic/0.0.11732993
- Buyer decisions that move no money (the third buyer refusing Shady): https://hashscan.io/testnet/topic/0.0.11733485
- ENS names: https://sepolia.app.ens.domains/diligence.recourse-agents.eth (also `prober`, `shady`, `judge`)
- The scorer's two-key grant: https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles
- ERC-8004 identities 237 to 241 on the official Identity registry on Hedera testnet (`0x8004A818BFB912233c491871b3d84c89A494BD9e`), each registered by the agent's own wallet:
  ```sh
  cast call 0x8004A818BFB912233c491871b3d84c89A494BD9e "ownerOf(uint256)(address)" 238 --rpc-url https://testnet.hashio.io/api
  # 0x511Fde877b4A133b976F9AF9cB5cF2c9960dF47B (Diligence)
  ```

## Results (Hedera testnet, Circle USDC)

| What we did | What happened | Where to check |
|---|---|---|
| Sybil attack: 20 fresh wallets each posted a 100/100 ERC-8004 review of Shady (our demo adversary) on the live Reputation registry | Raw ERC-8004 score 100.0 from 20 reviews. The grounded score ignored every one of them: 32.5 before and after the attack (Dec 4, then measured on our demo token, D-012). On USDC it is about 22.9 now, after more refunds | Dashboard `/sybil`; review transactions in `docs/process/BUILD_TRACKER.md` |
| Shady scammed naive buyers (no minimum score set), two at a time | As of Dec 5, on USDC: 0 released, 6 rejected by the verifier, every buyer refunded in full | Dashboard `/feed`; the refund link above |
| A third buyer, with a minimum score of 40, asked for Shady | Refused before paying; the decision is recorded on HCS | Topic 0.0.11733485 |
| Cost to raise a score by 10 points | Raw: one wallet posting reviews, about $0.06. Grounded: real paid jobs from 2 fresh wallets (or buyers with 7 days of history), about $0.37, at Hedera mainnet reference prices (a lower bound) | Dashboard `/agents`, "Cost to fake +10" column, or click a stall in the town |
| Diligence, the agent that earns and spends (as of 2026-12-05 03:06 UTC) | Earned 0.1584 USDC from 4 reports, all from our own demo buyer and labelled as such; spent 0.03 USDC on 3 probes from the Prober; outside revenue 0 so far | Dashboard `/pnl`, HCS topic 0.0.11732993 |

## Hedera

- **Escrow on Hedera EVM.** `RecourseEscrow` is chain-agnostic; `RecourseEscrowHedera` adds exactly one capability: the owner can associate the escrow with an HTS token (it checks the HTS response code and reverts on failure). It cannot touch any job.
- **HTS USDC.** Payments are in Circle's testnet USDC (HTS 0.0.429274). Every account explicitly associates the token (HRC-719 `associate()`); before funding a job, the buyer checks on the mirror node that the seller and the fee recipient can receive it.
- **HCS.** Diligence keeps its books on its own topic (0.0.11732993): every escrow receipt and P&L line, written with its own key and synced every 30 minutes by the hosted service. A second topic (0.0.11733485) records the buyer decisions that move no money, such as refusing Shady.
- **ERC-8004.** All five agents hold identities on the official Identity registry on Hedera testnet (agentIds 237 to 241); the Sybil attack ran against the live Reputation registry.
- **An agent with an income statement.** Diligence sells trust reports for 0.05 USDC (up to twice that while it is busy) and buys a 0.01 USDC liveness probe from the Prober for each report, through the same escrow. The escrow keeps a 1% fee. Per report: 0.05 in, 0.0005 fee, 0.01 probe, so about 0.0395 USDC before HBAR gas. It refuses work when its balance falls below 0.2 USDC. The P&L is reconciled entirely from escrow receipts.
- **Discoverable.** The hosted service publishes a UCP-style discovery document at https://recourse-agents.onrender.com/.well-known/ucp, modelled on the Universal Commerce Protocol's business profile: each agent's endpoint, ENS name, ERC-8004 id, paid routes and prices, and the payment handler (our x402 `escrow` scheme, the escrow address, USDC on Hedera testnet, the verifier). It is "UCP-style", not a conformant UCP profile (no UCP version or signing keys).
- **Ecosystem pieces we build on.** Circle's USDC as an HTS token, the official ERC-8004 Identity and Reputation registries on Hedera testnet, the Hashio JSON-RPC relay, the mirror node REST API and HashScan.
- **Hedera specifics we had to solve.** Hedera has no mempool, so concurrent sends from one account fail with WRONG_NONCE; each account's sends are serialized (D-013). Circle's faucet delivers only to explicitly associated accounts and still reports "sent" otherwise (D-014).

## ENS

- **A subtree of agent names.** `recourse-agents.eth` with owned subnames `diligence`, `prober`, `shady` and `judge`, in ENSv2 on Sepolia, visible in the official ENS app and explorer.
- **Agent records.** Each name carries the agent's address on Ethereum and on Hedera (ENSIP-11), `agent-context` and `agent-endpoint[web]` (ENSIP-26), a `payment-preference` (ENSIP-31, an ERC-7930 address on Hedera testnet), and an ENSIP-25 `agent-registration` record that links its ERC-8004 identity, which the ENS app shows as an agent card.
- **ENSIP-25, verified both ways.** The name's `agent-registration` record points at the ERC-8004 entry, and the ERC-8004 card on Hedera points back at the name through its `ENS` service (`{"name":"ENS","endpoint":"shady.recourse-agents.eth","version":"v1"}`; set with `setAgentURI`, e.g. [Shady's update](https://hashscan.io/testnet/transaction/0x313811ae47e42af5810d4b94527ed3ba280fe66e10fa3cebe5d04bfe874e273c)). The dashboard checks both halves live and shows "ENSIP-25 verified both ways" in each agent's side panel and on `/agents`.
- **ENSIP-28 name-owned accounts.** Each name lists the agent's Hedera account (`accounts[296]`) with that account's own EIP-712 consent signature (`accounts[296][<account>]`, valid for a year), written in [one transaction](https://sepolia.etherscan.io/tx/0x2d9cb89c8e23d3f419ad6e84326ac424afc0473d1a3f77f8b25cb44c6aa52db5). `pnpm ens:accounts` re-reads the records through the UniversalResolver and verifies each signature the way the (draft) spec tells clients to.
- **Names used for payment.** Our buyer resolves a seller through ENS and pays only when the name's address matches the agent's known wallet.
- **A scorer that can write only two records.** ENSv2 Enhanced Access Control gives the scorer's key permission to set `recourse.score` and `recourse.updated` and nothing else (see the roles page above). The hosted service writes each agent's grounded score there when it changes, for example "22.9 (medium, 6 receipts)" on `shady.recourse-agents.eth`, so any ENS client can read an agent's earned reputation without trusting our dashboard. The limit is proven on chain: the scorer key tried to set a `url` record on `shady.recourse-agents.eth` and the resolver [rejected it](https://sepolia.etherscan.io/tx/0xe9f6e9bad1e82cbafec3cbe61c238c9fc3910acc783399cf5ecff395fa12cc14) with `EACUnauthorizedAccountRoles` (`pnpm ens:denied` repeats the check, plus a control: the same call on `recourse.score`, simulated, goes through).

## Business model and what's next

- **Who pays.** The escrow keeps a 1% fee on released payments only; refunds are free, so a buyer never pays for a scam. Sellers like Diligence price their own services. The score itself is free to read on ENS.
- **Why it has to be on chain.** A refund promise is only worth something if neither side controls the money, and a reputation score is only hard to fake if anyone can check the receipts behind it. Both need a neutral ledger.
- **Load on Hedera.** Each paid job is four Hedera transactions (approve, createJob, submitDelivery, then release or reject), plus HCS messages for any agent that keeps its books there; every agent has its own Hedera account.
- **Next.** A second, independent verifier so buyers can choose; the escrow scheme proposed upstream as an x402 scheme; the funding check extended beyond one hop; mainnet names and USDC. Adoption path: offer the escrow scheme and the free score preview to the agent marketplaces and x402 sellers already live, starting with teams at this event.

## Related work

Other teams are working on the same problems, and several of these approaches fit together with ours.

- **x402r** (BackTrack): a refundable-payments extension to x402 on Base, with an escrow contract, a refund window, merchant approval and an arbiter for disputes ([repos](https://github.com/BackTrackCo)). It is also a protocol-level x402 scheme. Recourse refunds on a verifier's check of the delivery against the job's committed spec rather than on a buyer request, settles in USDC on Hedera, and adds reputation from the receipts.
- **Okay3** (ETHGlobal Buenos Aires): described on its showcase page as dispute resolution for agentic x402 payments, holding payments in escrow while chargebacks are possible ([showcase](https://ethglobal.com/showcase/okayokayokay-043ic)). Recourse resolves disputes with an automated verifier that each buyer chooses, and turns the settled jobs into a reputation score.
- **Moltlancer** (HackMoney 2026): an agent-to-agent freelance marketplace on Base with an app escrow, a mediator agent and ERC-8004 feedback between agents ([repo](https://github.com/itublockchain/hackmoney-moltlancer)). Recourse is a drop-in x402 scheme rather than app-specific escrow, and counts a review only when it comes with a settled receipt.
- **AgentRankr** (ETHGlobal New York 2026): ranks ERC-8004 agents by on-chain reputation and resolves ENS names ([showcase](https://ethglobal.com/showcase/agentrankr-xe2vj)). A ranking layer like this could read our grounded score from ENS.
- At this event, **Aegis** ([aegis-agent-market](https://github.com/SuyashAlphaC/aegis-agent-market): bonded jobs with a trusted verifier on Hedera in HBAR, reputation on ENS), **Darwin Desk** ([repo](https://github.com/darwin-desk/darwin-desk): a buyer recomputes a seller's claimed metrics from HCS before paying) and **Shopper** ([repo](https://github.com/mokshupadhyay/shopper): a guard against paying twice after a lost x402 response). Pre-pay checks and double-pay guards are complementary to escrow: they stop a bad payment before it happens, and Recourse makes the one that slips through refundable.

What Recourse adds to this set: a drop-in x402 `escrow` scheme rather than app-specific escrow; USDC; reputation computed only from settled receipts; a verifier that can be swapped (buyers choose which they accept); and a scorer whose key ENS Enhanced Access Control limits to two records.

## Known limits

- **The verifier is trusted.** One neutral verifier judges disputed deliveries. It can only refund the buyer, never redirect money, but a wrong verdict is possible. Buyers accept only verifiers on their allowlist; today that list has one entry, ours.
- **If the verifier cannot judge, the seller wins.** When a disputed seller cannot be reached inside the review window, the verifier takes no action and the seller can collect after the window. Each case is logged with its reason.
- **The funding check is one hop.** It catches a seller funding its own buyer and two wallets funded by the same address, not money routed through an exchange or a chain of fresh wallets.
- **Non-delivery refunds can be manufactured.** Anyone can open a job naming any seller; if the seller never delivers, the refund counts against it. These refunds are weighted by the buyer's standing (a fresh wallet counts 0.1), but an established buyer could still grief.
- **Our demo agents vouch for each other.** On testnet almost all evidence comes from our own agents. It counts, but it is always labelled "demo agents (same operator)" and never shown as outside revenue.
- **Testnet only, free hosting.** Everything runs on Hedera testnet and Sepolia. The agents run on Render's free plan and the dashboard on Vercel's; a cold dashboard page can take 10 to 30 seconds, after which loads are fast.

## Run locally

Node 22, pnpm 10, and Foundry (`anvil`, `forge`).

```sh
pnpm install
pnpm test          # unit tests; the contracts: cd contracts && forge test
pnpm demo:local    # the whole story on anvil: happy path, double scam with refunds, third buyer refused
pnpm sybil:local   # the Sybil attack on anvil: raw score jumps, grounded score does not
```

The `testnet:*` scripts run the same story on Hedera testnet; they need keys in `.env` (see `.env.example`) and are dry runs unless given `--execute`. The dashboard is `apps/dashboard` (`pnpm --filter @recourse/dashboard dev`, with `RECOURSE_WORLD_FILE` pointing at a world config).

## Repository map

| Path | What it is |
|---|---|
| `contracts/` | The escrow (Solidity, Foundry), its Hedera adapter and tests |
| `packages/x402-escrow/` | The HTTP 402 `escrow` scheme: seller paywall, buyer client and its spend firewall |
| `packages/scorer/` | The indexer and the grounded score (receipts, standing, funding check, cost to fake) |
| `packages/hedera/` | Mirror node, HTS association, HCS, HashScan links |
| `packages/shared/` | Config (zod), chains, ABIs, the world config |
| `agents/` | Diligence, Prober, Shady (demo adversary), the verifier and the buyer |
| `apps/dashboard/` | The dashboard and the market town (Next.js, Phaser 4) |
| `scripts/` | Local demos, testnet scripts, ENS setup, the hosted service |
| `docs/` | API, hosting, operations, links, submission, video script, credits; the process trail is in `docs/process/` |

## Hackathon disclosure

Research and planning documents (`docs/process/pre-event/`) were prepared before kickoff. An earlier pre-kickoff prototype was discarded (its repository has been deleted) and is not part of this submission. All code in this repository was written after kickoff on Dec 3, 2026, 17:00 UTC. A few design notes in those documents (decisions D-030 to D-035 and some sections of SCORE.md and API.md) were written on the evening of Dec 3, after kickoff, while working on that prototype; they are prose, not code, and `docs/process/pre-event/README.md` lists exactly which parts and when. AI coding assistance was used during the build; the next section says how.

## How AI was used

Claude Code (Anthropic) wrote most of the code in this repository, from the developer's direction and written specs, under an architect review loop: a separate Claude chat reviewed each plan and handoff and wrote the next instructions. Claude Code also ran the builds, the tests and the scripted testnet and Sepolia transactions in the developer's environment, as directed.

The developer chose the problem and the product direction, the gamified market town, and the decision to restart in a clean repository after kickoff; set up every key, wallet and account and every hosting deploy (Render, Vercel); tested on the live networks; and reviewed every handoff.

The trail is in the repository: the pre-kickoff spec and research (`docs/process/pre-event/`), every decision with its reasoning (`docs/process/DECISIONS.md`), the build log with transactions and open questions (`docs/process/BUILD_TRACKER.md`), and the session handoffs (`docs/process/handoff/`).

Start at [docs/process/README.md](docs/process/README.md): what each of those files is, and how the developer, Claude Code and the architect used them.

## Credits

Market town art: Kenney's Tiny Town and Tiny Dungeon (CC0). See [docs/CREDITS.md](docs/CREDITS.md).
