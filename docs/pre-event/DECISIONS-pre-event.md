# Decisions

One entry per decision. Never edit a past entry; supersede it with a new one.

```
## D-<number>: <title>
Date:
Context:
Options considered:
Decision:
Consequences / risks:
```

---

## D-001: Project direction (made before the build, by developer + architect)
Date: 2026-12-01
Context: Goal is ETHGlobal finalist. Research showed agent marketplaces, trading bots, plain x402 paywalls and agent arenas are crowded; trust plumbing (refunds, Sybil-resistant reputation) is under-served.
Options considered: (A) escrow + receipt-grounded reputation, (B) taint-aware DeFi agent firewall, (C) reputation oracle only.
Decision: A, named Recourse. Hedera testnet primary, ENS on Sepolia, Tachi Signet as time-boxed second deployment.
Consequences / risks: Two subsystems must integrate; verification kept deterministic for the demo.

## D-002: Delivery format and visual layer
Date: 2026-12-02
Context: Need a user-facing "cool to see" layer. ENS requires a live demo link; Hedera revenue needs a public HTTP API.
Options considered: website, Telegram Mini App, Discord Activity, Farcaster/Base mini app, downloadable game, extension.
Decision: Website (Next.js on Vercel) with a spectator-only `/town` market view in Phaser 4.2.1, driven by real chain events. Optional Discord bot late. No arena, battles or betting; no real game items.
Consequences / risks: Town is built after demo.ts works and is the first visual item cut; React + Motion fallback.

## D-003: Tachi Day 1 spike reduced to TestUSD deploy, transfer and read
Date: 2026-12-03
Context: The brief's Tachi spike (deploy TestUSD + escrow, one release, one refund) needs RecourseEscrow, which is Day 2 work. Raised in the builder's confirmation; the architect agreed.
Options considered: (A) build the escrow early to satisfy the spike; (B) prove the Tachi toolchain on Day 1 with TestUSD only, run release/refund once the escrow exists.
Decision: B. Day 1 = fund a VTXO, deploy TestUSD through `@tachibtc/tachi-sdk-ts`, one transfer, one read, receipt status checked. Release and refund on Tachi happen after Day 2. PROJECT_BRIEF 4.3 still says "TestUSD + RecourseEscrow, one release and one refund"; this entry supersedes it for Day 1.
Consequences / risks: Tachi go/no-go is about the toolchain, not the escrow. The escrow-on-Tachi proof moves to Day 6 as planned.

## D-004: Escrow evaluator is a neutral verifier, never the buyer
Date: 2026-12-03
Context: The brief did not say who evaluates. If the buyer could reject, it could take the response, reject it, and get refunded: free goods.
Options considered: (A) buyer as evaluator; (B) neutral verifier service with its own key; (C) seller-chosen arbitrary evaluator.
Decision: B (architect ruling). `agents/judge` is the verifier: Level 1 deterministic checks by default, Gemini only on the optional Level 2 path. The seller names it in the 402 terms. The buyer can only release early. The seller is protected by `claimPayment` after the review window; the buyer by `claimRefund` and the verifier's rejection. Brief 3.4 updated.
Consequences / risks: The verifier must be live for the scam-path demo. The buyer's firewall should check that the named evaluator is one it trusts (ENS-resolved), or a seller could name a colluding evaluator. Flagged as open question 3.

## D-005: Idempotency keyed on a persisted purchase intent
Date: 2026-12-03
Context: Brief 3.3 derived `clientNonce` from request + attempt-id. A per-retry attempt-id gives each retry a new jobId and reintroduces the double-pay the design exists to prevent.
Options considered: (A) per-attempt nonce; (B) one random `purchaseIntentId` per purchase decision, persisted locally, `clientNonce = keccak256(purchaseIntentId)`.
Decision: B (architect ruling, brief 3.3 updated). The client checks the chain for an existing job with that nonce before `createJob`, and reuses it.
Consequences / risks: Intent store lives under `.recourse/` (gitignored). Losing it before the job lands could allow a second purchase; the chain check covers jobs that did land.

## D-006: Toolchain versions and "build" meaning
Date: 2026-12-03
Context: Fresh installs on Day 1 pulled TypeScript 7.0.2, which typescript-eslint 8.74 does not support (eslint crashes with "typescript-eslint does not support TS 7.0").
Options considered: (A) TS 7 and drop typed linting; (B) pin TS 6.0 so typescript-eslint works.
Decision: B. Pinned: TypeScript ~6.0, eslint 10 + typescript-eslint 8.74, vitest 5, tsx 4, zod 4, viem 2.58, Node 22 (nvm), pnpm 10.33, Foundry 1.10.1, solc 0.8.28 with `evm_version = cancun`, OpenZeppelin v5.7.0 and forge-std v1.17.0 as git submodules. Workspace packages export TypeScript source (`exports: ./src/index.ts`); `build` and `typecheck` both run `tsc` with `noEmit`, and services run through `tsx`. The dashboard will use Next's `transpilePackages`.
Consequences / risks: Revisit TS 7 only if typescript-eslint ships support. zod 4 defaults are output values and skip transforms (a unit test caught `GEMINI_ENABLED` defaulting to the string "false"; fixed).

