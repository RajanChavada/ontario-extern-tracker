# 02. Operating mode

I run this job in poteto mode. I read `skills/poteto-mode/SKILL.md`, `worker.md` and the playbooks and principle skills listed here before citing them. The hard rules in the run brief win over anything a skill says. In particular, poteto's "external actions proceed without asking" does not apply to this run.

## Skill mapping used in this session

- pstack folder: `/Users/rajanchavada/.claude/plugins/marketplaces/cursor-plugins/pstack`.
- `Task` is `Agent`. `generalPurpose` is `general-purpose`. `readonly: true` is `Explore` plus "do not edit files" in the brief plus a `git status` check after. `environment: "cloud"` is `isolation: "worktree"`.
- The todo list lives in the session's task tool (`TaskCreate` and `TaskUpdate`). `TodoWrite` is not offered in this session.
- Every subagent brief starts with `Read <pstack>/skills/poteto-mode/worker.md before anything else.` and carries hard rules 1 to 9 in one paragraph.
- Models: `fable` for implementers, judges and architects. `sonnet` for capture, measurement and link-checking workers. `~/.claude/rules/pstack-models.md` is missing on this Mac, so these two choices stand in for it.
- Decision trail: the run brief asks for `decisions.md`, `open-items.md` and `progress.md` in markdown. `show-me-your-work` prescribes one TSV. The brief wins. The entries keep the same fields (what, why, evidence, result) and stay append-only.

## Skipped in Claude Code

- Skipped in Claude Code: `/deslop` before commit. The `cursor-team-kit` plugin is not installed on this Mac. I apply `unslop` to prose and review diffs by hand.
- Skipped in Claude Code: `control-ui` and `control-cli`. Same plugin, not installed. Verification drives the real UI with Playwright and `xcrun simctl` instead.
- Skipped in Claude Code: Cursor `/loop` wake mechanism in the autonomous-run playbook. Subagents notify this session when they finish, so no heartbeat is needed.
- Skipped in Claude Code: the "Opening a PR" and "Shipping" playbook steps. Hard rule 1 forbids PRs and pushes.
- Skipped in Claude Code: the cross-vendor reviewer in `show-me-your-work` and the Gemini seat in panels. Only Claude models are available here. A fresh `fable` subagent that has not seen my reasoning does the review instead.
- Skipped in Claude Code: `swarm` with `environment: "cloud"`. Local subagents are used.

## Playbooks and the decision each changes

| Playbook | What it changes in this run |
|---|---|
| Multi-phase plan | The plan is written before code. `03-architecture.md` is committed alone, with a dependency graph that says which units are independent and which files each may touch. I do not stop for a go signal after it, because the run brief says to proceed. |
| Feature | I own the design and delegate the code. Before fan-out I write the four throughput items: blocking first steps, independent workstreams, shared mutable state, smallest safe decomposition. |
| Visual parity | The golden images are rendered from `screens-v3.1.html` before the app and site are compared. Nobody edits the baseline or the diff tool to get a pass. A changed threshold needs a `decisions.md` entry. |
| Autonomous run | Done is the checkable list in `00-goal.md`. Each unit ends with its check and a commit. I do not stop to ask. Blockers go to `open-items.md`. |
| Prototype (read when needed) | A fork that a quick run can settle gets a quick run, not a question. Example: whether a hand-written `.xcodeproj` opens is settled by `xcodebuild -list`. |

## Principles and the decision each changes

| Principle | Concrete decision in this run |
|---|---|
| Foundational thinking | The shared contract (`shared/`), the feed shape and the entitlement types are built and tested first. Every later unit reads them. |
| Model the domain | The pass is one closed state type (`unknown`, `loading`, `unavailable`, `notPurchased`, `pending`, `active(source)`, `refunded`) with a reducer. No pair of booleans that must stay in sync. |
| Type system discipline | `active` cannot exist without a source. Requests are parsed into typed values at the handler edge. Swift decodes the feed into enums, so an unknown `type` or `status` fails at decode time. |
| Boundary discipline | Handlers validate and size-limit input once, at the edge. The entitlement and free-sample rules are pure functions with no framework types. |
| Make operations idempotent | Webhooks record the event id and set the entitlement to the state the event describes. A replayed or late event leaves the same end state. |
| Redesign from first principles | The feed becomes the one source both clients read, as if the app had existed from the start. The website does not keep a private copy of the mapping. |
| Sequence verifiable units | One unit, one check, one commit. The shared contract lands before the pages. A failing rule test is written before the code that satisfies it where that is practical. |
| Build the lever | Golden-image capture, the pixel diff, the contrast check and the honesty lint are scripts in `scripts/verify/` and `tests/`, not hand checks. The verification skill reuses them. |
| Subtract before you add | The existing status logic in `assets/logic.js` is reused. No second mapping. No framework, no bundler, no new runtime dependency. |
| Laziness protocol | One constant for the refund text, the price and the postal address. Flags are computed once in the build and passed down. |
| Guard the context window | Orientation, implementation and verification run in subagents. This thread keeps briefs, decisions and summaries, not raw files. |
| Separate before serializing shared state | Parallel workers get disjoint files, their own output folder and their own simulator. One build, shared read-only. |
| Test behavior, not implementation | Rule tests read the built HTML, the JSON responses and the Swift strings. They do not assert on private helpers. |
| Prove it works | A frame passes only on a screenshot of the running site or app compared to the golden image. "It compiles" is not a result. |
| Attack the premise | After two failed fixes on one frame that share an assumption, I write the assumption down and test it before a third fix. |
| Never block on the human | Reversible choices are made and recorded. Owner-only choices go to `open-items.md`. This principle does not override hard rules 1 to 11. |
| Encode lessons in structure | Honesty rules are lint tests. The postal-address gap is a build failure on `main`, not a note. |
