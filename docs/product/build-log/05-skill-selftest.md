# 05. Verification skill: self-test

**Result: NOT RUN by a fresh agent.** The budget ended before a new agent could be given only the skill path and "verify the branch".

## What exists

- The skill: `docs/product/verify-extern-insider/SKILL.md`, with a feature map and four feature files in `features/`.
- It is not installed. Writing into `.claude/skills/` was refused in the build session. To install: `git mv docs/product/verify-extern-insider .claude/skills/verify-extern-insider`.

## What was checked instead

Every command in the skill's "Doctor" and "Drive" sections was run in the build session, by the orchestrator or a worker, at or just before commit `3fbd191`:

| Command | Run by | Result |
|---|---|---|
| `npm test` | orchestrator | 267 pass |
| `node scripts/gen-shared.mjs --check` | orchestrator | exit 0 |
| `buildSite` in `preview`, `main`, `launch` | orchestrator | as the skill describes |
| `node scripts/dev-server.mjs` | server worker, web workers | serves, stops by itself |
| `node scripts/verify/capture-web.mjs` | web worker, independent checker, fix worker | 13 frames, width sweep |
| `node scripts/verify/capture-ios.mjs` | orchestrator | 28 frames |
| `xcodebuild ... test` (unit, then UI) | orchestrator | 16 pass, 5 pass |
| `node scripts/verify/contrast.mjs` | orchestrator, independent checker | exit 0 |
| secret scan | orchestrator | clean |

This shows the commands work. It does not show that a new agent can follow the skill with no other context. That test is still owed.

## How to run the self-test

1. Install the skill (command above).
2. Start a fresh agent with only this prompt: "Use the verify-extern-insider skill. Verify the branch."
3. Compare what it reports with `04-verification.md`. Fix any step where it got stuck or guessed.
