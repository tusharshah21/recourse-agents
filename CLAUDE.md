# CLAUDE.md

Recourse: pay-on-delivery escrow plus receipt-grounded reputation for AI agents. ETHGlobal Agentic Markets, Dec 3 to 10, 2026.

## Read every session

1. `docs/process/pre-event/PROJECT_BRIEF.md`: the spec.
2. `docs/process/DECISIONS.md`: decisions made in this repository (D-001 onward). Pre-event decisions are in `docs/process/pre-event/DECISIONS-pre-event.md` and cited as `PE-D-0xx`.
3. `docs/process/BUILD_TRACKER.md`: status, risks, open questions, session log.

## Non-negotiables

- Developer pushes manually; Claude never pushes (developer, 2026-12-04; this replaces the earlier push grant). Do not run or attempt `git push` in any form. After each completed step, and in every HANDOFF REPORT, print the exact push command and how many commits are pending: `wsl -d Ubuntu-24.04 -- git -C ~/code/recourse-agents push origin main` (count: `git rev-list --count origin/main..HEAD`). Never rewrite or backdate history.

## Clean-room rules

- Every line of code in this repository is written after kickoff (Dec 3, 2026, 17:00 UTC).
- The earlier prototype repository is archived and must not be opened, read or copied. Only the documents in `docs/process/pre-event/` came across.
- Public libraries via pnpm or forge are fine.

## Commands (WSL, repo root)

```sh
pnpm install          # also installs the pre-commit secret scan (core.hooksPath = .githooks)
pnpm lint
pnpm typecheck
pnpm test
pnpm secrets:scan     # gitleaks over the full history
```

## Conventions

- TypeScript ~6.0, ESM, workspace packages export their `src/index.ts`; services run with `tsx`.
- Config comes from `packages/shared` (`loadEnv`, zod). Addresses, prices, caps and model names are config, not constants.
- Money paths get tests first. Every chain call checks receipt status.
- `.env` is mode 600 and gitignored. Never print or commit it.
- Commit small and often with real timestamps. No AI attribution in commit messages.
