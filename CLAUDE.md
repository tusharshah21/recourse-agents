# CLAUDE.md

Recourse: pay-on-delivery escrow plus receipt-grounded reputation for AI agents. ETHGlobal Agentic Markets, Dec 3 to 10, 2026.

## Read every session

1. `docs/pre-event/PROJECT_BRIEF.md`: the spec.
2. `docs/DECISIONS.md`: decisions made in this repository (D-001 onward). Pre-event decisions are in `docs/pre-event/DECISIONS-pre-event.md` and cited as `PE-D-0xx`.
3. `docs/BUILD_TRACKER.md`: status, risks, open questions, session log.

## Non-negotiables

- Push allowed for this repo only, granted by the developer on 2026-12-04. Push to `origin main` after each completed milestone and at every session end, with real timestamps. Never force-push, never rewrite or backdate history, never push from any other repository (the developer's global "never push" rule still holds everywhere else).

## Clean-room rules

- Every line of code in this repository is written after kickoff (Dec 3, 2026, 17:00 UTC).
- The earlier prototype repository is archived and must not be opened, read or copied. Only the documents in `docs/pre-event/` came across.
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
