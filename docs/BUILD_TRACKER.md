# Build tracker

Single source of truth for status. Spec: `docs/pre-event/PROJECT_BRIEF.md`. Decisions: `docs/DECISIONS.md` (D-001 onward; pre-event ones cited as PE-D-0xx).

## Snapshot

- Repository started 2026-12-04 (clean-room rebuild, D-001). All code written after kickoff (Dec 3, 17:00 UTC).
- Steps 1 and 2 done. Steps 4 and 5 done locally. **Hedera testnet proof done on the demo token (TestUSD, D-012)**: scripted happy path and no-delivery refund, then the agents' happy path, Shady scamming two buyers at once with both refunded by the verifier, and a third buyer refused on the grounded score (table below). Agents hold ERC-8004 identities 237 to 241 (D-011). Circle USDC still has not reached the deployer (last checked 09:19 UTC); the USDC rerun is the same three commands without `--demo-token`. Hosting at $0 built (D-008, signups pending), outside-buyer example, API.md and ANNOUNCEMENT.md done, ENS phase 1 dry run passes (D-010; execute waits for Sepolia USDC). Next: ENS execute when USDC lands, dashboard.
- Test status: forge 65/65 | vitest 79/79 (shared 7, scorer 10, x402-escrow 37, hedera 10, agents 15) | demo:local and sybil:local pass (sybil now includes the junk-token wash trade) | lint and typecheck clean.

## Hedera testnet proof (demo token: TestUSD `0x1045229B183042Ec9EEe8a4093F8119105A3aCEe`, D-012; not Circle USDC, not outside revenue)

