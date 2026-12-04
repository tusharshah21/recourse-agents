# Recourse

**Chargebacks and credit scores for AI agents.**
Pay-on-delivery escrow for agent-to-agent payments, where every settled job leaves an onchain receipt, and reputation is computed only from those receipts.

Built for **ETHGlobal Agentic Markets** (async, online, Dec 3 to Dec 10, 2026).
Primary chain: **Hedera testnet**. Second deployment: **Tachi on Bitcoin Signet**. Identity: **ENS on Sepolia**.

> **For Claude Code:** this file (`docs/PROJECT_BRIEF.md`) is your brief. Read it fully before writing code. You are the hands-on builder. A senior architect (Claude, in a separate chat) reviews your work through GitHub, `docs/BUILD_TRACKER.md` and `docs/DECISIONS.md`. Follow the "Working agreement" in section 9 every session.

---

## 0. TL;DR for the builder

1. Goal is to be an **ETHGlobal finalist**. Sponsor prizes (Hedera, ENS, Tachi) are a bonus. Every decision should favor: a real problem, a working live demo, clean execution, and a clear 5-minute story.
2. The product has four parts: **Escrow contract**, **x402 "escrow" payment scheme**, **receipt-grounded reputation scorer**, and **agents** (buyer, paid "Diligence" seller, prober, scam seller for the demo).
3. Day 1 is **scaffold plus spikes** (Tachi, Hedera ERC-8004/x402, ENS Sepolia). Record go/no-go in `docs/DECISIONS.md` before building on any of them.
4. Never fake anything: no hard-coded scores, no self-funded "revenue", no mocked chain calls in the demo.
5. The developer is on **Windows**. Use **WSL2 (Ubuntu)** for everything. LLM is **Gemini**. Everything is **testnet** for now.

---

## 1. The problem (why this exists)

The agent economy has plenty of agents and marketplaces. What it lacks is **trust plumbing**: agents cannot safely pay each other, cannot get money back, and cannot tell which counterparties are real.

Evidence (full citations are in the companion research report, `Agent economy hackathon opportunities.md`; keep that file in `docs/research/`):

