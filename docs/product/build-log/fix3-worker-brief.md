# Fix round 3: brief for the app screen workers

Every app screen worker in fix round 3 got this brief plus its own frame list and simulator.

## Goal

Make each of your app frames match its drawing. Score target: layout score 0.15 or less (OK). Above that, the remaining gap must have a clear, concrete reason (for example the real feed data differs from the drawing, or iOS draws a system control differently).

## Hard rules

- Never change the thresholds, `scripts/verify/diff.mjs`, `scripts/verify/capture-ios.mjs`, the offset, the golden images, `ios-frames.json`, or any test. Never delete or skip a test.
- Edit only the files you own (listed in your task). Shared components (`ios/ExternInsider/UI/Components/*`, `UI/Theme.swift`): you may add an optional parameter whose default keeps today's look, and use it from your screens. Do not change a shared default. Put "this default is wrong everywhere" findings in your report.
- `ios/ExternInsider/DemoLaunch.swift` and `Services/Fake*.swift` are shared: edit only lines for your own frames, Read the file again right before each edit (other workers edit it too).
- Do not edit `shared/contract.json`, `shared/fixtures/*`, server or web files. Report copy or data differences instead.
- No `git commit`, `git add`, `git stash`, `git checkout`, or `git reset`. The orchestrator commits.
- Shell: plain commands only. No `cd`, no `;`, no `$?`, no loops, no variables. Pipes and `&&` work.
- Never read `.env`, `.dev.vars`, `.p8`, `.pem` or key files. Touch nothing outside the worktree except your scratch capture folder.
- Do not move content into the top safe area or otherwise game the score. The device's top safe area is 59 pt, the drawing's is 54 pt; the capture's `--offset-y 10` handles that. The tab bar is already fixed.
- Other workers build at the same time. If the build fails in a file you do not own, wait about 60 seconds and build again. Do not fix their files.

## The design source (exact values, use them)

- HTML: `/Users/rajanchavada/Documents/Jimmy-Vault/1-Projects/extern-insider/app-concept-2026-12/v3.1/screens-v3.1.html`. CSS is lines 7 to 276. Each frame is a `<figure id="screen-...">` (line numbers below). Read your frames' markup: inline `style=` values are the real margins and sizes.
- Golden images: `/Users/rajanchavada/Documents/startup/ei-build-evidence/run-20261202-1617/reference/<frame id>.png` (786 x 1704, 2 px = 1 pt). Text of each frame: same name with `.txt`.

Frame figures (line in the HTML): home-first-run 319, onboarding 374, home 411, posting-detail 472, posting-detail-talent-pool 527, posting-detail-closed 566, notification-priming 605, email-confirm 643, alerts-settings 671, alerts-settings-off 718, alerts-settings-denied 755, home-stale 798, home-empty 857, saved-tracker 899, questions-free-sample 1303, questions-locked 1333, questions-not-generated 1383, paywall 1413, paywall-loading 1445, paywall-unavailable 1475, paywall-pending 1505, paywall-restore-none 1537, paywall-restore-success 1569, purchase-success 1628, practice-set 1664, add-email 1700, sign-in-code 1736, settings 1775.

## CSS to SwiftUI, the rules that matter

1. **Line height.** `textStyle(.x)` now pads text to the CSS line box (1.4 by default; 1.25 card title, 1.2 section title, 1.35 tiny and question). Where the markup sets its own `line-height`, pass it: `.textStyle(.heroTitle, lineHeight: 1.15)`. Text set with `.font(...)` directly has no line height; prefer `textStyle`.
2. **Borders.** CSS borders sit outside the padding (`box-sizing: border-box`, the border is inside the box but outside the padding). `card()` and `box()` stroke inside the view, so padding inside a bordered box must be the CSS padding plus `Theme.border` (1.5).
3. **Margins** become explicit `VStack(spacing:)` or `.padding`. Copy the numbers from the markup and CSS (`.sec` 10 0 8, `.feed .sec` 5 0, `.lab` 10 2 5, `.post` margin-bottom 9, `.feed .post` 7, and so on).
4. **Pinned buttons.** `.sticky` is a white bar pinned above the home indicator: padding 10 20 34, a 1.5 pt navy top line. A button inside `.grow` scrolls with the page. Match which one the frame uses.
5. **Device geometry.** 393 x 852 pt. Screen content starts at the top safe area (59 pt); the drawing starts at 54 pt. Push screens have the 48 pt `.nav` bar (`TopBar`).

## Tools

- Build (your own DerivedData, never share it):
  `xcodebuild -project ios/ExternInsider.xcodeproj -scheme ExternInsider -destination 'platform=iOS Simulator,id=<your udid>' -derivedDataPath ios/build/DD-<group> -quiet build 2>&1 | grep -v "Using the first of multiple\|platform:iOS Simulator" | tail -20`
- Capture and score your frames only:
  `node scripts/verify/capture-ios.mjs --udid <your udid> --app ios/build/DD-<group>/Build/Products/Debug-iphonesimulator/ExternInsider.app --out /Users/rajanchavada/Documents/startup/ei-build-evidence/run-20261202-1617/scratch-fix3/<group>-<n> --golden /Users/rajanchavada/Documents/startup/ei-build-evidence/run-20261202-1617/reference --offset-y 10 --only <comma-separated frame ids>`
  (use a new `<n>` each pass so earlier shots stay). The verdict uses the `layout` number.
- Measure line positions: `node scripts/verify/bands.mjs --a <reference png> --b <capture png> [--x0 40 --x1 400]`. Prints each ink band's top and bottom in both images and the offset in px. Narrow `--x0/--x1` to one column to line up rows.
- Look at the images yourself: Read the reference PNG and your capture PNG for every frame, every pass. The diff image `<frame>.diff.png` shows where pixels differ.

## Method, per frame

1. Read the reference and the current capture. Write down concrete differences: spacing (in pt, from `bands.mjs`), text size and weight, wrapping, colours, icons, missing or extra elements, pinned versus in-page buttons, counts.
2. Read the frame's markup. Fix the differences in your files.
3. Build, capture, rescore. Repeat while it helps. Stop a frame at 0.15 or less, or when the rest is explained. Keep to about 5 build-and-capture passes in total.

## Report (your final message, no files)

- Per frame: id, score before (from your first capture), score after, differences found, fixed, left with the reason.
- Files you changed.
- Suggestions for shared components or data: file, change, why, which frames it would help.
