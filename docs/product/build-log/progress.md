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
| 10 | Release flags, question sets with two sample sets, build wiring and release checks | `307052e`, `9dac441`, `6b09c69` | `tests/{flags,questions,csp,contract}.test.mjs` |
| 11 | Server: router, Apple verifier, Cloudflare adapter, local dev server with fakes, 121 server tests | `0ad60d1`, `c0149ed`, `423a8f9`, `4f07de1` | `tests/server-*.test.mjs` |
| 12 | Website: v3.1 restyle, all pages behind flags, page and honesty tests, web capture tool | `4a8d376`, `a022586`, `9706c0f` | `u2/` in the evidence folder |
| 13 | Docs: design notes v0.4, build and launch guide | `abac904` | `docs/DESIGN.md`, `docs/product/BUILD.md` |
| 14 | App foundation: logic, services and fakes, components, home screen | `c54fcc3`, `f39c1fa` | builds with 0 errors |
| 15 | App: unit test hang fixed, the other 24 screens, UI tests | `ccccf56`, `19094fa`, `202337a`, `b7dd257`, `9170ba5`, `d598dce`, `1732632` | 16 unit and 5 UI tests pass on iOS 18.3 |
| 16 | Fix round 1: website (4 issues from the independent check), app (priming screen) | `859266c`, `dd10597`, `6d5576b`, `3fbd191` | `web-fix1/`, `ios-final/` in the evidence folder |
| 17 | Verification results, verification skill (saved under `docs/product/`), final report | `d74d34c` | `04-verification.md`, `05-skill-selftest.md`, `FINAL-REPORT.md` |
| 18 | Fix round 3, shared: CSS line height in `textStyle`, tab bar height, posting card padding, 16 hospitals in the sample feed, `bands.mjs` | `a948553` | `ios-fix3-r0/` (baseline), `scratch-fix3/` |
| 19 | Skeptical second-model review of the whole diff: 1 bug fixed (full sets after the pass ends), 9 deferred, 4 rejected | `1f980c9`, `a38cad1` | `review-fix3.md` |
| 20 | Fix round 1, five screen groups: 13 OK, 15 REVIEW, 0 FAIL (from 0, 16, 12) | `df19591`, `4371e85`, `30c4c0b`, `225a6d6`, `2e143fc` | `ios-fix3-r1/` |
| 21 | Fix round 2, shared fixes and sample data | `fcbc948` | `ios-fix3-r2/` |
| 22 | O-021 wiring: saved alert choices, day-before reminders, links; 4 unit tests | `768ef3b` | `AlertsWiringTests.swift` |
| 23 | Accessibility: 44 pt targets (92 controls), VoiceOver order, largest text size; 2 fixes | `10cbb63`, `c5b1cc7` | `a11y-fix3/` |
| 24 | Data: 5 of 12 due entries re-read and confirmed; gate still fails on the other 7 | `24941ab`, `a02ac23` | O-011 |
| 25 | Fix round 3 report | this commit | `FIX-ROUND-3-REPORT.md` |