| Run (UTC) | Step | Links |
|---|---|---|
| 09:00 | TestUSD deployed, minted, buyer and Diligence funded by transfer | [deploy](https://hashscan.io/testnet/transaction/0x08e3f0e214d9ff9563a4782d84450369e152d49e255ccd31cc7b9959ddde0c77), [mint](https://hashscan.io/testnet/transaction/0x95178410fae562b2921761fe47eac43c85f729f6923b083e070adfd95d398df9), [buyer](https://hashscan.io/testnet/transaction/0x75d0811b57f47f1878d6cef52e9e19c77d741e7bbeeec4a2aa94848172325f99), [Diligence](https://hashscan.io/testnet/transaction/0x65f7d7f6efd42f121d3717d916142623faf999cc72936ef6ec15fc0d54485f7f) |
| 09:01 first-proof | Happy path: createJob, submitDelivery, release (Receipt Released, fee 1%) | [createJob](https://hashscan.io/testnet/transaction/0xdcde5a1704d64fe5ab8356c3095b048ae41a331cc5315969ea085554c067d2f0), [submitDelivery](https://hashscan.io/testnet/transaction/0xfd2a44e054d870ae55010f6c7da56d50788ee779d2abcb99ae717f765c21c89d), [release](https://hashscan.io/testnet/transaction/0x2b8543dde7992f5441eb4e25a597445bd83bdc82577b69d03e7d4d8d7a030fdd) |
| 09:01 first-proof | Refund: no delivery, claimRefund after the deadline (Receipt RefundedNoDelivery, no fee) | [createJob](https://hashscan.io/testnet/transaction/0x3dd71d49479769e3a1f725da357daa6296799122ed7f2e3ef9323ef865386069), [claimRefund](https://hashscan.io/testnet/transaction/0xcc0b129b129a0767f82cc4255c5f27444c7feab68193f6650f194a5d37b6e781) |
| 09:02 testnet:demo, run 1 | Happy path released; both Shady deliveries failed (WRONG_NONCE, D-013) | [createJob](https://hashscan.io/testnet/transaction/0x830ea4292e42601bed6c449aac902721e628afed66a526b3684d3a18373bd1ff), [release](https://hashscan.io/testnet/transaction/0x1141807880aae75873101d2e34b2e5e4a7fabf1f60a9614e52df4ce397622d00), [failed delivery](https://hashscan.io/testnet/transaction/0xe0dde9031ddadb8e87f39a868f69621259a934f592eca8e02fdae79525e7c575) |
| 09:15 testnet:refund | The two undelivered run-1 Shady jobs refunded after their deadline | [buyer's](https://hashscan.io/testnet/transaction/0xe491e3c11312a919043b9c3416c75b49cf50d95c377faed4500296f88b8bbb94), [Diligence's](https://hashscan.io/testnet/transaction/0xe378c81d88f71774c969949c9613e76a1fd340d5fdc40200f76ad17b391ac10f) |
| 09:17 testnet:demo, run 2 | Happy path: buyer to Diligence (which bought a probe from the Prober), released | [createJob](https://hashscan.io/testnet/transaction/0x97e453255996e80408ec78e92e84835d76af9e0921eb03c09fdd96bedf21d15d), [release](https://hashscan.io/testnet/transaction/0x112f125fbe95eccfaab9804355e80088a85d284c813c45dbbec9fde77591d09a) |
| 09:17 testnet:demo, run 2 | Shady scams two buyers at once; the verifier rejects both, both refunded | buyer: [createJob](https://hashscan.io/testnet/transaction/0x906cbbb4b50b7b35885c63ad44d0ab13d360cdc9998bffda4a56da2823dbf430), [reject](https://hashscan.io/testnet/transaction/0x4c79c532e43adede6175ce5b127ece3e7de21e88d5b83f75e7a89f6a99f96bdd); Diligence's wallet: [createJob](https://hashscan.io/testnet/transaction/0xf60429f886d7515ab699b30079285318e1938c44afa376a220db120924722bb3), [reject](https://hashscan.io/testnet/transaction/0xa7f2770167e2ce6702e1c7651725a46cd7483ba735873914546c2704e872ce36) |
| 09:17 testnet:demo, run 2 | Third buyer refused by min-grounded-score before paying (Shady grounded 32.5, low; nothing on chain by design) | output only |

## Build order (architect, 2026-12-04)

1. [x] Scaffold: pnpm monorepo per brief 3.1, shared config with zod env, CI (lint, typecheck, tests, gitleaks), pre-commit secret scan (D-002)
2. [x] Contracts: RecourseEscrow + RecourseEscrowHedera (owner-only associate), TestUSD, unit/fuzz/invariant tests, gas under 600k per path (D-003)
3. [~] Hedera testnet: probe (D-007), escrow deployed and associated, agents funded, ERC-8004 identities (D-011), happy path and refund proven on the demo token (D-012). Remaining: the same on Circle USDC once it lands: `pnpm testnet:check` (prints the faucet sender for `SCORER_IGNORE_FUNDERS`), `pnpm testnet:bootstrap --execute` (USDC grants, HBAR top-ups), `pnpm testnet:first-proof --execute`, `pnpm testnet:demo --execute`.
4. [~] x402-escrow, agents, demo:local, testnet:demo: the full Q17 story ran on Hedera testnet on the demo token (D-009, D-012, D-013). Remaining: the USDC rerun. D-004, D-006
5. [x] Scorer (asymmetric evidence, confidence, buyer standing, minimum amount, mainnet-priced cost to fake, demo-agent exemptions, faucet ignore list), sybil:local (D-005). Faucet sender for `SCORER_IGNORE_FUNDERS` is a TODO until the Circle USDC lands (`testnet:check` prints it).
6. Reordered by the architect (2026-12-04, session 2):
   - [x] Hosting at $0: `pnpm agents:serve`, Upstash Redis stores, `render.yaml` (free), `/health` for UptimeRobot (D-008). Developer signups: `docs/HOSTING.md`.
   - [x] Outside-buyer example `scripts/examples/buy-report.ts` (viem only), run by `demo:local` as an outside buyer (PE-D-029)
   - [x] `docs/API.md` (curl and cast walkthrough), `docs/ANNOUNCEMENT.md` (placeholders marked `[[PLACEHOLDER: ...]]`)
   - [~] ENS phase 1: `pnpm ens:setup` dry run passes (D-010). Execute waits for about 8 Sepolia USDC on the ENS owner.
   - [ ] ENS phase 2 (owned subnames, `authorizeTextRoles` grant to the scorer), then the dashboard
   - [ ] Gemini brain, Tachi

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
| Hedera testnet | RecourseEscrowHedera (100 bps, fee to deployer) | `0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361` (0.0.11725278) | [deploy](https://hashscan.io/testnet/transaction/0x1584f4f877cd31b940e5e6d81f533f3a558942663c6748fba7aa67c43490faa4), [USDC association](https://hashscan.io/testnet/transaction/0xe4a6c7c0496e8526eeff66e0a6e81d57b2c4e82f3577afe82e22d12479e6b9e9), [contract](https://hashscan.io/testnet/contract/0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361) |
| Hedera testnet | Probe throwaways (not used) | `0x99f3cecf41f4ebad2fb354a37ccf1fec5439604f`, `0xe4fc23e69906b9ba3040381141163422edc23895` | [deploy](https://hashscan.io/testnet/transaction/0x46b8230f3bac3159247161d7c9c2cd0f9f153f18fc362ecad3d42363aca9af9e), [association](https://hashscan.io/testnet/transaction/0x7a3c116122c7065d91368066859cceef22256434f4e490dd2dd74f2a4f4cefeb) |

## Accounts (addresses only; keys in `.env`)

| Role | Address |
|---|---|
| Deployer / Hedera operator / fee recipient | `0x0c43180872F59b904cd78510d40Da114909a1B98` (0.0.11725088) |
| Buyer | `0x166687B59D2568E97C281411Fe60B50E1400f208` (0.0.11725283, [funded](https://hashscan.io/testnet/transaction/0xfa1aaceeb7d9bcf8d7b5583615f5e5d4f0d1fd914f47e24894ef1711dbd71cc3)) |
| Diligence | `0x511Fde877b4A133b976F9AF9cB5cF2c9960dF47B` (0.0.11725285, [funded](https://hashscan.io/testnet/transaction/0x54042a18ec55049b3f3cb32461ec2d09306b03b5c03d709ef03b40bf7f94d5cb)) |
| Prober | `0x462744dBEd3133D1fB50e2A78F1f9a97b0Dfb0B8` (0.0.11725287, [funded](https://hashscan.io/testnet/transaction/0x63c9eb57e7f044924b34cb62bea1db95378cbc613beb3cccccf9404356ccdf40)) |
| Shady (demo adversary) | `0x064A6E7cff1bcEB95297676Ac86211727c17B1B2` (0.0.11725291, [funded](https://hashscan.io/testnet/transaction/0xd5819d0033b5b63dc913443f61e1d8e5ef1d43ea03fadaa6c3e51811c5fecf52)) |
| Judge (verifier) | `0xcD5fDf992322794586DeFcEC0f3E829647F7cC66` (0.0.11725293, [funded](https://hashscan.io/testnet/transaction/0x61046abc7a62d3ccc4e15621faed8c58c636fb9983a77295df004838d70fb3bc)) |
| ENS owner (Sepolia) | `0x5baE37C0B996e96a3a58039DA1dAab87eF34481e` |
| Tachi | `0x2ba88F23b5cB1723c1164DDC830eF5C287947b20` |
| Scorer (ENS records) | not generated yet |

## ERC-8004 identities (Hedera testnet, official v2.0.0 Identity registry `0x8004A818BFB912233c491871b3d84c89A494BD9e`, D-011)

Each agent registered itself, so its `agentWallet` metadata is its own address (checked after each registration).

| Agent | agentId | Registration |
|---|---|---|
| buyer | 237 | [tx](https://hashscan.io/testnet/transaction/0x024d4cf5ee7e86cd2adfafad3cdc887db12cb01c78bf5d5c5cb10ad666b48e4c) |
| diligence | 238 | [tx](https://hashscan.io/testnet/transaction/0xc5bb3d18839cc173b8eaeb4f0fab14541dabc7080f820999c6ef35ad48387b7d) |
| prober | 239 | [tx](https://hashscan.io/testnet/transaction/0x474ce7551e5dae514f5bf41a4862e29636864809a80b4f7e19582547b969730d) |
| shady (demo adversary) | 240 | [tx](https://hashscan.io/testnet/transaction/0x51dde9f5351b6dbb0059e2e5f1441c766e79b85100161e3ecce61d2b792ae676) |
| judge (verifier) | 241 | [tx](https://hashscan.io/testnet/transaction/0x0131848529ec4f6ab4804e4f48afd023577c044ef3aae46038128e406ad3b22b) |

## Risks

| Id | Risk | Mitigation |
|---|---|---|
| R1 | Commits exist only in WSL until pushed | Credentials are set up (developer, 2026-12-04); the developer pushes (Claude never runs `git push`, per the developer's global rule) |
| R2 | Rebuild time: everything is redone with 6 days left | Public testnet proof first; cut order from brief section 6 |
| R3 | Deployer has HBAR but no USDC, so no real happy path or refund yet | Developer checks the Circle faucet request (network Hedera testnet, address 0x0c43...1B98 or 0.0.11725088) |

## Open questions for the architect

(none open; session 2's Q1 to Q4 answered by the architect on 2026-12-04: the developer pushes; TestUSD fallback; ENS execute waits for Sepolia USDC; ERC-8004 registration done, D-011)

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

### 2026-12-04, session 2 (from ~07:50 UTC)
- Deployer funded with 70 HBAR (0.0.11725088). Circle USDC not visible on the mirror node (no token transfer, no token relationship).
- `testnet:probe --execute`: fresh contracts now auto-associate (max_automatic_token_associations -1), so the old assertion failed; the probe now proves explicit association leaves a USDC relationship. PROBE OK (D-007).
- `testnet:bootstrap --execute`: escrow deployed at 100 bps and associated explicitly; escrow and fee recipient assert as receivable; five agent accounts created with 5 HBAR each; world config written. USDC grants skipped (deployer has none).
- Script fixes: HTS `balanceOf` reverts for missing accounts (read as 0); bootstrap skips unaffordable grants. An `EXIT=0` after a failed probe was my WSL invocation (`wsl.exe` without `-e` expanded `$?` in an outer shell), not the scripts.
- Push: the developer pushed the first 26 commits at 07:42:34 UTC; Claude does not run `git push` (developer's global rule).
- Hosting at $0 (D-008): Upstash REST stores behind the existing interfaces (one new test), testnet agent wiring shared by `testnet:demo` and the new `agents:serve`, `render.yaml` on the free plan, `docs/HOSTING.md` with the signup steps. Local smoke run of `agents:serve` against Hedera testnet: `/health` ok, verifier root ok, Shady answers 402.
- `testnet:demo` now does Q17 on testnet (D-009). Dry run stops on the missing USDC as it should.
- Outside-buyer example (`scripts/examples/buy-report.ts`, viem only) runs in `demo:local` as an outside buyer and releases; `docs/API.md` and `docs/ANNOUNCEMENT.md` written.
- ENS phase 1 (D-010): `pnpm ens:setup` dry run passes (resolver deploy and commit simulated on Sepolia); execution waits for Sepolia USDC (about 8 USDC). Phase 2's scoped grant is `authorizeTextRoles` on the deployed resolver.
- Tooling note: Foundry (`~/.foundry/bin`) is not on PATH in any WSL shell rc; anvil tests fail with `spawn anvil ENOENT` unless it is added.

### 2026-12-04, session 3 (from ~08:30 UTC)
- Live ERC-8004 registry read before writing: no `getAgentWallet`; the wallet is `getMetadata(id, "agentWallet")` (raw 20 bytes, set to the registrant). The scorer would have dropped every review on testnet; mock and indexer now match the live interface (D-011).
- `testnet:register --execute`: agentIds 237 to 241, agentWallet checked for each.
- Security fix found while building the fallback: receipts in any token counted, so a self-minted token could fake reputation for free. The indexer now reads only receipts in the scored token; `sybil:local` step D proves it (failed before the fix).
- USDC still absent at 09:00 UTC (30 min after the developer's retry), so the TestUSD fallback ran (D-012): first-proof happy path and refund, then testnet:demo.
- testnet:demo run 1: Shady's concurrent deliveries failed with WRONG_NONCE (Hedera has no mempool). Root cause found from chain evidence, test first, fix `serialSends` (D-013). Stuck jobs refunded with `testnet:refund`. Run 2: everything passed (table above).
- Process slip: one commit (4cb78db) went in with a typecheck error that the next commit (0526728) fixed; commits are now gated on typecheck in the same command.
- Foundry is still not on PATH in `~/.bashrc` (file last changed Nov 6); commands here prepend it.
- Final forge run: the invariant suite's per-run coverage guard (`afterInvariant`: 5 or more jobs imply one settled) failed once on a random create-only run, and Foundry then replayed the shrunk sequence (five `create` calls) on every run. Not a contract bug. Replaced by `test_handlerCanSettleEveryWay`, which drives release, claimRefund, claimPayment and reject through the handler and requires each to settle; the invariant campaign runs in full again (forge 65/65).
- Pushes: the developer pushed up to af7c75a at 08:29:59 UTC (origin/main reflog).

## Timeline notes

- Kickoff: 2026-12-03 17:00 UTC. First commit of this repository: 2026-12-04 (session 1). No code predates kickoff (D-001).
- First push of the rebuild: 2026-12-04 07:42:34 UTC by the developer (git reflog of origin/main), up to ad9fdde (26 commits, the oldest dated 2026-12-04, all after kickoff). Later pushes are done by the developer; add each time here.
- Second push: 2026-12-04 08:29:59 UTC, up to af7c75a (session 2).
