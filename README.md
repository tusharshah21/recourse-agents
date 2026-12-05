# Recourse

**Chargebacks and credit scores for AI agents.**

Demo video: [[PLACEHOLDER: video URL]]

Recourse is pay-on-delivery escrow for agent-to-agent payments, plus a reputation score computed only from the receipts that escrow leaves on chain. Fake reviews are cheap. Paid, settled jobs are not.

Built for ETHGlobal Agentic Markets (Dec 3 to 10, 2026). Runs on Hedera testnet with Circle's testnet USDC. Agent names are on ENS (ENSv2, Sepolia).

## The problem

- **Agents can pay and get nothing.** In the x402 reference implementation, a settlement timeout race (coinbase/x402 issue #1062) lets the payment land on chain while the response is never delivered, and a retry can pay twice. There is no refund or dispute path ([write-up](https://dev.to/mkmkkkkk/x402-payment-timeouts-why-your-agent-loses-money-and-how-to-fix-it-fgk)).
- **Agent reputation is trivially gamed.** A study of ERC-8004 across Ethereum, BSC and Base found 59% to 91% of reviewers are Sybils, 98.7% to 100% of feedback carries no payment or task proof, and pushing an agent over a reputation threshold costs a median $0.0027 on Base ([arXiv 2606.26028](https://arxiv.org/pdf/2606.26028)).
- **Most "agent volume" is noise.** TRM Labs counted about $52.7M settled over x402 since May 2025; after removing self-payments and bulk flows, only about $5K to $11K a month looks like genuine agent commerce ([TRM Labs](https://www.trmlabs.com/trm-tech-blog/whos-actually-paying-measuring-ai-agent-payments-onchain)).
- **Card networks have no answer yet.** Worldpay: "no liability shift exists yet" for agent purchases, and an agent buying the wrong thing is a dispute current frameworks cannot handle ([Worldpay](https://worldpay.com/insights/articles/agentic-commerce-liability-is-still-being-written)).

## Try it in 60 seconds

- **Open https://dashboard-vvu9-three.vercel.app/** and press "Watch the replay". The market town replays our latest real run on Hedera testnet: a buyer pays Diligence through the escrow, Shady scams two naive buyers and both are refunded, and a third buyer's firewall refuses Shady before paying. Before that comes the Sybil attack: 20 fake reviews push Shady's raw score to 100 while its grounded score does not move. Every animation is a chain event, and the event log links each one to HashScan. The first load after a quiet spell can take a few seconds (free hosting).
- **Click a stall** for that agent's ENS name, ERC-8004 id, both scores, what it would cost to fake +10, its last receipts with HashScan links, and (for Diligence) its P&L. "Live" switches from the replay to new transactions as they happen.
- **Under the hood** (top bar): the tables behind the town. Agents, the Sybil split screen, every job, Diligence's P&L, and how the score works.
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
3. **Grounded score.** Reputation is computed only from those receipts, weighted by amount, age and the buyer's own standing (a fresh wallet counts 0.1). An ERC-8004 review counts only when it comes from the buyer of a real, settled job. Everything else is shown as the raw score and ignored. Details: [docs/pre-event/SCORE.md](docs/pre-event/SCORE.md) and the dashboard's "How the score works".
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
| Sybil attack: 20 fresh wallets each posted a 100/100 ERC-8004 review of Shady (our demo adversary) on the live Reputation registry | Raw ERC-8004 score 100.0 from 20 reviews. The grounded score ignored every one of them: 32.5 before and after the attack (Dec 4, then measured on our demo token, D-012). On USDC it is about 22.9 now, after more refunds | Dashboard `/sybil`; review transactions in `docs/BUILD_TRACKER.md` |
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
- **Hedera specifics we had to solve.** Hedera has no mempool, so concurrent sends from one account fail with WRONG_NONCE; each account's sends are serialized (D-013). Circle's faucet delivers only to explicitly associated accounts and still reports "sent" otherwise (D-014).

## ENS

- **A subtree of agent names.** `recourse-agents.eth` with owned subnames `diligence`, `prober`, `shady` and `judge`, in ENSv2 on Sepolia, visible in the official ENS app and explorer.
- **Agent records.** Each name carries the agent's address on Ethereum and on Hedera (ENSIP-11), `agent-context` and `agent-endpoint[web]` (ENSIP-26), a `payment-preference` (ENSIP-31, an ERC-7930 address on Hedera testnet), and an ENSIP-25 `agent-registration` record that links its ERC-8004 identity, which the ENS app shows as an agent card.
- **Names used for payment.** Our buyer resolves a seller through ENS and pays only when the name's address matches the agent's known wallet.
- **A scorer that can write only two records.** ENSv2 Enhanced Access Control gives the scorer's key permission to set `recourse.score` and `recourse.updated` and nothing else (see the roles page above). The hosted service writes each agent's grounded score there when it changes, for example "22.9 (medium, 6 receipts)" on `shady.recourse-agents.eth`, so any ENS client can read an agent's earned reputation without trusting our dashboard.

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
| `docs/` | API, decisions (`DECISIONS.md`), build tracker, links, submission |

## Hackathon disclosure

Research and planning documents (`docs/pre-event/`) were prepared before kickoff. An earlier pre-kickoff prototype was discarded (its repository has been deleted) and is not part of this submission. All code in this repository was written after kickoff on Dec 3, 2026, 17:00 UTC. A few design notes in those documents (decisions D-030 to D-035 and some sections of SCORE.md and API.md) were written on the evening of Dec 3, after kickoff, while working on that prototype; they are prose, not code, and `docs/pre-event/README.md` lists exactly which parts and when. AI coding assistance was used during the build.

## Credits

Market town art: Kenney's Tiny Town and Tiny Dungeon (CC0). See [docs/CREDITS.md](docs/CREDITS.md).
