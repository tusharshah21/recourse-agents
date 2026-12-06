# Process trail

How Recourse was built: the spec-driven trail between the developer, Claude Code and the architect. ETHGlobal asks for the spec and planning files when AI tools are used; the spec, the decisions and the build log are kept here. When they moved into this folder on Dec 6, 2026, only their links, file paths and screenshot references were updated (most screenshots were removed from the tree then). Later that day the per-session handoff reports, the announcement kit, the pre-event research notes and the video script were removed to keep the submission lean; the build log keeps a dated entry for every session, and git history keeps all of them.

The loop: the developer set the direction and the constraints. The architect (Claude, in a separate chat) turned them into written instructions and reviewed each plan and handoff. Claude Code (Anthropic) built from those instructions in the developer's environment, recorded every decision and result in the files below, and ended each session with a handoff report. The developer reviewed the handoffs, ran the deploys, and pushed every commit.

| File | What it is |
|---|---|
| [pre-event/](pre-event/README.md) | The spec and research written before kickoff (Dec 3, 2026, 17:00 UTC): the project brief, the score and API specifications, and the pre-event decisions (cited as `PE-D-0xx`). Its README says exactly what was written when. |
| [DECISIONS.md](DECISIONS.md) | Every decision made during the build (D-001 onward): context, options, the choice, and its consequences. |
| [BUILD_TRACKER.md](BUILD_TRACKER.md) | The build log: milestone checklists, deployed addresses, transactions with HashScan links, risks, open questions, and a dated entry per session. |

For judges, the documents that describe the product as it is now are one level up: [API](../API.md), [hosting](../HOSTING.md), [operations](../OPERATIONS.md), [links](../LINKS.md), [submission](../SUBMISSION.md) and [credits](../CREDITS.md).
