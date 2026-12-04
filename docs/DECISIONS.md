# Decisions

One entry per decision. Never edit a past entry; supersede it with a new one. Pre-event decisions live in `pre-event/DECISIONS-pre-event.md` and are cited as `PE-D-0xx`.

```
## D-<number>: <title>
Date:
Context:
Options considered:
Decision:
Consequences / risks:
```

---

## D-001: Clean-room rebuild after kickoff
Date: 2026-12-04
Context: The first prototype repository was written before kickoff (Dec 3, 17:00 UTC). ETHGlobal allows public libraries and boilerplate but not pre-existing project-specific code, so it cannot be the submission.
Options considered: (A) submit the prototype with a disclosure; (B) rebuild from scratch in a new repository with all code written after kickoff.
Decision: B (architect ruling). This repository starts empty. Only planning and research documents were copied, once, into `docs/pre-event/` (brief, pre-event decisions, SCORE.md, API.md, research), plus the developer's `.env` (keys and config values, not code; never committed). The prototype folder was moved to `~/archive/recourse-prototype` and is never opened again. Knowledge recorded in the pre-event documents (deployed addresses, interface facts, fee figures) may be reused; code may not.
The pre-event decisions are the specification, PE-D-017 to PE-D-035 included, with these architect answers: Q17, Shady is scammed by two buyers concurrently, then a third buyer's firewall refuses Shady on its grounded score (a visible "the product works" beat); Q18, ENS phase 1 is records-only subnames, phase 2 adds owned subnames with Enhanced Access Control (required for the ENS prize); Q19, hosting is one combined agents service with one persistent disk, deployed only after the developer confirms the spend; Q20, the https check is relaxed only for testnet:demo runs whose agents run locally, and the run logs it.
Consequences / risks: Days of work are redone, so the build order puts public testnet proof first (contracts, then a scripted happy path and refund on Hedera). PE-D-030 to PE-D-035 were written after kickoff (as prose, during the prototype session); `docs/pre-event/README.md` says so.

## D-002: Toolchain (reuses PE-D-006)
Date: 2026-12-04
Context: PE-D-006 found that TypeScript 7 breaks typescript-eslint.
Options considered: latest everything; the PE-D-006 pins.
Decision: PE-D-006 pins, installed fresh: TypeScript 6.0.3, eslint 10.16 with typescript-eslint 8.74 (type-checked rules, `no-floating-promises` as an error because a forgotten await on a money path can pay twice), vitest 5.1, tsx 4.23, zod 4, viem 2.58, Node 22, pnpm 10.33, Foundry 1.10.1. Workspace packages export TypeScript source; `typecheck` runs `tsc --noEmit`; services run through `tsx`. Module resolution is `Bundler`, so relative imports need no extension under tsx, vitest and Next.
Secret scanning: a versioned `.githooks/pre-commit` (wired by the root `prepare` script) refuses staged `.env` files and runs `gitleaks git --pre-commit --staged`; `.gitleaks.toml` adds a rule for a 32-byte hex key assigned to a key-like name, which the default rules miss. CI runs gitleaks over the full history.
Consequences / risks: The hook refuses to commit when gitleaks is missing, on purpose.

