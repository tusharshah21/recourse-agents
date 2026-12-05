# Process trail

How Recourse was built: the spec-driven trail between the developer, Claude Code and the architect. ETHGlobal asks for the spec and planning files when AI tools are used; they are kept here in full. When they moved into this folder on Dec 6, 2026, only their links, file paths and screenshot references were updated (most screenshots were removed from the tree then; git history keeps them).

The loop: the developer set the direction and the constraints. The architect (Claude, in a separate chat) turned them into written instructions and reviewed each plan and handoff. Claude Code (Anthropic) built from those instructions in the developer's environment, recorded every decision and result in the files below, and ended each session with a handoff report. The developer reviewed the handoffs, ran the deploys, and pushed every commit.

| File | What it is |
|---|---|
| [pre-event/](pre-event/README.md) | The spec and research written before kickoff (Dec 3, 2026, 17:00 UTC): the project brief, the score and API specifications, the pre-event decisions (cited as `PE-D-0xx`) and the prize research. Its README says exactly what was written when. |
| [DECISIONS.md](DECISIONS.md) | Every decision made during the build (D-001 onward): context, options, the choice, and its consequences. |
| [BUILD_TRACKER.md](BUILD_TRACKER.md) | The build log: milestone checklists, deployed addresses, transactions with HashScan links, risks, open questions, and a dated entry per session. |
| [handoff/](handoff/) | The handoff report at the end of each session: what was done, how it was checked, and what the developer had to do next. |
| [ANNOUNCEMENT.md](ANNOUNCEMENT.md) | The posts written for other teams when the hosted service went live, with the pre-posting checklist. |

For judges, the documents that describe the product as it is now are one level up: [API](../API.md), [hosting](../HOSTING.md), [operations](../OPERATIONS.md), [links](../LINKS.md), [submission](../SUBMISSION.md), [video script](../VIDEO_SCRIPT.md) and [credits](../CREDITS.md).