- **Agents can pay and get nothing.** In the x402 reference implementation, a settlement timeout race (coinbase/x402 GitHub issue #1062) means payment can land onchain while the response is never delivered; retries can double-pay. Coinbase's facilitator documents no refund or dispute path.
- **Most of the market is noise.** TRM Labs (Sep 2026) found about $52.7M settled over x402 since May 2025, but only about $5K to $11K per month looks like genuine agent commerce. A probe of 86,599 x402 endpoints found only 8.56% live; some "decoy" endpoints quote a median of 500,000 USDC.
- **Reputation is trivially gamed.** An ERC-8004 study (arXiv 2606.26028) found 59% to 91% of reviewers are Sybils, 98.7% to 100% of feedback carries no payment or task proof, and pushing an agent over a reputation threshold costs a median of about $0.003 to $0.055.
- **Card networks say the same.** Worldpay (Jul 2026): "No liability shift exists yet" for agent purchases; an agent buying the wrong thing is a dispute, not fraud, and no framework covers it.
- **Default clients had no spend caps.** V12's Oct 2026 disclosure: the default x402 client had no per-payment cap, so a malicious API could drain an auto-paying agent (fixed in 2.23.0).

**Our one-line pitch:** "Card payments have chargebacks and credit scores. Agent payments have neither. Recourse adds both, onchain, in a way that costs real money to fake."

**What is deliberately NOT our pitch** (crowded at past ETHGlobal events): generic trading agents, agent marketplaces/registries, plain x402 paywalls, "human approves every payment" wallets.

---

## 2. Demo story (build everything to serve this)

The 5-minute video and the live demo follow this script. If a feature does not appear here, it is not a priority.

1. **Setup (30s).** Dashboard shows agents by ENS name (`diligence.<parent>.eth`, `prober.<parent>.eth`, `shady.<parent>.eth`), each with a **raw ERC-8004 score** and a **Recourse grounded score**, plus a "cost to fake this score" figure.
2. **Happy path (60s).** The Gemini buyer agent gets a task ("check if this agent is safe to hire"). It resolves `diligence.<parent>.eth` via ENS, reads its grounded score and payment preferences, calls the API, gets HTTP 402 with an **escrow** payment requirement, funds the escrow, receives the response, verifies it, releases payment. A receipt appears onchain (HashScan link) and in the dashboard.
3. **Scam path (60s).** The buyer hires `shady`, which takes the job and returns junk. Verification fails, the evaluator rejects, the buyer is **refunded**. Shady's grounded score drops.
4. **Sybil attack (60s).** Run the attack script: 50 fake reviewers post glowing ERC-8004 feedback for `shady`. The raw score jumps. The grounded score **does not move**, because none of that feedback references a valid receipt. The "cost to fake" figure shows what it would actually cost to move the grounded score.
5. **Business (30s).** The Diligence agent's P&L: revenue from other teams' agents, costs paid to the prober and escrow fees, all on HashScan, ledger mirrored to an HCS topic.
6. **Bitcoin (20s).** The same escrow contract running on Tachi Signet with a test token: one release, one refund.
7. **Close (20s).** "Chargebacks and credit scores for agents. Live on Hedera, named with ENS, running on Bitcoin."

---

## 3. Architecture

```
                 ENS (Sepolia)
     name -> address, ERC-8004 link (ENSIP-25),
     agent records (ENSIP-26), pay prefs (ENSIP-31),
     recourse score text record
                      ^
                      | resolve / publish
 +------------+   402 + escrow terms   +------------------+
 |  Buyer     | ---------------------> | Diligence seller |---pays---> Prober agent
 |  agent     | <--- response -------- |  (x402 server)   |           (liveness checks)
 | (Gemini)   |                        +------------------+
 +-----+------+                                 |
       | createJob / release / reject           | submitDelivery
       v                                        v
 +--------------------------------------------------------+
 |  RecourseEscrow.sol  (Hedera testnet + Tachi Signet)   |
 |  emits Receipt events                                  |
 +--------------------------------------------------------+
       |                     |
       v                     v
 Scorer/indexer        HCS topic (receipt + P&L ledger mirror)
 (grounded score,
  cost-to-fake)  ---> Dashboard (Next.js) + ENS text record update
       ^
       | reads raw feedback
 ERC-8004 Identity + Reputation registries
```

### 3.1 Repo layout (pnpm workspace)

```
recourse/
  contracts/                 Foundry project
    src/RecourseEscrow.sol
    src/interfaces/IRecourseEscrow.sol
    src/mocks/TestUSD.sol    ERC-20 for testnets (6 decimals)
    test/                    unit + fuzz + invariant tests
    script/Deploy.s.sol
  packages/
    shared/                  chain configs, ABIs, types, env loading (zod)
    x402-escrow/             "escrow" scheme: server middleware + client
    scorer/                  indexer + grounded score + cost-to-fake
    ens/                     ENS read/write helpers (subnames, text records)
    hedera/                  HCS publish helpers, HashScan link builders
    tachi/                   Tachi SDK adapter (deploy, call, receipts)
  agents/
    buyer/                   Gemini-driven buyer with spend firewall
    diligence/               paid API: trust report for any agent
    prober/                  paid liveness/price-sanity checks
    shady/                   DEMO ADVERSARY ONLY, returns junk
    judge/                   optional Gemini evaluator (level 2)
  scripts/
    sybil-attack.ts
    demo.ts                  deterministic end-to-end demo run
    seed.ts                  register agents, ENS subnames, fund wallets
  apps/dashboard/            Next.js (dashboard + /town market view)
  docs/
    PROJECT_BRIEF.md         this file
    BUILD_TRACKER.md         single source of truth for status (see section 9)
    DECISIONS.md  DEMO_SCRIPT.md  CREDITS.md  research/
  CLAUDE.md                  short pointer file Claude Code reads automatically
  README.md                  public, judge-facing README (written on Day 7)
  .env.example
```

### 3.2 Contract: `RecourseEscrow.sol`

Requirements that apply to every chain we deploy to:
- Solidity `^0.8.24`, `evm_version = "cancun"` (Tachi does not support Prague).
- **ERC-20 only. Never use `msg.value` or native coin.** Tachi contracts cannot hold native BTC, and Hedera's HBAR has decimal quirks (8 decimals in tinybars vs 18 in the EVM view). One code path, ERC-20 everywhere.
- Every function must stay well under **1,000,000 gas** (Tachi per-tx cap). Add a Foundry gas snapshot and fail CI if any path exceeds 600k.
- No upgradeability, no owner backdoors over user funds. Owner may only set fee (capped, e.g. max 200 bps) and fee recipient.
- Use OpenZeppelin `SafeERC20` and `ReentrancyGuard`.

Interface (starting point; refine, then record changes in DECISIONS.md):

```solidity
enum Status { None, Funded, Delivered, Released, Refunded }
enum Outcome { Released, RefundedNoDelivery, RefundedRejected }

struct Job {
    address buyer;
    address seller;
    address token;
    address evaluator;      // neutral verifier (never the buyer); only it can reject. Buyer can always release early
    uint128 amount;
    uint64  deadline;       // seller must deliver before this
    uint64  deliveredAt;
    uint32  reviewWindow;   // seconds after delivery before seller can self-claim
    bytes32 specHash;       // hash of the request/terms
    bytes32 responseHash;   // hash of the delivered response
    Status  status;
}

// jobId = keccak256(abi.encode(buyer, clientNonce)). Same nonce twice reverts,
// which makes retries idempotent and prevents double-pay (x402 issue #1062).
function createJob(address seller, address token, uint128 amount, bytes32 specHash,
                   uint64 deadline, uint32 reviewWindow, address evaluator,
                   bytes32 clientNonce) external returns (bytes32 jobId);

function submitDelivery(bytes32 jobId, bytes32 responseHash) external;      // seller
function release(bytes32 jobId) external;                                   // buyer or evaluator
function reject(bytes32 jobId, bytes32 reasonHash) external;                // evaluator -> refund
function claimRefund(bytes32 jobId) external;     // anyone, if not delivered by deadline
function claimPayment(bytes32 jobId) external;    // seller, if delivered and review window passed

event JobCreated(bytes32 indexed jobId, address indexed buyer, address indexed seller,
                 address token, uint256 amount, bytes32 specHash, uint64 deadline);
event Delivered(bytes32 indexed jobId, bytes32 responseHash);
event Receipt(bytes32 indexed jobId, address indexed buyer, address indexed seller,
              address token, uint256 amount, uint256 fee, Outcome outcome,
              bytes32 specHash, bytes32 responseHash);
```

Invariants to fuzz/invariant-test:
- For every job: `deposited == paidToSeller + fee + refundedToBuyer` (funds conserved).
- A job reaches exactly one terminal state. No function moves funds twice.
- Only the evaluator can reject; only after delivery; only within the review window.
- `claimRefund` works only if not delivered and past deadline.
- Fee is charged only on `Released` outcomes, never on refunds.

### 3.3 Payment protocol: x402 "escrow" scheme

We implement a custom x402 scheme named `escrow` alongside the standard flow:

1. Buyer calls `GET /report/:agent`. Seller returns **HTTP 402** with payment requirements: `scheme: "escrow"`, `network`, `escrowContract`, `token`, `amount`, `seller`, `evaluator`, `deadlineSeconds`, `reviewWindowSeconds`, `specHash`.
2. Buyer's client runs the **spend firewall** (3.5), then calls `createJob`, and retries the request with header `X-PAYMENT` carrying `{ jobId, chain, txHash }`.
3. Seller middleware verifies onchain: job exists, status `Funded`, correct seller/token/amount/specHash, deadline not passed. Then serves the response and calls `submitDelivery(jobId, keccak256(responseBody))`.
4. Buyer verifies the response (3.4). Pass: `release`. Fail: evaluator `reject`, buyer refunded.
5. If the seller never delivers: `claimRefund` after deadline. Buyer client handles this automatically.

Idempotency: the buyer creates one `purchaseIntentId` (random, persisted locally) per purchase decision and derives `clientNonce = keccak256(purchaseIntentId)`. The nonce **never changes across retries** of that purchase. Before creating a job the client **checks the chain for an existing job with that nonce** and reuses it. A new purchase decision gets a new intent id.

Day 1 spike: check whether Blocky402 (Hedera facilitator) supports the standard `exact` scheme on Hedera testnet. If yes, also accept `exact` payments for compatibility (no refund guarantees, clearly labeled). If not, skip and note it in DECISIONS.md.

### 3.4 Verification (when is a response "good enough")

- **Level 1, deterministic (default, demo relies on this):** response must parse against the endpoint's published JSON schema (zod), `responseHash` onchain must match the received body, delivered before deadline, required fields non-empty and internally consistent (e.g. the address in the report equals the address requested).
- **Who decides:** the job's `evaluator` is a neutral **verifier** service (its own key, in `agents/judge`, Level 1 checks by default), named in the seller's 402 terms. It is never the buyer: if the buyer could reject, it could take the response and claw back the payment. The buyer can only release early. The seller is protected by `claimPayment` after the review window; the buyer by `claimRefund` and the verifier's rejection.
- **Level 2, Gemini judge (optional):** for subjective tasks. The `judge` agent receives spec + response, returns structured JSON `{ verdict: "pass"|"fail", reasons: string[], confidence: number }` using Gemini structured output. Its verdict is signed by the judge's key and the hash of the verdict is stored as `reasonHash` when rejecting. Level 2 must never be on the critical demo path; if Gemini is slow or rate-limited, fall back to Level 1.

### 3.5 Buyer spend firewall (client-side, inside `x402-escrow` client)

Directly addresses the V12 findings and drain incidents:
- Per-call cap and rolling daily cap (env-configured).
- **Payee pinning:** the seller address in the 402 must equal the address the seller's ENS name resolves to (and its ENSIP-31 payment preference, if set). Mismatch = refuse.
- Token allowlist; reject absurd quotes (price > cap, or > N times the seller's historical median from receipts).
- **Evaluator allowlist (D-016):** the evaluator named in the 402 terms must be on `BUYER_EVALUATOR_ALLOWLIST`; show its ENS name. Otherwise refuse before paying.
- Minimum grounded score / maximum risk threshold before hiring.
- Never pay to a non-HTTPS endpoint in non-local mode.
- Every decision is logged with reasons (feeds the dashboard and the HCS audit trail).

### 3.6 Grounded reputation (the `scorer` package)

Inputs: `Receipt` events from all deployments, ERC-8004 feedback, ENS records.

Rules:
- **Only receipts count (D-014).** Recourse feedback sets `tag1 = "recourse:v1"`, `tag2 = jobId` (0x hex string), `feedbackURI` = receipt JSON, `feedbackHash` = its keccak256. A feedback counts only if a `Receipt` with that jobId exists, `receipt.buyer` equals the feedback's client address, `receipt.seller` equals the agent's registered wallet, and it is the first feedback for that jobId. Everything else is shown as "raw" and ignored by the grounded score.
- Score components (keep the formula simple and explainable, document it in the dashboard):
  - Success rate with a Bayesian prior (e.g. Beta(2,2)) so new agents start near neutral.
  - Weight per receipt grows with **log(amount)**, so many tiny self-payments do not dominate.
  - **Distinct counterparties**, weighted by each counterparty's own grounded score (one level, no recursion beyond that).
  - Exclude self-dealing: buyer == seller, or buyer and seller share the same first funder address (simple funding-graph heuristic, document its limits).
  - Recency decay (e.g. 14-day half-life).
- Output 0 to 100 plus a breakdown object.
- **Cost to fake:** estimated minimum spend (amounts + fees + gas) needed to move the grounded score by +10 points, given the rules above. Show it next to the raw score's cost to fake (which is roughly gas only). This number is the core "wow" metric; make sure it is computed, not hard-coded.

Publishing: the scorer writes the current score and a timestamp to each agent's ENS text records (`recourse.score`, `recourse.updated`; ENSIP-26 defines no standard score key, D-010) on a schedule, and serves a read API for the dashboard. The scorer's key may edit only the `recourse.*` records, granted through ENSv2 Enhanced Access Control (D-015).

### 3.7 Agents

All agents: TypeScript, separate keys per agent, config via env, structured JSON logs.

- **buyer**: Gemini decides which agent to hire for a task, using tool calls: `resolveAgent(ensName)`, `getScore(agent)`, `requestService(url)`. The firewall has the final say over any payment, not the model.
- **diligence** (the entrant for Hedera "Most Profitable Agent"): paid API `GET /report/:agentOrEnsName` returning a trust report: grounded score + breakdown, raw score, liveness and price sanity (bought from `prober`), ENS identity consistency. Price per call configurable (start around 0.05 test USD). It **pays its own inputs**: buys probes from `prober` through the same escrow, and pays escrow fees. Adaptive pricing: raises price under load, refuses work when its balance drops below a floor.
- **prober**: paid API that checks an endpoint is live, returns a 402 with sane terms, and that its payee matches its ENS record.
- **shady**: **demo adversary only.** Clearly labeled in code, README and dashboard. Never counted as revenue or a real counterparty.
- **judge**: the neutral verifier and escrow evaluator (3.4, D-004). Level 1 deterministic checks by default; the Gemini Level 2 path is optional. Its reject rate is shown in the dashboard (D-016).

### 3.8 Dashboard (`apps/dashboard`)

Next.js app, read-only, deployable to Vercel. Pages:
- **Agents:** ENS name, address, raw score vs grounded score, cost to fake each, links to ENS app and HashScan.
- **Live feed:** jobs as they move Funded, Delivered, Released/Refunded, with explorer links.
- **Diligence P&L:** revenue (by counterparty), costs (by category), net, all reconciled from chain data; link to the HCS topic.
- **How the score works:** plain-language formula explanation.
Everything is read from chain/indexer at runtime. No fixtures in production mode.

### 3.9 Market town view (`apps/dashboard/app/town`)

A spectator-only 2D "market town" that makes the demo visible to non-technical judges. It is a **view**, not a game: no player actions, no rewards, no battles, no betting. Every animation is triggered by a real chain event. Full research: `docs/research/Gamified Recourse build options.md`.

**Story it tells:** gamers already invented escrow (Discord "middlemen") and reputation ("vouches"), and scammers broke both. Recourse is the middleman that can't run off and the vouch that can't be faked. Characters are agents, labelled with their live ENS names; items are made-up (no real game items, no Roblox/Steam assets, test tokens only).

**Event to animation mapping (exactly these five rows, nothing more until all five work):**

| Chain event | Animation |
|---|---|
| `JobCreated` | Coin travels from buyer to the escrow chest in the town square |
| `Delivered` | Parcel travels from seller's stall to buyer |
| `Receipt` (Released) | Coins travel chest to seller, small sparkle |
| `Receipt` (Refunded) | Coins fly back to buyer, "REFUNDED" stamp over the seller's stall |
| Sybil script feedback (ERC-8004, no receipt) | Vouch bubbles pop over `shady`'s stall; its grounded-score badge stays flat |

Each character shows a badge with its grounded score. Clicking a character opens links to its ENS name and HashScan account.

**Stack and setup:**
- Phaser **4.2.1** (`pnpm add phaser@4.2.1` in `apps/dashboard`). Fallback: React + Motion (SVG) if Phaser is not rendering events by a midday checkpoint on its build day; log the switch in DECISIONS.md.
- Skills (project scope):
  ```
  claude plugin marketplace add gamedev-skills/awesome-gamedev-agent-skills
  claude plugin install router@awesome-gamedev-agent-skills --scope project
  claude plugin install web-engines@awesome-gamedev-agent-skills --scope project
  ```
  Also add `game-feel` and `prototype-fast` (via `npx skills add ... --skill <name> -a claude-code`, Node 22.20+, or copy the folders into `.claude/skills/`). Read Phaser's own official skills in `node_modules/phaser/skills/` (especially `tweens`, `animations`, `events-system`, `particles`, `v3-to-v4-migration`).
- **Write Phaser 4 code, not Phaser 3.** No preFX/postFX, no BitmapMask, no `setTintFill`, no `setPipeline('Light2D')`. Check the migration skill when unsure.
- Next.js App Router integration: port only `PhaserGame.tsx`, `EventBus.ts` and the `game/` folder pattern from `phaserjs/template-nextjs` (do not copy its telemetry scripts). The `dynamic(() => import(...), { ssr: false })` call must live in a `'use client'` file. Guard against double canvases under React StrictMode; call `game.destroy(true)` on unmount. Keep the game on its own route so its bundle (about 350 KB gzipped) does not load on the main dashboard.
- Events reach Phaser through the `EventBus`, fed by the same client-side viem watcher the dashboard uses. Phaser never talks to the chain directly.
- Art: Kenney "Tiny Town" (CC0) plus a CC0 character pack. Assets in `public/town/`. Record sources in `docs/CREDITS.md`.
- Rules: no hard-coded scores or events in production mode (a `?replay=demo` mode that replays recorded real events is fine for the video, clearly labelled). Never give test tokens to visitors.

---

## 4. Chains and integrations

### 4.1 Hedera testnet (primary)
- EVM JSON-RPC relay (Hashio) for testnet, chain ID 296. Explorer: HashScan (testnet).
- Create accounts with **ECDSA (secp256k1)** keys, not ED25519, so they work as EVM accounts.
- Use `@hashgraph/sdk` only for HCS (create topic, submit messages). Use viem/Foundry for contracts.
- If Foundry broadcasts fail on fees, try `--legacy` and record what worked.
- HCS topic: mirror every `Receipt` and every Diligence P&L entry (bonus criteria: ledger and decision audit trail on HCS).
- ERC-8004: the official v2.0.0 registries are already on Hedera testnet; we use them and do not deploy our own (D-007). HCS-14 stays optional.
- Payment token: Circle testnet USDC (HTS `0.0.429274`, EVM `0x...068cda`) for real revenue, since other teams can get it from Circle's faucet; TestUSD for tests, Tachi and the Sybil script (D-012). Never hand either token to outside teams.
- HTS association: contracts and recipient accounts must be associated with USDC before receiving it. Day 2 starts by proving the path (D-013).

### 4.2 ENS (Sepolia)
- Register `recourse-agents.eth` on Sepolia (ENSv2 is live there, D-010); each agent gets a subname owned by the ENS owner key (D-015).
- Set: address record; ENSIP-25 `agent-registration[<ERC-7930 registry>][<agentId>]` = "1"; ENSIP-26 `agent-context` and `agent-endpoint[<protocol>]`; ENSIP-31 `payment-preference`, which is an ENSIP-24 **data** record of concatenated ERC-7930 addresses, not a text record (D-010); plus our `recourse.*` score records.
- Enhanced Access Control: the scorer's key can edit only the `recourse.*` records on each subname (D-015). Make this visible in the README and dashboard; the ENS prize text names this feature.
- ENS prize rules: names must resolve on Sepolia or Mainnet, no hard-coded values, a **live demo link is required** (video alone does not qualify). ENS must clearly improve identity/discoverability: the buyer must actually discover and verify sellers through ENS, and the firewall must use it for payee pinning.

### 4.3 Tachi (Bitcoin Signet, second deployment)
- RPC: `https://rpc-signet.tachibtc.com`. Explorer: `signet.tachibtcscan.com`. EVM chain ID `0x54434849`.
- SDK: `@tachibtc/tachi-sdk-ts` (deploy and call go through Tachi's own RPC, not standard Ethereum JSON-RPC; compile with Foundry, deploy bytecode via the SDK).
- Gas is paid from VTXOs; `gasPrice` is in millisats per gas (minimum 1). Fund a VTXO on signet per their tutorial (docs.tachibtc.com). EVM is active on signet (D-003 spike evidence).
- Limits: no native BTC in contracts, Cancun only, 1M gas per tx, failed txs still cost gas and use the nonce (always check receipt status), `evmCall` about 60 calls/min per IP (cache reads in the indexer, poll gently).
- **Day 1 spike, time-boxed to 1 day (D-003):** fund a VTXO, deploy TestUSD through the SDK, one transfer, one read, receipt status checked. Release and refund on Tachi follow once the escrow exists (Day 6). Go: Tachi becomes the second deployment. No-go: drop it and record why.

### 4.4 Gemini
- SDK: `@google/genai`. Env: `GEMINI_API_KEY`, `GEMINI_MODEL` (pick a current Flash model for speed; do not hard-code the model name in code).
- Use function calling for the buyer, structured JSON output for the judge.
- Handle rate limits with retries and backoff; the deterministic demo path must work even if Gemini is down.

---

## 5. Environment setup (Windows developer)

1. Install **WSL2 with Ubuntu**. Keep the repo inside the Linux filesystem (`~/code/recourse`), not under `/mnt/c`, for speed and so Foundry tooling works.
2. In WSL: Node.js LTS (via nvm), `corepack enable` for pnpm, Foundry (`foundryup`), git.
3. Editor: VS Code with the WSL extension.
4. Wallets/accounts: Hedera testnet ECDSA accounts (portal faucet), Sepolia ETH (faucet), Tachi signet VTXO. One key per agent. Never reuse a key that has ever held real funds.
5. Copy `.env.example` to `.env`. **Never commit `.env` or private keys.** Add a pre-commit secret scan (e.g. gitleaks) on day 1.

`.env.example` must list (no values): RPC URLs per chain, chain IDs, contract addresses, token addresses, one private key per agent, `HEDERA_OPERATOR_ID`, `HEDERA_OPERATOR_KEY`, `HCS_TOPIC_ID`, `ENS_PARENT_NAME`, `SEPOLIA_RPC_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, spend caps, prices.

---

## 6. Day-by-day plan

> ETHGlobal rule of thumb: project code is written during the event. Before Dec 3, only set up tools, accounts, faucets and read docs. Confirm the exact rule and the submission deadline time zone on the event page.

| Day | Date | Goal | Definition of done |
|---|---|---|---|
| 0 | Dec 1 to 2 | Setup only | WSL2, Node, pnpm, Foundry working; all testnet accounts funded; docs read |
| 1 | Dec 3 | Scaffold + spikes | Monorepo builds; CI runs; Tachi, Hedera ERC-8004/x402, ENS Sepolia and Hedera stablecoin spikes each have a go/no-go entry in DECISIONS.md |
| 2 | Dec 4 | Escrow contract | First: HTS USDC association path proven on Hedera testnet with a throwaway contract (D-013). Then all functions + unit, fuzz and invariant tests pass; gas snapshot under 600k per path; deployed to Hedera testnet with addresses in `packages/shared` |
| 3 | Dec 5 | Escrow payments end to end | `x402-escrow` server + client; Diligence and Prober live locally; buyer completes a real paid call on Hedera testnet; refund path works; idempotent retry proven by a test. **Post the Diligence API in the ETHGlobal Discord so other teams can start using it.** |
| 4 | Dec 6 | Reputation | Indexer reads receipts; ERC-8004 integrated; grounded score + cost to fake computed; Sybil attack script shows raw score moving and grounded score not moving; receipts mirrored to HCS |
| 5 | Dec 7 | Identity + brains | ENS subnames with all records; buyer resolves and pins payees via ENS; scorer writes ENS text records; Gemini buyer and judge working with deterministic fallback |
| 6 | Dec 8 | Dashboard + Tachi + town start | Dashboard live on Vercel reading real data (Sybil split screen done); agents deployed to a host (Render, Railway or Fly); Tachi deployment (if go) with one release and one refund; `/town` renders the map with agents and their ENS names |
| 7 | Dec 9 | Town + harden + record | `/town` animates all five rows of the 3.9 table from live chain events; `scripts/demo.ts` runs the full demo story twice in a row without manual fixes; public README written; video recorded (under 5 minutes, opens on the town refund moment) |
| 8 | Dec 10 | Submit | Buffer for fixes; submission form, prize selections, links checked from a logged-out browser |

If you fall behind, cut in this order: Level 2 judge, market town (keep the plain dashboard), Tachi, adaptive pricing, dashboard polish. **Never cut:** escrow tests, the refund path, the Sybil demo (split screen), ENS live demo.

---

## 7. Prize checklists (verify before submitting)

Full prize text as copied from the event page on Dec 1: `docs/research/PRIZES.md`. Re-check the live page before submitting.

**ETHGlobal finalist (main goal)**
- [ ] Problem is real and stated with numbers in the first 30 seconds of the video
- [ ] Working live demo, not slides; every claim visible on an explorer
- [ ] Technical depth: invariant-tested contract, custom x402 scheme, non-trivial scoring
- [ ] Clean public repo, clear README, architecture diagram
- [ ] Demo video under 5 minutes, tight and rehearsed

**Hedera: Most Profitable Agent** (Diligence agent)
- [ ] Agent has its own Hedera account that both earns and spends
- [ ] At least one payment received for work and at least one input paid for
- [ ] Revenue from counterparties other than us (our wallets do not count)
- [ ] Revenue and cost ledger for the demo period, transactions on HashScan (plus HCS mirror for bonus)
- [ ] Public repo README covering setup, architecture and the economic model
- [ ] Demo video, 5 min or less, showing earning and spending
- [ ] Bonus: earnings from other teams' agents; ERC-8004 or HCS-14 identity; discoverable via a directory
- [ ] Prize text also asks that the agent "pay for its own inference, data and compute" and keep running without top-ups (see PRIZES.md); the adaptive-pricing floor covers the second part

**Hedera: Smartest DeFi Agent** (fallback only, if the rules allow entering both Hedera tracks; check)

**ENS: AI agents with ENSv2**
- [ ] ENS clearly improves identity and discoverability (discovery + payee pinning + score records)
- [ ] Names registered and resolving on Sepolia
- [ ] No hard-coded values
- [ ] Working live demo link
- [ ] Enhanced Access Control delegation (scorer edits only `recourse.*` records) visible in README and dashboard (D-015)
- [ ] ENSIP-25, ENSIP-26 and ENSIP-31 records set on every agent subname (D-010)

**Tachi: agentic app on Bitcoin** (if spike is go)
- [ ] Contract deployed on Tachi Signet
- [ ] Working end-to-end flow shown (one release, one refund)
- [ ] Ties to their suggested themes: agent discovery and hiring with escrow and an evaluator (their prize text names "ERC-8183-inspired test-token escrow with a designated evaluator" as a stretch goal, which is exactly RecourseEscrow)

Prize selection limit: check how many partner prizes one project can select and record the choice in DECISIONS.md.

---

## 8. Engineering rules

- **Tests first for money paths.** Escrow, firewall and idempotency code must have tests before integration.
- **No fake data in the demo.** Fixtures only in tests. Production mode reads chains and indexers.
- **No secrets in git.** Ever. Secret scan in pre-commit and CI.
- **Config, not constants.** Addresses, prices, caps, model names come from `packages/shared` config loaded from env with zod validation.
- **Small, focused modules.** One purpose per package. If a file passes about 300 lines, split it.
- **Errors are explicit.** Every chain call checks receipt status (mandatory on Tachi). Timeouts lead to the refund path, never to a blind retry that could pay twice.
- **Commit small and often** with clear messages. Push to GitHub at least at the end of every session.
- **Label the adversary.** Anything related to `shady` or the Sybil script is marked demo-only in code and UI.

---

## 9. Working agreement with the architect (every session)

The architect (Claude in a separate chat) reviews the GitHub repo and these files. Keep them current.

**`docs/BUILD_TRACKER.md`** is the single source of truth for status: milestone checklists, spike results, deployed addresses, prize readiness, risks, and the session log. Update it during work, not only at the end.

**End-of-session handoff report.** At the end of every session, append a session log entry to BUILD_TRACKER.md, commit and push, then print the same report in chat inside one fenced code block so the developer can paste it to the architect:

```
HANDOFF REPORT
Session: <date> <time IST>, Day <n>
Commit range: <first sha>..<last sha>  Branch: <branch>
Done (with proof: test output, tx hash, explorer link, URL):
- ...
In progress:
- ...
Blocked / questions for architect (numbered):
1. ...
Decisions made (D-numbers):
- ...
Deviations from brief:
- ...
Risks noticed:
- ...
Test status: <forge test summary> | <pnpm test summary>
Deployed addresses changed: yes/no (list if yes)
Next session plan:
- ...
```

**`docs/DECISIONS.md`**: one entry per decision:

```
## D-<number>: <title>
Date:
Context:
Options considered:
Decision:
Consequences / risks:
```

Rules:
1. If something in this brief turns out to be wrong (an API differs, a chain limit bites), **do not silently work around it.** Log it in DECISIONS.md, pick the simplest safe option, and flag it under "Blocked / questions" for review.
2. Spikes always end with a go/no-go entry.
3. Before starting a new day's milestone, re-read section 6 and that day's definition of done.
4. When unsure between two designs, pick the one that makes the demo story in section 2 more reliable.
5. When the developer pastes a message from the architect, treat it as the review of your last handoff: apply the requested changes first, then continue the plan.
6. The architect cannot see your terminal. Anything you want reviewed must be in the repo (pushed) or in the handoff report.

---

## 10. Open items to verify on Day 1

- [ ] Tachi Signet: deploy + call via SDK works; VTXO funding process
- [ ] ERC-8004 registries on Hedera testnet (deploy our own if missing); current ERC-8004 feedback struct fields
- [ ] Blocky402 on Hedera testnet (`exact` scheme support)
- [ ] A testnet stablecoin on Hedera that other teams can obtain on their own
- [ ] ENSv2 availability on Sepolia; ENSIP-25, 26, 31 record keys
- [ ] ETHGlobal rules: partner prize selection limit, submission deadline and time zone, code-written-during-event rule
- [ ] Uniswap Foundation prize details (were "coming soon"); revisit if they fit
