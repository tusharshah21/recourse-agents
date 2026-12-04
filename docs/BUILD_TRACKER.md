# Build tracker

Single source of truth for status. Spec: `docs/pre-event/PROJECT_BRIEF.md`. Decisions: `docs/DECISIONS.md` (D-001 onward; pre-event ones cited as PE-D-0xx).

## Snapshot

- Repository started 2026-12-04 (clean-room rebuild, D-001). All code written after kickoff (Dec 3, 17:00 UTC).
- Steps 1 and 2 done. Steps 4 and 5 done locally (demo:local and sybil:local pass); their testnet halves wait, like step 3, for the deployer to be funded (mirror node: account not found at 07:18 UTC). Next: step 6, ENS phase 1.
- Test status: forge 64/64 (incl. invariants and the gas gate) | vitest 85/85 (shared 7, scorer 10, x402-escrow 36, hedera 9, agents 15) | demo:local and sybil:local pass | lint and typecheck clean.

## Build order (architect, 2026-12-04)

1. [x] Scaffold: pnpm monorepo per brief 3.1, shared config with zod env, CI (lint, typecheck, tests, gitleaks), pre-commit secret scan (D-002)
2. [x] Contracts: RecourseEscrow + RecourseEscrowHedera (owner-only associate), TestUSD, unit/fuzz/invariant tests, gas under 600k per path (D-003)
3. [ ] Hedera testnet (if the deployer is funded): HTS association probe, deploy at 100 bps, association asserts, one real happy path and one real refund from a script, HashScan links. BLOCKED: deployer `0x0c43180872F59b904cd78510d40Da114909a1B98` not funded. Scripts ready and dry-run tested: `pnpm testnet:check`, then `pnpm testnet:probe --execute`, `pnpm testnet:bootstrap --execute`, `pnpm testnet:first-proof --execute`. Funding needed: at least 60 HBAR and 3 USDC on the deployer.
4. [~] x402-escrow (server, client, firewall, purchase intents, claim signature, receivability checks), agents (judge with SSRF protection, prober, shady, diligence, rule-based buyer), demo:local, testnet:demo. Done except the real `pnpm testnet:demo --execute` (BLOCKED on funding; dry run tested). D-004, D-006
5. [x] Scorer (asymmetric evidence, confidence, buyer standing, minimum amount, mainnet-priced cost to fake, demo-agent exemptions, faucet ignore list), sybil:local (D-005). Faucet sender for `SCORER_IGNORE_FUNDERS` is a TODO until the deployer has been funded from the faucet.
6. [ ] ENS phase 1 then 2, dashboard, hosting config, ANNOUNCEMENT.md, Gemini brain, Tachi

## Gas (cold, D-003)

| Path | Gas |
|---|---|
| createJob | 218,459 |
| submitDelivery | 62,015 |
| release (buyer / evaluator) | 111,625 / 79,392 |
| reject | 70,956 |
| claimPayment | 77,335 |
| claimRefund | 66,268 |

## Deployed addresses

| Chain | Contract | Address | Proof |
|---|---|---|---|
| Hedera testnet | RecourseEscrowHedera | not deployed | |

## Accounts (addresses only; keys in `.env`)

| Role | Address |
|---|---|
| Deployer / Hedera operator / fee recipient | `0x0c43180872F59b904cd78510d40Da114909a1B98` |
| Buyer | `0x166687B59D2568E97C281411Fe60B50E1400f208` |
| Diligence | `0x511Fde877b4A133b976F9AF9cB5cF2c9960dF47B` |
| Prober | `0x462744dBEd3133D1fB50e2A78F1f9a97b0Dfb0B8` |
| Shady (demo adversary) | `0x064A6E7cff1bcEB95297676Ac86211727c17B1B2` |
| Judge (verifier) | `0xcD5fDf992322794586DeFcEC0f3E829647F7cC66` |
| ENS owner (Sepolia) | `0x5baE37C0B996e96a3a58039DA1dAab87eF34481e` |
| Tachi | `0x2ba88F23b5cB1723c1164DDC830eF5C287947b20` |
| Scorer (ENS records) | not generated yet |

## Risks

| Id | Risk | Mitigation |
|---|---|---|
| R1 | WSL git has no GitHub credentials, so pushes fail and commits exist only in WSL | Developer sets up credentials in WSL (`gh auth login` or a credential helper) |
| R2 | Rebuild time: everything is redone with 6 days left | Public testnet proof first; cut order from brief section 6 |
| R3 | Deployer not funded, so no public proof yet | Faucet funding is the developer's first morning task |

## Open questions for the architect

(none yet)

## Session log

### 2026-12-04, session 1 (from ~06:05 UTC)
- Clean-room setup: copied the allowed pre-event documents and `.env`, archived the prototype folder, cloned the new remote (it was empty: no README commit had been pushed).
- Step 1: workspace, shared env (zod), typed lint, pre-commit gitleaks hook (proven to block a fake key and a staged .env), CI.
- Step 2: escrow, Hedera adapter, TestUSD, 60 forge tests incl. invariants and the gas gate.
- Pushes fail: WSL git has no GitHub credentials (R1). Not worked around.
- x402 escrow scheme: paywall, buyer client, spend firewall, intent and delivery stores (36 tests, 11 of them on anvil).
- Hedera package (mirror receivability, entity ids, HashScan links) and the testnet scripts, all dry runs unless `--execute`. `testnet:check` at 06:50 UTC: every account still NOT FOUND.
- Step 4: verifier with SSRF-safe re-fetch (D-004), prober, Shady (labelled demo adversary), Diligence (pays for its own probe, adaptive price, balance floor, free preview), rule-based buyer, one combined agents service (Q19), `demo:local` with the Q17 double scam and third-buyer refusal (D-006).
- Step 5: scorer (D-005) and `sybil:local`. Found and fixed: viem caches the chain head for 4 s, so the indexer could miss fresh receipts.
- Fixed two type errors that an earlier piped typecheck had hidden (the check now runs through a script that keeps real exit codes).
- `testnet:demo` and the mirror funder lookup written; dry run only. Deployer still NOT FOUND at 07:18 UTC.