## D-007: ERC-8004 on Hedera testnet: GO, use the official v2.0.0 registries
Date: 2026-12-03
Context: Spike: do ERC-8004 registries exist on Hedera testnet, and what is the current feedback interface?
Options considered: (A) deploy reference contracts ourselves; (B) use existing deployments.
Decision: B. Two deployments exist on Hedera testnet (checked with `cast` against Hashio and the mirror node). The official erc-8004/erc-8004-contracts README lists the v2.0.0 set, which we use: Identity `0x8004A818BFB912233c491871b3d84c89A494BD9e` (`getVersion()` = "2.0.0", name "AgentIdentity"), Reputation `0x8004B663056A597Dffe9eCcC1965A193B7388713` (`getIdentityRegistry()` returns the Identity address), Validation `0x8004Cb1BF31DAf7788923b405b754f57acEB4272` (2.0.0, points at the same Identity). An older v1.0.0 set (Identity `0x4c74...5923`, Reputation `0xc565...93e0`, Validation `0x18df...2da6`) also exists; we ignore it. Interface (v2.0.0): `giveFeedback(uint256 agentId, int128 value, uint8 valueDecimals, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash)`; event `NewFeedback(agentId, clientAddress, feedbackIndex, value, valueDecimals, indexedTag1, tag1, tag2, endpoint, feedbackURI, feedbackHash)`; reads `readAllFeedback`, `getClients`, `getSummary` (needs a non-empty client list). No pre-authorization; only the agent owner/operator is blocked from self-feedback, so fresh Sybil wallets can review freely (that is the attack we demo). Contracts are UUPS-upgradeable (owner can upgrade); agentIds start at 0.
Grounding link: the spec has no jobId field on chain. Recourse feedback uses `tag1 = "recourse-receipt"` and `tag2 = <jobId hex>`, plus a feedbackURI JSON with the spec's optional `proofOfPayment` block (chainId, txHash) and our jobId. The scorer grounds feedback only from on-chain data: tag2 must name a `Receipt` whose `buyer == clientAddress`.
Consequences / risks: Registry owner can upgrade the contracts under us (low risk in a week). Raw-score reads use `readAllFeedback` with an empty client list.

## D-008: Blocky402 `exact` on Hedera testnet: supported, optional and deferred
Date: 2026-12-03
Context: Spike: can we also accept the standard x402 `exact` scheme on Hedera for compatibility?
Options considered: (A) build `exact` support now; (B) defer; (C) drop.
Decision: B. `GET https://api.testnet.blocky402.com/supported` lists `{"scheme":"exact","network":"hedera:testnet"}` (x402 v2, fee payer 0.0.7162784, transfer methods `cryptoTransfer`, `transferExecutor`). The x402.org facilitator also lists `hedera:testnet`. We add an `exact` route on the Diligence API only after the escrow flow is done (Day 3+ if time), labelled "no refund guarantee".
Consequences / risks: Low. It is a revenue on-ramp for teams already using stock x402 clients, which helps Hedera's "revenue from others" criterion.

## D-009: Hedera payment token: Circle testnet USDC (GO), with an association check on Day 2
Date: 2026-12-03
Context: Spike: which stablecoin can other teams get themselves, so Diligence revenue is not self-funded?
Options considered: (A) our TestUSD only; (B) Circle testnet USDC on Hedera; (C) both.
Decision: C, with USDC as the payment token on Hedera. Circle USDC on Hedera testnet is HTS token `0.0.429274`; its EVM facade at `0x0000000000000000000000000000000000068cda` answers `name()` "USD Coin", `symbol()` "USDC", `decimals()` 6 over JSON-RPC. Anyone can get it from faucet.circle.com (Hedera Testnet supported, one request per 24 h). TestUSD stays for unit tests, Tachi, and as a fallback.
Consequences / risks: USDC on Hedera is an HTS token. Receiving accounts and the escrow contract must be associated with it. EVM-alias accounts created by transfer get unlimited auto-associations, but a contract deployed by an EVM transaction may not. Day 2 must prove the escrow can hold USDC (self-associate via the HIP-719 `associate()` facade, or fall back to TestUSD on Hedera and document it). Faucet limits slow our own test volume; our own wallets never count as revenue anyway.

## D-010: ENS: ENSv2 on Sepolia is live (GO); record keys fixed
Date: 2026-12-03
Context: Spike: ENSv2 availability on Sepolia; ENSIP-25/26/31 keys; subname creation.
Options considered: (A) ENSv2 on Sepolia; (B) legacy ENSv1 on Sepolia.
Decision: A. docs.ens.domains/learn/deployments lists "Sepolia (ENSv2)" and marks Sepolia v1 as no longer in use. Verified on chain: RootRegistry `0xb458...c43f`, ETHRegistry `0xd4eb...a8b4`, ETHRegistrar `0xf633...a3d3` (`MIN_COMMITMENT_AGE()` = 60), UniversalResolverV2 `0x24e1...2d72`, UR proxy `0xeEeE...EeEe` all have code; `cast resolve-name ur.integration-tests.eth` resolves through the UR proxy. Registration is commit-reveal, paid in ERC-20: `getRegisterPrice("recourse-agents", 1y, CircleUSDC)` = 8.000021 USDC, accepted tokens include Circle Sepolia USDC `0x1c7D...7238` and the ENS MockUSDC `0x240b...14aa`; `recourse-agents` and `recourse` are both available today.
Record keys (all three ENSIPs are Draft): ENSIP-25 `agent-registration[<ERC-7930 address of the ERC-8004 registry>][<agentId>]` = "1"; ENSIP-26 `agent-context` (free text/JSON) and `agent-endpoint[<protocol>]` (URL; protocols mcp, a2a, web, others allowed); ENSIP-31 `payment-preference`, which is an ENSIP-24 **data** record (concatenated ERC-7930 addresses), not a text record as the brief implied. Our own keys: `recourse.score`, `recourse.updated`.
Subnames: ENSv2 offers resolver-records-only subnames or a UserRegistry with owned subname tokens. Default: UserRegistry subnames owned by our ENS owner key (each agent has a real name), with records on a Permissioned Resolver; fall back to records-only if the UserRegistry ABI fights us. Writes via ENSjs v2 (`@ensdomains/ensjs/wallet/v2`) or viem.
Consequences / risks: ENSv2 Sepolia addresses have churned before; we resolve through the UR proxy (same address on mainnet and Sepolia) and keep other addresses in env. The ENSIP-25 link is cross-chain (registry on Hedera 296, name on Sepolia), which ERC-7930 supports; the exact encoding is verified when we set the record. Registration needs Sepolia ETH plus about 8 USDC from the Circle faucet.