## D-003: Escrow contracts (implements PE-D-017 and PE-D-022)
Date: 2026-12-04
Context: Brief 3.2 gives the starting interface; PE-D-017 records the refinements adopted before kickoff and PE-D-022 the Hedera adapter. Both were written fresh here from those specifications.
Options considered: n/a (specified); the open choices were storage layout, how the Hedera adapter reads response codes, and how contracts get deployed.
Decision: `RecourseEscrow` implements the brief's functions and events with the PE-D-017 rules: per-job fee snapshot (cap 200 bps); createJob refuses seller == buyer, evaluator == buyer, evaluator == seller, zero amount or specHash, a deadline not in the future or more than 30 days out, and a review window of 0 or over 30 days; the exact received amount is checked (fee-on-transfer and rebasing tokens revert `UnsupportedToken`); `JobCreated` also carries evaluator, reviewWindow and feeBps; `Rejected(jobId, evaluator, reasonHash)`; the buyer releases from Funded or Delivered, the evaluator only from Delivered; `claimPayment` and `claimRefund` are callable by anyone (funds can only go to the seller or the buyer respectively); delivery is allowed at the deadline second and refund only strictly after; reject is allowed at the last second of the window and claimPayment only strictly after; Ownable2Step; custom errors. The Job struct packs into 7 slots. `RecourseEscrowHedera` adds only `associate(token, path)` (owner only, HRC-719 facade or the 0x167 precompile) using low-level calls, so a revert, an empty answer or a missing system contract becomes `AssociationFailed(token, path, 21)` instead of an opaque revert; codes 22 and 194 succeed.
No Foundry deploy script: Hedera deploys go through a TypeScript script with viem (a forge script's local simulation has no HTS system contract, PE-D-032/PE-D-034), Tachi deploys take raw bytecode through its SDK, and local worlds deploy from the same artifacts. One deploy path per chain, all from `contracts/out`.
Tests (60): 41 unit tests (every function, every revert, events, boundaries, terminal states, fee snapshot, two-step ownership), 6 fuzz tests (conservation with any fee, refunds return everything with no fee, deadline and window boundaries, only the evaluator rejects), an invariant suite over 256 runs x 64 calls with a handler that books every balance change (escrow balance = deposits minus outflows, per-job paid-out equals the amount exactly once, terminal states never change, no fee on refunds, no illegal reject/refund/payment, plus a guard that runs which funded jobs also settled some), 9 Hedera adapter tests (mocked 0x167 via vm.etch and a mock HIP-719 facade; owner only; failure codes; missing system contract; no funds or jobs touched; inherited flows unchanged) and TestUSD. Gas (cold, measured with vm.cool): createJob 218,459; submitDelivery 62,015; release 111,625 (buyer) or 79,392 (evaluator); reject 70,956; claimPayment 77,335; claimRefund 66,268. `RecourseEscrowGasTest` fails CI if any path plus a 30k intrinsic allowance reaches 600k.
Consequences / risks: As in PE-D-017, on Hedera a payout to an account that cannot receive the token reverts; PE-D-032's receivability checks (step 4) stop such jobs from starting. The forge linter's block-timestamp rule is excluded in foundry.toml with the reason; the three other intentional patterns are annotated inline.

## D-004: Agents in one package; the verifier (implements PE-D-004, PE-D-019, PE-D-025, PE-D-028)
Date: 2026-12-04
Context: Brief 3.1 lists one folder per agent; Q19 asks for one combined agents service with one persistent disk.
Options considered: one workspace package per agent; one `agents` package with a module per agent, mounted under path prefixes by one server.
Decision: One package, `agents/` (`@recourse/agents`), one module per agent. The shared server (`serve` in x402-escrow) mounts each under its prefix, and a seller's `publicUrl` includes that prefix, so the 402 resource is still exact (the reason PE-D-035 chose one service per agent no longer applies). The verifier (`agents/src/judge.ts`) serves `POST /verify`, `GET /stats` and a free `GET /`. A presented body that hashes to the commitment is judged by Level 1; a seller-signed body that differs from the commitment is a fail; anything else is unproven, so the verifier fetches the committed body itself from the seller's registered endpoint (never a buyer-supplied URL) with an evaluator claim signature, on the 0, 1, 2, 4, 8, 15 s schedule, stopping 10 s before the window closes. Pass releases, fail rejects with `reasonHash = keccak256(verdict JSON)`. Evidence that is not the job's (no job, another evaluator, wrong spec, not delivered) is a 400. Inconclusive only for no registered endpoint, a resource outside that endpoint, a blocked endpoint, an unreachable seller, a closing window or no checker; each is logged and `/stats` keeps the last 50. One verdict per job at a time. `safe-fetch.ts` (node:http/https): https only, resolved addresses checked at connect time with `net.BlockList`, IP literals checked, IPv4-mapped IPv6 refused explicitly (BlockList would otherwise match plain IPv4 against a mapped subnet), no redirects, 10 s, 256 KiB; local mode allows http and private addresses. Tests: 7 verifier tests on anvil (dispute to refund through the real buyer client, made-up body cannot force a rejection, seller-signed mismatch, release, 400 on a wrong spec, no endpoint and unreachable seller, wrong evaluator) and 4 safe-fetch tests.
Consequences / risks: As PE-D-025: an unreachable seller leaves the verifier inactive and the seller can claimPayment after the window.
