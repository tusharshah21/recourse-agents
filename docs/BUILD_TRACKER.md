# Build tracker

Single source of truth for status. Spec: `docs/pre-event/PROJECT_BRIEF.md`. Decisions: `docs/DECISIONS.md` (D-001 onward; pre-event ones cited as PE-D-0xx).

## Snapshot

- Repository started 2026-12-04 (clean-room rebuild, D-001). All code written after kickoff (Dec 3, 17:00 UTC).
- Current step: 1, scaffold.

## Build order (architect, 2026-12-04)

1. [ ] Scaffold: pnpm monorepo per brief 3.1, shared config with zod env, CI (lint, typecheck, tests, gitleaks), pre-commit secret scan
2. [ ] Contracts: RecourseEscrow + RecourseEscrowHedera (owner-only associate), TestUSD, unit/fuzz/invariant tests, gas under 600k per path
3. [ ] Hedera testnet (if the deployer is funded): HTS association probe, deploy at 100 bps, association asserts, one real happy path and one real refund from a script, HashScan links
4. [ ] x402-escrow (server, client, firewall, purchase intents, claim signature, receivability checks), agents (judge with SSRF protection, prober, shady, diligence, rule-based buyer), demo:local, testnet:demo
5. [ ] Scorer (asymmetric evidence, confidence, buyer standing, minimum amount, mainnet-priced cost to fake, demo-agent exemptions, faucet ignore list), sybil:local
6. [ ] ENS phase 1 then 2, dashboard, hosting config, ANNOUNCEMENT.md, Gemini brain, Tachi

## Deployed addresses

| Chain | Contract | Address | Proof |
|---|---|---|---|
| Hedera testnet | RecourseEscrowHedera | not deployed | |

## Risks

| Id | Risk | Mitigation |
|---|---|---|
| R1 | WSL git has no GitHub credentials, so pushes fail and commits exist only in WSL | Developer sets up credentials in WSL (`gh auth login` or a credential helper) |
| R2 | Rebuild time: everything is redone with 6 days left | Public testnet proof first; cut order from brief section 6 |

## Open questions for the architect

(none yet)

## Session log

### 2026-12-04, session 1 (from ~06:05 UTC)
- Clean-room setup: copied the allowed pre-event documents and `.env`, archived the prototype folder, cloned the new remote (it was empty: no README commit had been pushed).