## D-011: Key generation and funding model
Date: 2026-12-03
Context: The brief asks for one key per agent and funded Hedera accounts. Creating accounts one by one in the portal is slow.
Options considered: (A) create each Hedera account in the portal; (B) generate keys locally and fund one account that distributes HBAR.
Decision: B. `pnpm --filter @recourse/scripts init-env` writes fresh keys for every empty `*_PRIVATE_KEY` slot into `.env` (mode 600, gitignored) and prints only addresses. `HEDERA_OPERATOR_KEY` = the deployer key. The developer funds the deployer's EVM address from the Hedera faucet; sending HBAR to the other EVM addresses auto-creates their Hedera accounts (ECDSA, alias-based). `HEDERA_OPERATOR_ID` is read from the mirror node after funding.
Consequences / risks: Keys live only in the developer's WSL `.env`; losing it loses the testnet accounts (acceptable for testnet). Never reuse these keys anywhere else.

## D-012: Token roles (supersedes the decision part of D-009)
Date: 2026-12-03
Context: Architect review of D-009. Hedera "Most Profitable Agent" counts only revenue from counterparties we did not fund.
Options considered: (A) TestUSD everywhere; (B) Circle testnet USDC for revenue flows, TestUSD for everything we control.
Decision: B (architect ruling). Circle testnet USDC is the payment token for real revenue on Hedera, because other teams can get it from Circle's faucet themselves. TestUSD is for unit tests, Tachi and the Sybil script. `RecourseEscrow` stays token-agnostic; the token allowlist lives in the buyer firewall (`BUYER_TOKEN_ALLOWLIST`) and the seller config. We never send USDC or TestUSD to outside teams.
Consequences / risks: Depends on D-013 (HTS association). If that fails, the core flow falls back to TestUSD and the real-revenue plan has to be reworked with the architect.

## D-013: HTS association is the first task of Day 2 (plan; result to follow in a new entry)
Date: 2026-12-03
Context: On Hedera a contract and every recipient account must be associated with an HTS token before receiving it. This is the biggest Day 2 risk (R9).
Options considered, in order: (1) deploy the contract with automatic token associations enabled (Hedera SDK `ContractCreate` setting, if available for contracts); (2) a Hedera-only adapter (e.g. `RecourseEscrowHedera`) that calls the HTS precompile `associateToken` for allowlisted tokens, keeping the core `RecourseEscrow` chain-agnostic for Tachi; for accounts, check whether EVM-alias auto-created accounts get unlimited auto-association on testnet, else associate agent accounts explicitly in `seed.ts`.
Decision: Before any escrow logic, prove the full path with a throwaway contract on Hedera testnet: buyer `approve`, `transferFrom` into the contract, contract transfers out to a fresh account. Record the working option with tx hashes in a follow-up D-entry.
Consequences / risks: If HTS fails, fall back to TestUSD for the core flow and tell the architect immediately.

