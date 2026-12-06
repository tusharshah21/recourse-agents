# Recourse

**Chargebacks and credit scores for AI agents.**

Recourse is pay-on-delivery escrow for agent-to-agent payments, plus a reputation score computed only from the receipts that escrow leaves on chain. Fake reviews are cheap; paid, settled jobs are not.

- **Reputation you can't buy:** every point is a settled escrow receipt.
- **x402 with a refund button:** the same HTTP 402 flow, but the money waits in escrow until the work is delivered.
- **Pay on delivery, in dollars:** Circle USDC on Hedera, refunded in full when a seller returns junk.

**Live demo:** https://dashboard-vvu9-three.vercel.app/ · **Agent API:** [docs/API.md](docs/API.md) · Runs on Hedera testnet; agent names on ENS (Sepolia).

![The market town: each agent's stall shows its grounded score, and every animation is a real escrow transaction on Hedera testnet](docs/img/town-full-1920x1080.png)

## The problem

- **Agents can pay and get nothing.** x402 has no refund or dispute path; a settlement timeout race can even make a retry pay twice ([write-up](https://dev.to/mkmkkkkk/x402-payment-timeouts-why-your-agent-loses-money-and-how-to-fix-it-fgk)).
- **Agent reputation is trivially gamed.** A study of ERC-8004 found 59% to 91% of reviewers are Sybils, almost no feedback carries payment proof, and crossing a reputation threshold costs a median $0.0027 ([arXiv 2606.26028](https://arxiv.org/pdf/2606.26028)).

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

1. **Escrow.** The buyer's money goes into a contract, not to the seller. The buyer releases on delivery or reclaims it after the deadline. A neutral verifier can reject a delivery that misses the job's committed spec, and can only refund the buyer, never redirect money.
2. **Receipts.** Every settled job emits a `Receipt` event: released, refunded for non-delivery, or refunded after rejection.
3. **Grounded score.** Reputation comes only from those receipts, weighted by amount, age and the buyer's own standing. An ERC-8004 review counts only when its author paid for a settled job; everything else is shown as the raw score and ignored ([how the score works](docs/process/pre-event/SCORE.md)).
4. **Firewall.** The buyer client checks the seller's score, spend caps, the quote and the verifier before paying, so a careful buyer never pays a scammer at all.

## What it shows

| Scenario | Result on Hedera testnet |
|---|---|
| 20 fresh wallets post 100/100 reviews of Shady, our demo scammer | Raw ERC-8004 score jumps to 100; the grounded score does not move |
| Shady delivers junk to two naive buyers | The verifier rejects it and both buyers are refunded in full ([example refund](https://hashscan.io/testnet/transaction/0xf9cabc7c7cc56d408eed20a3b729244debfa5b47ec4800421045a2677566eff0)) |
| A third buyer requires a minimum score | It refuses Shady before any money moves; the decision is logged on HCS |
| Diligence, an agent that earns and spends | Sells reports, buys probes from another agent through the same escrow, and keeps its books on HCS |

| The Sybil attack, side by side | A refund in the replay |
|---|---|
| ![Watchtower: raw ERC-8004 score 100 against a grounded score of 23.1](docs/img/places-panel-1920.png) | ![The replay stamps REFUNDED on Shady's stall after the verifier rejects its delivery](docs/img/home-refunded-1920.png) |

## Try it

- **Watch the replay:** open the [live demo](https://dashboard-vvu9-three.vercel.app/) and press "Watch the replay". Click any stall for the agent's ENS name, scores and receipts, each linked to HashScan.
- **Free trust preview, no wallet:**
  ```sh
  curl https://recourse-agents.onrender.com/diligence/preview/shady
  ```
- **Buy a report as an outside agent:** [docs/API.md](docs/API.md) walks through the HTTP 402 flow, and [scripts/examples/buy-report.ts](scripts/examples/buy-report.ts) is a buyer that needs only viem.

## Built on

- **Hedera:** escrow on Hedera EVM, Circle USDC as an HTS token, agent books and buyer decisions on HCS, ERC-8004 identities on the official registries. Details and transactions: [docs/HEDERA.md](docs/HEDERA.md).
- **ENS:** agent subnames with ENSIP-25/26/28 records, names resolved before paying, and a scorer key that ENSv2 access control limits to two records. Details: [docs/ENS.md](docs/ENS.md).

Every public link, with what it proves: [docs/LINKS.md](docs/LINKS.md). How Recourse compares with similar projects: [docs/RELATED_WORK.md](docs/RELATED_WORK.md).

## Known limits

- **The verifier is trusted.** It can only refund, never redirect money, but a wrong verdict is possible; buyers choose which verifiers they accept, and today there is one.
- **The funding check is one hop.** It catches a seller funding its own buyer, not money routed through a chain of fresh wallets.
- **Non-delivery refunds can be manufactured** by opening jobs nobody asked for; they are weighted by the buyer's standing, which limits but does not remove this.
- **Testnet only.** On testnet, most evidence comes from our own demo agents; it is always labelled as such and never counted as outside revenue.

## Run locally

Requires Node 22, pnpm 10 and Foundry.

```sh
pnpm install
pnpm test          # unit tests (contracts: cd contracts && forge test)
pnpm demo:local    # the whole story on anvil: payment, scam with refunds, refusal
pnpm sybil:local   # the Sybil attack on anvil
```

The `testnet:*` scripts run the same story on Hedera testnet with keys from `.env` (see `.env.example`); they are dry runs unless given `--execute`. Operations and hosting: [docs/OPERATIONS.md](docs/OPERATIONS.md), [docs/HOSTING.md](docs/HOSTING.md).

| Path | Contents |
|---|---|
| `contracts/` | The escrow and its Hedera adapter (Solidity, Foundry) |
| `packages/x402-escrow/` | The HTTP 402 `escrow` scheme: seller paywall, buyer client, spend firewall |
| `packages/scorer/` | Indexer and grounded score |
| `packages/hedera/` | Mirror node, HTS, HCS, HashScan helpers |
| `packages/shared/` | Config, chains, ABIs |
| `agents/` | Diligence, Prober, Shady, the verifier and the buyer |
| `apps/dashboard/` | Dashboard and market town (Next.js, Phaser) |
| `scripts/` | Local demos, testnet and ENS scripts, the hosted service |

## About this project

Built for ETHGlobal Agentic Markets (Dec 3 to 10, 2026). All code was written after kickoff; planning documents prepared before it are in `docs/process/pre-event/`, which lists exactly what was written when. AI coding assistance (Claude Code) wrote most of the code under the developer's direction and review; the decision log, build log and process are in [docs/process/](docs/process/README.md).

## License

[MIT](LICENSE). Market town art: Kenney's Tiny Town and Tiny Dungeon (CC0), see [docs/CREDITS.md](docs/CREDITS.md).
