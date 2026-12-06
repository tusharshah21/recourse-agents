# Pre-event documents

Planning and research written before kickoff (Dec 3, 17:00 UTC). No code from before kickoff is in this repository.

These files were copied once, on Dec 4, 2026, from an earlier pre-kickoff prototype. That prototype was discarded (its repository has been deleted) and is not part of this submission. They are design documents only: no source, tests, scripts, contracts or configuration came across.

## Exactly what is here, and when it was written

| File | Last change (UTC) | Before kickoff? |
|---|---|---|
| `PROJECT_BRIEF.md` | 2026-12-03 06:31 | yes |
| `DECISIONS-pre-event.md` | 2026-12-03 19:36 | D-001 to D-029: yes. D-030 to D-035: no (see below) |
| `SCORE.md` | 2026-12-03 18:26 | mostly; see below |
| `API.md` | 2026-12-03 18:26 | mostly; see below |

To be precise about the boundary: on the evening of Dec 3 (18:19 to 19:36 UTC, after kickoff) the prototype session added decisions D-030 to D-035 to the decisions log, and edited `SCORE.md` (faucet ignore list, demo-agent exemptions, the reasoning for non-delivery refunds, HTS association limits) and `API.md` (the 503 answer when a seller cannot receive the payment token). Those are design notes written in prose, not code, and they are included because the architect adopted them as part of the specification for this rebuild. Everything else in this folder predates kickoff.

Decisions in this repository's own `docs/process/DECISIONS.md` start again at D-001; when they reuse a decision from this folder they cite it as `PE-D-0xx`.

On Dec 6 this folder moved from `docs/pre-event/` to `docs/process/pre-event/`. The only edit to the copied documents since Dec 4: one relative link in `API.md` (to `scripts/examples/buy-report.ts`) was repointed so that it resolves from here; it had pointed at the prototype's layout. Later on Dec 6 the three research notes that came across with these files (`research/Agent economy hackathon opportunities.md`, `research/Gamified Recourse build options.md` and `research/PRIZES.md`, all last changed 2026-12-03 06:31 UTC, before kickoff) were removed from the tree to keep the submission lean; the brief and the decisions still cite them, and git history keeps them.