## D-014: ERC-8004 grounding convention (supersedes the tag names in D-007)
Date: 2026-12-03
Context: Architect review of D-007.
Options considered: (A) `tag1 = "recourse-receipt"` (D-007); (B) versioned tag `recourse:v1`.
Decision: B. Recourse feedback sets `tag1 = "recourse:v1"`, `tag2 = jobId` as a 0x-prefixed lowercase 32-byte hex string (tag2 is a `string` in v2.0.0), `feedbackURI` = the receipt JSON and `feedbackHash` = keccak256 of that JSON. The scorer counts a feedback only if all hold: (1) a `Receipt` with that jobId exists; (2) `receipt.buyer` equals the feedback's `clientAddress`; (3) `receipt.seller` equals the agent's registered wallet (`getAgentWallet(agentId)`, falling back to `ownerOf(agentId)` when unset); (4) it is the first feedback for that jobId (later ones are ignored). Authorization check: v2.0.0 `giveFeedback` takes no signature or feedbackAuth. Any address except the agent's owner or approved operator can post feedback (read from `ReputationRegistryUpgradeable.sol`), so agent-side authorization is not required and Sybils can post freely.
Consequences / risks: Agents must register with `agentWallet` equal to their payee address (`setAgentWallet` needs the wallet's signature), done in `seed.ts`. A transfer of the agent NFT clears `agentWallet`.

## D-015: ENS identity plan: recourse-agents.eth, owned subnames, scoped scorer rights
Date: 2026-12-03
Context: Architect review of D-010. The ENS prize text (docs/research/PRIZES.md) names Enhanced Access Control, agent registry links (ENSIP-25), agent records (ENSIP-26), name-owned accounts (ENSIP-28) and payment preferences (ENSIP-31).
Options considered: (A) records-only subnames; (B) owned subnames with scoped delegation.
Decision: B. Register `recourse-agents.eth` on Sepolia (about 8 test USDC). One subname per agent, all owned by the ENS owner key. Use ENSv2 Enhanced Access Control to grant the scorer's key permission to edit only the `recourse.*` score records on each subname, not the address or other records. Show this delegation in the README and dashboard. `payment-preference` is an ENSIP-24 data record (D-010).
Consequences / risks: Per-record-key granularity of the EAC roles is not yet verified; Day 5 confirms it on Sepolia. If roles are per-resolver rather than per-key, record the actual granularity in a new entry and show what is possible.

## D-016: Evaluator trust: accept and document, mitigate with an allowlist
Date: 2026-12-03
Context: A seller names the evaluator in its 402 terms, so a scam seller could name a colluding evaluator (open question 3, Day 1).
Options considered: (A) solve now with N-of-M evaluators; (B) accept and document, with cheap mitigations.
Decision: B (architect ruling). The evaluator can only reject (refund the buyer); it can never redirect funds, so the worst collusion achieves is never rejecting. Build: the buyer firewall accepts only evaluators on `BUYER_EVALUATOR_ALLOWLIST` and shows the evaluator's ENS name. Show: per-evaluator receipt stats (reject rate) in the dashboard. List "N-of-M evaluators (ERC-8294 style)" as future work in the public README.
Consequences / risks: A seller whose evaluator is not on the buyer's allowlist is refused before payment; that refusal is logged with its reason.

## D-017: RecourseEscrow interface refinements
Date: 2026-12-03
Context: Brief 3.2 gives a starting interface ("refine, then record changes"). Built and tested overnight on anvil (66 forge tests, every path under 600k gas).
Options considered: keep the brief's interface verbatim, or tighten it where the brief left gaps.
Decision: Same functions and events as the brief, plus: (1) `feeBps` is snapshotted per job at creation, so an owner fee change cannot touch funded jobs; (2) `createJob` rejects seller == buyer, evaluator == buyer (D-004) and evaluator == seller, a zero specHash, a deadline not in the future or more than 30 days out, and a review window of 0 or over 30 days; (3) `createJob` checks the escrow received exactly `amount` and reverts `UnsupportedToken` otherwise (fee-on-transfer or rebasing tokens); (4) `JobCreated` also carries evaluator, reviewWindow and feeBps (the scorer needs the evaluator for the D-016 reject-rate stats); (5) new `Rejected(jobId, evaluator, reasonHash)` event; (6) `claimPayment` is callable by anyone after the review window (funds can only go to the seller), symmetric with `claimRefund`; (7) the buyer may release from Funded or Delivered, the evaluator only from Delivered; (8) `submitDelivery` is allowed at the deadline second and `claimRefund` only strictly after it; `reject` is allowed at the last second of the window and `claimPayment` only strictly after it; (9) Ownable2Step, `getJob` and `jobIdFor` views, custom errors; (10) the Status enum keeps the brief's single `Refunded`, and the Outcome distinguishes the two refund kinds. Measured gas (cold): createJob 219,612; submitDelivery 58,668; release 113,124 (buyer) or 81,004 (evaluator); reject 68,215; claimRefund 63,552; claimPayment 79,083. `RecourseEscrowGasTest` fails CI if any path plus a 30k intrinsic allowance reaches 600k.
Consequences / risks: On Hedera, a release to a seller that is not associated with the HTS token would revert, and after delivery the buyer can only be refunded through the evaluator within the window. The D-013 morning run must confirm every agent account is associated (or auto-associates) before USDC jobs run.

## D-018: Grounded score formula, funding heuristic and cost to fake
Date: 2026-12-03
Context: Brief 3.6 lists the components; the exact formula was left to the builder.
Options considered: a plain success ratio; the Beta-prior weighted model below.
Decision: Observation per counted receipt: 1 if Released (or the grounded feedback value / 100 when a D-014 feedback exists), 0 if refunded. Weight = ln(1 + amount / 0.01 token) x 0.5^(age / 14 days) x (0.5 + buyer's own base score / 100) / sqrt(receipts from that buyer). Score = 100 (S + 2) / (S + F + 4), a Beta(2,2) prior, so new agents start at 50. The buyer's base score is the same formula with counterparty factor 1 (one level, no recursion). Excluded receipts: buyer == seller, and buyer and seller linked by first funding of the receipt token (one funded the other first, or both were first funded by the same address that is not on the ignore list; mints and escrow payouts do not count as funding). Raw score = plain mean of all ERC-8004 feedback values. Cost to fake +10 is solved in closed form over a grid of amounts: fresh unlinked Sybil buyers, one receipt each, cost = escrow fee per receipt (plus gas when priced); the volume is reported separately because the attacker gets it back minus fees.
Consequences / risks: (1) At micro prices the grounded cost to fake is small in token terms (local demo: about 2 receipts and 0.0002 tUSD in fees, plus about 0.65M gas), because a fresh wallet counts as an average counterparty. It is still well above raw (1 free feedback), but the absolute number is weak for the pitch; see open question 9. (2) The funding heuristic sees one hop only; routing funds through an exchange or a chain of wallets defeats it (documented limit). (3) On Hedera, Circle's faucet will be the first funder of many wallets and must go on the ignore list. (4) The local demo prices gas as gas units only; testnet mode should price it from the chain's gas price.

## D-019: x402 escrow wire format, seller delivery signature, inconclusive verdicts
Date: 2026-12-03
Context: Brief 3.3 and 3.4 describe the flow; the details were open.
Options considered: unsigned settlement header; seller-signed settlement header.
Decision: The 402 body is `{ x402Version: 1, error, accepts: [requirement] }`; the escrow requirement carries scheme, network (CAIP-2), chainId, escrow, token, amount (base units), seller, evaluator, deadlineSeconds, reviewWindowSeconds, the full service spec and specHash. specHash = keccak256 of canonical JSON (sorted keys) of `{ method, resource, schema, params, seller, token, amount }`, so the hash binds the request to the price and payee. `X-PAYMENT` = base64 JSON `{ x402Version, scheme, chainId, jobId, txHash? }`. The seller verifies the funded job onchain (status, seller, token, evaluator, amount, specHash, resource, deadline margin, review window), runs the handler, calls `submitDelivery(keccak256(body))`, and only then returns the body with `X-PAYMENT-RESPONSE` = `{ jobId, deliveryTx, responseHash, signature }`, the signature being the seller's EIP-191 signature over `recourse:v1:delivery:<jobId>:<responseHash>`. The seller caches by jobId and resource, so a retried paid request returns the same body and never redoes the work. The verifier returns pass, fail or inconclusive and acts only on pass (release) or fail (reject). If the body a buyer presents does not hash to the onchain commitment, the verdict is inconclusive unless the seller's signature proves the seller served that body (then fail). This stops a buyer from forcing a rejection with a made-up body, and stops a seller from committing a hash of something it never served.
Consequences / risks: The seller honours its own earlier quote if adaptive pricing moved the price (issued specs are kept in memory; after a restart it falls back to the current price, so an old job would be refused and refunded after the deadline).

## D-020: Local mode stand-ins (anvil only)
Date: 2026-12-03
Context: The overnight session had no funding and no network transactions, but the agents had to run end to end.
Options considered: wait for testnet funding; build local stand-ins with the same code paths.
Decision: `packages/testkit` spawns anvil and deploys TestUSD, RecourseEscrow and mock ERC-8004 registries (`MockIdentityRegistry`, `MockReputationRegistry`) from forge artifacts, using anvil's public test mnemonic (no secrets). The mock reputation registry emits the exact v2.0.0 `NewFeedback` event (topic0 `0x6a4a6174...febc`, checked against the live Hedera registry's logs), so the scorer's log parsing is the same code path on Hedera. `StaticDirectory` stands in for ENS in local mode. All of these are labelled local-only, and `demo.ts` and `sybil-attack.ts` refuse to run unless `RECOURSE_MODE` is local. CI now installs Foundry in the js job and runs `pnpm demo:local` and `pnpm sybil:local`.
Consequences / risks: The mock `setAgentWallet` is owner-only; the real one needs a wallet signature (handled on Day 4 against Hedera).

## D-021: Architect answers 6 to 8 recorded
Date: 2026-12-03
Context: Open questions 6 to 8, answered in the overnight architect message.
Options considered: n/a (rulings).
Decision: (6) Hedera's "pay for its own inference" is met by Diligence buying probes from Prober plus paying escrow fees; Gemini API cost is recorded as an honest offchain cost line in the P&L (the HCS ledger `pnl` message has an `inference` category and allows no tx hash). Buying inference from another team over x402 is a bonus; no self-built inference resale. (7) Hedera track: Most Profitable Agent only. (8) Stay on Sepolia; mainnet ENS is a Day 7 decision by the developer, only if everything else is done.
Consequences / risks: None new.

## D-022: RecourseEscrowHedera, associate-only adapter (architect answer to question 10)
Date: 2026-12-03
Context: If the D-013 probe shows the escrow contract must be explicitly associated with Circle USDC on Hedera, the core escrow needs a way to do it without becoming Hedera-specific.
Options considered: add association to RecourseEscrow; a Hedera-only subclass; rely on maxAutomaticTokenAssociations at ContractCreate only.
Decision: `contracts/src/hedera/RecourseEscrowHedera.sol` extends RecourseEscrow with one function, `associate(token, path)`, owner only, via HRC-719 `associate()` or the 0x167 `associateToken(address(this), token)`. It only associates: no transfer, approve or job access. It emits `TokenAssociated(token, path, responseCode)` and reverts on any response code other than SUCCESS (22) or TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT (194). RecourseEscrow stays chain-agnostic. `Deploy.s.sol` deploys the variant with `ESCROW_VARIANT=hedera`. 8 forge tests (mocked 0x167 via vm.etch, mock HRC-719 token): owner only, event, failure codes, already-associated accepted, no funds or jobs touched, inherited happy path and refund unchanged.
Consequences / risks: Document in the README as Hedera-specific when we deploy it. Use it only if the probe says association is needed.

## D-023: Cost to fake made meaningful (architect answer to question 9)
Date: 2026-12-03
Context: D-018's grounded cost to fake was honest but small: fresh Sybil buyers counted as much as real ones.
Options considered: (a) counterparty-confidence weighting, (b) minimum counted amount, (c) gas at mainnet prices; all three were approved.
Decision: (a) Buyer standing is the dominant weight term: `standing = 0.1 + 0.9 * min(1, lift/2) * min(1, historyAge/7d)`, where lift sums `(sellerScore - 50)/50` over distinct sellers the buyer paid, computed in 3 rounds from a floor of 0.1, leaving the buyer's own receipts out of each seller's score so paying a fresh sock-puppet seller lifts nothing. The prior stays Beta(2,2) in full-standing units. (b) Receipts below 0.01 USD count 5% of their amount weight. (c) `packages/scorer/src/costs.ts` prices attacks at Hedera mainnet reference prices (CryptoCreate $0.05, TokenAssociate $0.05, HTS transfer $0.001, gas $0.0000000852; docs.hedera.com fee table read 2026-12-03) with our measured gas (370k per receipt, 71k per feedback), labelled "lower bound". Cost to fake is a search over two plans (fresh wallets: wallets x receipts per wallet x amount; established buyers: standing 1, built by buying from reputable sellers on chain, or no dollar figure when the chain cannot supply the lift) and is reported as dollars plus a requirement ("needs N fresh wallets (standing 0.10) paying A x r each; or M buyers with standing 1.00"). The raw cost is one wallet plus k feedbacks. Diligence's risk verdict adds "refunds outnumber releases and score below 50" as high risk, because evidence from new buyers is now light. Documented for the dashboard in docs/SCORE.md.
Consequences / risks: Scores now sit close to 50 until buyers with history exist (honest, see SCORE.md "Known limits"). Recycled volume still buys weight through ln(amount); the escrow fee is what prices it, so the fee must be shown next to the cost. Parameters were set once with reasons and are not tuned for a bigger number.

## D-024: Claim signature on X-PAYMENT
Date: 2026-12-03
Context: The jobId is public onchain. Anyone who saw a JobCreated event could send X-PAYMENT with that jobId and read the paid response for free, and the verifier had no way to fetch the committed body itself.
Options considered: keep jobId-only headers; buyer signature; buyer-or-evaluator signature.
Decision: X-PAYMENT carries `auth`, an EIP-191 signature over `recourse:v1:claim:<jobId>`. The seller serves the response only when the signer is the job's buyer or its evaluator (401 without auth, 403 for anyone else). The buyer client always signs.
Consequences / risks: Wire format change for third-party buyers; documented in the API description. `requireAuth: false` exists for tests only.

## D-025: Verifier verdicts are binary; inconclusive only when it cannot evaluate (architect answer to question 11)
Date: 2026-12-03
Context: The architect approved the seller-favouring fallback on condition that "inconclusive" never means "looks a bit off", that the verifier retries before giving up, that every inconclusive is logged with a reason, and that review windows comfortably exceed the retry schedule.
Options considered: n/a (conditions).
Decision: Level 1 returns pass or fail when the evidence is proven. A presented body that is not the committed one and is not seller-signed is "unproven": the verifier then fetches the committed body from the seller itself (signing the claim as the job's evaluator, D-024) on a retry schedule of 0, 1, 2, 4, 8, 15 s (30 s total), stopping 10 s before the review window closes, and judges what it gets. Inconclusive is left only for: seller unreachable after every retry, window closing, or no checker for the schema. Each is logged with reason, detail and attempts (`/stats` returns the last 50). Evidence that does not belong to the job (wrong spec, never delivered) is a 400 error, not a verdict. `MIN_REVIEW_WINDOW_SECONDS` = 3 x the schedule = 90 s, used as the buyer firewall's minimum review window; sellers use 300 s. The buyer's dispute call retries on network errors and 5xx. The buyer presents the spec it funded (kept on the purchase intent), not a newer quote.
Consequences / risks: Known limitation, documented in SCORE.md: when the seller cannot be reached, the verifier takes no action and the seller can claimPayment after the window. The verifier fetches a URL the buyer supplies; it must match the spec's resource path and be https outside local mode, but it is still an outbound request on a buyer's say-so.

## D-026: Agent state rebuildable from chain plus a delivery store (R14)
Date: 2026-12-03
Context: Free-tier hosts sleep and restart; sellers held issued quotes and delivered bodies in memory only.
Options considered: keep memory caches; persist everything; rebuild what the chain knows and persist only what it cannot know.
Decision: A seller rebuilds a funded job's spec from the onchain amount when it no longer remembers the quote (the hash must match, and the amount must be at least the route's `minPrice`; Diligence uses its base price). Delivered bodies go to a `DeliveryStore` (memory or one-file-per-job `FileDeliveryStore`), written before submitDelivery, so a seller that dies between committing and answering serves the committed body after restart and never redoes the work. The settlement is re-signed and the delivery tx found from the Delivered event if needed. Buyers keep intents in `FileIntentStore`. The buyer client retries quotes on network errors (a restarted seller leaves stale pooled sockets). Proof: two x402-escrow tests (killed before delivery, killed after committing) and demo step 5 (Diligence killed after committing a delivery; a fresh process serves the same report, buys no second probe, and the buyer releases).
Consequences / risks: On a host whose disk is wiped on restart, the delivery store must live on a persistent volume; otherwise a lost body means the verifier cannot fetch it, the verdict is inconclusive and the seller collects after the window (the seller-favouring fallback of D-025). Persisting the store is therefore part of deploying a seller.

## D-027: Asymmetric evidence and a confidence value (architect scoring fix)
Date: 2026-12-03
Context: After D-023 the demo separation was weak (Diligence 53.0 vs Shady 48.1) because a verifier-certified rejection from a fresh buyer was discounted like any fresh buyer's claim.
Options considered: weight every outcome by buyer standing (D-023); weight each outcome by whoever vouches for it.
Decision: Releases use the buyer's standing (D-023). RefundedRejected uses full weight when the job's evaluator is in `trustedEvaluators` (the neutral verifier), otherwise the buyer's standing. RefundedNoDelivery uses the buyer's standing, not full weight as first proposed: `createJob` needs no seller consent, so anyone can open jobs naming any seller and collect non-delivery refunds against it for the price of gas (the money comes back). Every grounded score now carries `confidence = W / (W + a + b)` (evidence share of the posterior) and a label: "insufficient evidence" below one full-weight receipt (0.2 with Beta(2,2)), then low (< 0.5), medium (< 0.8), high. Diligence reports carry both. "Established counterparties" counts the buyer's own standing, not the evidence weight.
Consequences / risks: Demo after the change: Shady 35.7 (low, 0.29), Diligence 53.6 (insufficient evidence, 0.07), Prober 51.5 (insufficient evidence). Shady's single certified rejection puts it at 35.7, just above the architect's "clearly below 35" sanity target; parameters were not tuned to hit it. Diligence's evidence is all from the demo buyer, which has no history, so its number is honestly labelled insufficient. Sybil: grounded 35.65 unchanged, raw 0 to 95.5.

## D-028: Verifier outbound requests hardened against SSRF (R15)
Date: 2026-12-03
Context: D-025 had the verifier fetch a URL the buyer supplied, which made it usable to reach internal hosts.
Options considered: validate the buyer's URL; ignore it and use the seller's registered endpoint.
Decision: The verifier ignores any buyer-supplied URL. It builds the URL from the seller's registered endpoint (looked up by the job's seller address: ENSIP-26 `agent-endpoint` on testnet, the local directory in local mode) plus the spec's resource path. All requests go through `agents/judge/src/safe-fetch.ts` (node:http/https, no new dependency): https only, every resolved address checked at connect time with `net.BlockList` (private, loopback, link-local incl. 169.254.169.254, CGNAT, multicast, reserved, IPv4-mapped), IP literals checked too, redirects never followed, 10 s timeout, 256 KiB cap. Local mode allows http and private addresses. A seller with no registered endpoint, or a blocked one, gives a logged inconclusive with reason `no-registered-endpoint` or `endpoint-blocked`. Proof: 4 safe-fetch tests and 2 new verifier tests on anvil (judge 12/12).
Consequences / risks: A seller that removes its endpoint record escapes Level 1 re-fetch on disputes; that case is the logged, seller-favouring fallback of D-025.

