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
