# Progress

One line per finished unit: what, commit, evidence.

Evidence folder (outside the repo): `/Users/rajanchavada/Documents/startup/ei-build-evidence/run-20261202-1617`

| # | Unit | Commit | Evidence |
|---|---|---|---|
| 1 | Phase 0: goal, reframe (14 links cited, each opened and confirmed. One claim about non-consumables could not be confirmed and was cut.), operating mode, decision trail, read-only App Store Connect record | `173a4fc` | `00-goal.md`, `01-reframe.md`, `02-operating-mode.md`, `asc-readonly.md` |
| 2 | Baseline measured at `30fd45a`: `npm test` 68 pass, `check-data` exit 0, plain `build-dist` fails the existing stale-data gate (data last checked 2026-11-23) | (no change) | open item O-011 |
| 3 | Phase 1: architecture, with a two-candidate arena on the entitlement service | `173a4fc` | `03-architecture.md`, `arena-entitlement/candidate-{1,2}/design.md` in the evidence folder |
| 4 | Golden images: 43 frames captured from `screens-v3.1.html` at 2x (29 app, 10 desktop web, 4 mobile web). Diff tool self-check: same image 0, state variant 0.28, different screen 0.39. Logo extracted (440x439). | `d486897` | `reference/`, `selfcheck/` in the evidence folder |
| 5 | Shared contract file | `c04ded6` | `shared/contract.json` |
| 6 | Contrast check: all 14 text pairs pass 4.5:1 (lowest 5.11:1). Red is 3.99:1 on paper, limited to non-text use. | `d1c1e3e` | `node scripts/verify/contrast.mjs` |
| 7 | Free-sample rule, public view of a set, `hasPass`, fixtures for n = 0 to 200 | `d7ef598` | `tests/questions.test.mjs` |
| 8 | Postings feed, display rules for the reader's day, 83 shared rule cases | `a1b3ec2` | `tests/feed.test.mjs` |
| 9 | Session restart: leftover `server/` files read, checked and smoke-tested, then committed as written (decision D-025). `npm test` 90 pass. | `f0234aa` | D-025 |