## D-029: Architect answers 13 and 14; free preview and a copy-paste client
Date: 2026-12-03
Context: Question 13 (escrow fee on Hedera) and question 14 (signed X-PAYMENT for outside buyers).
Options considered: n/a (rulings).
Decision: (13) The Hedera escrow deploys with `ESCROW_FEE_BPS=100`; `ESCROW_FEE_RECIPIENT` is a protocol address (default: the deployer key, which is not Diligence's key), so fees are never counted as Diligence revenue; in Diligence's P&L they are a cost. (14) D-024 stays. To make it painless: `GET /preview/:agent` on Diligence is free and returns score, confidence and label only (chain re-read at most every 30 s); `docs/API.md` has a curl walkthrough of the 402 terms and the claim signature; `scripts/examples/buy-report.ts` is a viem-only client that the local demo runs as an outside buyer on every run, so it cannot drift. The demo labels both of its own buyer accounts "not external revenue".
Consequences / risks: The preview endpoint is unauthenticated; its cost is bounded by the 30 s refresh.

## D-030: Funding heuristic on testnet: faucet ignore list and explicit demo-agent exemptions (architect FIX 1)
Date: 2026-12-03
Context: On Hedera testnet the deployer first-funds every agent with the payment token, so D-018's shared-funder rule would exclude every demo receipt and keep every grounded score at the prior. Public faucets also first-fund many unrelated users and would link them.
Options considered: (A) ignore the deployer as a funder; (B) an explicit list of our own agent addresses, applied only when both sides of a receipt are on it.
Decision: B (architect ruling); A would also exempt every Sybil and wash wallet the deployer funds. The rule stays D-018's (first sender of the payment token). `ScoreParams.ignoreFunders` keeps the zero address and gains the public faucet senders (env `SCORER_IGNORE_FUNDERS`; Hedera testnet addresses looked up on the mirror node after funding, TODO in the tracker). New `ScoreParams.demoAgentExemptions` (env `SCORER_DEMO_AGENT_EXEMPTIONS`): the addresses of buyer, diligence, prober, shady and judge (plus the second local demo buyer). A receipt between two listed addresses counts even when funding-linked; one listed side is never enough, and buyer == seller is still excluded. Every such receipt carries `sameOperator: true` and the label "demo agents (same operator)" (`DEMO_AGENT_LABEL`): breakdowns report `sameOperatorReceipts` and `independentCounterparties`, established counterparties count only independent buyers, demo pairs give no buyer standing (lift), the Diligence report and preview carry an `evidenceNote`, and the demo P&L labels that revenue "demo agents (same operator), not external revenue". The local world now mirrors testnet funding (the deployer transfers every agent its tokens instead of minting), so the exemption runs end to end in `demo:local`. Proof: 7 new scorer tests (incl. "a deployer-funded sock puppet paying a listed seller is still excluded"); `sybil:local` step C does the same on anvil and asserts the exclusion; the demo asserts every demo receipt is counted and labelled.
Consequences / risks: The list is operator-declared; it only ever adds labelled evidence between our own wallets and cannot exempt an outside wallet. Faucet addresses are not known until the deployer is funded; until then an outside buyer who used the same faucet as one of our agents would be linked to it (excluded, never over-counted).

## D-031: Architect answers 15 and 16; 20 Sybil reviewers
Date: 2026-12-03
Context: Open questions 15 (Shady at 35.7 after one scam) and 16 (weight of non-delivery refunds); the Sybil reviewer count differed between the brief (50) and the code (20).
Options considered: n/a (rulings).
Decision: (15) Approved as demo content, not tuning: Shady scams two different buyers. They hire it at the same time (after the first refund, the second buyer's firewall would already refuse Shady on its grounded score, which is the product working). Demo result: Shady 27.7 (low, 0.45), two certified rejections; the demo asserts below 35. (16) Approved: RefundedNoDelivery stays at the buyer's standing because `createJob` needs no seller consent; reasoning in SCORE.md. Sybil: the demo uses 20 reviewers (architect decision, Dec 3 morning), `SYBIL_REVIEWER_COUNT` defaults to 20; brief section 2 says 50 and is superseded here.
Consequences / risks: None new.

## D-032: HTS association checks before money moves (architect FIX 2)
Date: 2026-12-03
Context: On Hedera, if the seller or the escrow's fee recipient is not associated with the payment token, `_payout` reverts. `release` and `claimPayment` then fail, and after the review window nothing can move the funds: they are stuck in the escrow.
Options considered: (A) change the contract to fall back to a refund when a payout fails; (B) refuse to start a job that could get stuck, at every party that can see it coming.
Decision: B, with no contract change (the escrow stays chain-agnostic and its invariants stand). `packages/hedera` `mirrorReceivability(mirrorUrl)` answers "can account X receive token T now" from the mirror node: associated (and not frozen or KYC-revoked), or a free automatic-association slot (-1 = unlimited, the default for EVM-alias accounts); contracts resolve through `/contracts`; a missing account is a no. Used in three places: (1) the seller paywall (`PaywallConfig.canReceive`) checks its own address at startup and before every quote and delivery; if it cannot receive, it answers 503 with the reason and never sends 402 terms or does the work (a positive answer is kept, a negative one is re-checked at most once a minute); (2) the buyer client (`BuyerConfig.canReceive`) checks the seller and, when the fee is non-zero, the escrow's `feeRecipient()` before `createJob`, as firewall checks `payee-can-receive` and `fee-recipient-can-receive`; a failed lookup refuses; (3) the Hedera deploy (`pnpm testnet:bootstrap`) asserts the fee recipient (and the escrow contract) can receive every allowlisted token before it records the deployment. A forge script cannot do (3): its local simulation has no HTS system contract or mirror node, so the assertion lives in the TypeScript bootstrap that wraps the deploy. Real-HTS proof is step C of the D-013 probe: the check agrees with the chain for an associated contract, and for an account created with 0 automatic associations the check says no and a push to it reverts. Tests: 6 mirror-check unit tests (fake mirror), 1 firewall unit test, 2 anvil tests (seller answers 503 with no terms and never runs the handler; buyer refuses before funding and also checked the fee recipient).
Consequences / risks: Residual window: an account could dissociate after the job is funded (needs its owner to act against itself, or the owner changing the fee recipient to an unassociated address). Then the payout reverts; before delivery the buyer still has `claimRefund`, after delivery only the evaluator's `reject` within the window. Documented in SCORE.md and the README known limits. Local mode leaves the check unset (no association on anvil).

## D-033: Dashboard pulled forward; one "world" config for every reader
Date: 2026-12-04
Context: Architect queue item 3: build the dashboard tonight against the local anvil world, config-driven, no fixtures. The demo scripts tear their anvil down at exit, so nothing was left for a dashboard to read.
Options considered: (A) dashboard with its own fixtures for local mode; (B) a long-running local world plus one config file shape that both the local world and the testnet bootstrap write.
Decision: B. `packages/shared/src/world.ts` defines `WorldConfig` (mode, chain, RPC, escrow, token, registries, fromBlock, agents with names and roles, verifier, demo-agent exemptions, faucet ignore list, HCS topic): addresses only, never keys. `pnpm world:local` starts anvil and every agent, writes `.recourse/world.local.json`, plays the demo story with pauses (happy path, Shady scamming two buyers, the viem example client, then the Sybil attack one review at a time) and keeps running; `pnpm testnet:bootstrap` writes `.recourse/world.testnet.json`; Vercel gets the same JSON as `RECOURSE_WORLD_JSON`. The Next.js 16.4 dashboard (`apps/dashboard`, App Router, server components, no client chain code) reads through the same scorer and indexer the agents use, cached 2 s, auto-refreshing: Agents (grounded with confidence; "insufficient evidence" is shown as receipts and verifier outcomes with the near-prior number in small print), Sybil split screen (raw vs grounded, reviews feed with the reason each is ignored, receipts with exclusion reasons), live jobs (Funded, Delivered, Released/Refunded with HashScan links on testnet), Diligence P&L (outside revenue and demo-agent revenue in separate totals, "demo agents (same operator)" and "not external revenue" labels), and How the score works rendered from docs/SCORE.md at build time. New scorer helpers: `indexJobs` (job timelines) and `explainFeedback` (why each review counts or not, tested). The Sybil steps moved to `scripts/src/sybil.ts`, shared by `sybil:local` and the world. `/town` (Phaser) is not started (architect: no town work tonight).
Consequences / risks: On testnet the indexer reads USDC Transfer logs from the escrow's deploy block, so a wallet first funded before that block has no recorded first funder and is not linked by the funding check (it can only be under-linked, never wrongly excluded). A mirror-node first-funder lookup would close this; logged as a follow-up.

## D-034: Testnet runbook scripts and the ENS plan, all dry-run by default
Date: 2026-12-04
Context: Architect queue item 4. Hedera and ENS steps had to be ready to fire in the morning without any transaction tonight.
Options considered: forge scripts for the Hedera deploy; TypeScript scripts with a dry run that only reads.
Decision: TypeScript, `--execute` to send, otherwise read-only queries plus the exact plan. `pnpm testnet:check` (always read-only: accounts, HBAR, USDC, receivability, first USDC funder of each agent, escrow fee and recipient), `pnpm testnet:bootstrap` (deploy RecourseEscrowHedera with viem from the forge artifact because a forge script's local simulation has no HTS system contract; associate; the D-032 assertion; fund and associate agents; write world config, the non-secret `.env` lines and tracker rows; idempotent), `pnpm testnet:demo` (one happy path, one refund, HashScan links; agents run locally, so only the firewall's https check is relaxed and the run says so), `pnpm ens:setup`. Testnet scripts do not import `@recourse/testkit` (anvil-only by rule); they read forge artifacts directly. ENS: ENSv2 Sepolia addresses churned since the Day 1 spike: the official `sepolia-official-v1-20260525-r2` deployment (ensdomains/contracts-v2) names ETHRegistrar `0x8c2e866b…faffca`, VerifiableFactory `0xd2a632d8…236198`, PermissionedResolverImpl `0xdce5205a…022ffa`, while D-010 recorded `0xf633e7fc…54a3d3`; both registrars answer `isAvailable("recourse-agents") = true`, `MIN_COMMITMENT_AGE = 60` and the same `makeCommitment` (read on Sepolia 2026-12-04). The script defaults to r2 with `ENSV2_*` overrides and a preflight that checks code, availability, price and balances. Phase 1 is records-only subnames on our own PermissionedResolver (the D-010 fallback); owned UserRegistry subnames (D-015) are phase 2. D-015's open point is answered from the resolver source: Enhanced Access Control is per record key (`resource(namehash, keccak(key))` with `ROLE_SET_TEXT`), so the scorer gets exactly `recourse.score` and `recourse.updated`. New key `SCORER_PRIVATE_KEY` (init-env fills it).
The deployed PermissionedResolver implementation predates main: its `initialize` is `(address admin, uint256 roleBitmap)` (selector `cd6dc687` in the bytecode; main's three-argument `7058b559` is absent), found when the dry run's `deployProxy` simulation reverted; with the two-argument form the simulation succeeds. `setText`, `setData`, `setAddr`, `multicall` and `grantRoles` selectors are all present in the deployed bytecode.
Consequences / risks: The ENS write path is checked tonight only by read-only simulation and bytecode selectors; registration, records and grants get their real test on the first `--execute`. Records-only subnames are not owned tokens; if the ENS judges weigh ownership, phase 2 adds UserRegistry subnames.

## D-035: Hosting shape: one image, one agent per service
Date: 2026-12-04
Context: Architect queue item 5 (configs only, no deploy). Agents were libraries composed by the demo scripts; nothing could run them as hosted services.
Options considered: one process serving every agent behind path prefixes; one service per agent.
Decision: One service per agent. A path prefix would break the 402 terms (`resource` is built from the request path and the public URL, and buyers check its origin). `scripts/serve.ts` runs the agent named by `AGENT` in testnet mode with its public https URL in the terms, the D-032 checks, file stores on `DATA_DIR`, and `/health` for keep-alive. `listen()` binds `LISTEN_HOST` (0.0.0.0 in containers, 127.0.0.1 otherwise); the seller configs accept `publicUrl`. `Dockerfile` (node 22 slim, workspace install filtered to the scripts package), `render.yaml` (four services, shared env group, 1 GB disk at /data for each seller, which needs Render's paid starter plan), `apps/dashboard/vercel.json` (monorepo install and build). Until ENS (Day 5) the hosted directory is the world config plus the `*_PUBLIC_URL` values.
Consequences / risks: Not built or deployed tonight (no network spending, slow links); the first `docker build` is its test. Free tiers without disks would lose delivery bodies on restart (the seller-favouring fallback of D-025/D-026).

