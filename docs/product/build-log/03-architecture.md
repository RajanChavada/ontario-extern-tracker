# 03. Architecture

Run `20261202-1617`. No code in this phase. This file is the plan every implementer reads.

Goal: make the website and a new iOS app match the 43 approved v3.1 screens, sell one Extern Insider Pass (CA$9.99, one payment, no end date) on both, and prove it. Nothing ships.

Contents: 1 systems touched. 2 two shapes and the pick. 3 file trees. 4 shared contract. 5 feed. 6 questions. 7 accounts and entitlement. 8 server handlers. 9 email list. 10 website. 11 iOS app. 12 state ownership. 13 sequence diagrams. 14 flags, build modes, CSP. 15 test plan. 16 work plan. 17 decisions.

---

## 1. Systems the change touches

| System | Today | After this build |
|---|---|---|
| `data/hospitals.json` | 18 entries at 16 hospitals. The one data source. | Unchanged. Still the one data source. |
| `assets/logic.js` | Pure status rules with 40 tests. Used by the browser and the build. | Gains `buildFeed` and `displayState`. `status()` stays the only place a `posting_type` becomes a status. |
| `scripts/build-dist.mjs` | Copies an allow-list into `dist/`, generates guides, headers, CSP, runs a leak scan. | Also resolves flags, writes the feed, the question pages, the pass pages and `_routes.json`. One narrow leak-scan exception for the contact address. |
| Website pages | `index.html` (interactive table), an explainer, guides, 404. No header or footer shared. | v3.1 look. One shared header and footer renderer. New generated pages. |
| Server | None. | `server/` handlers `(Request, Env, Ports) => Response`, a Cloudflare Pages Functions adapter in `functions/`, D1 migrations. Nothing provisioned. |
| iOS | None. | `ios/ExternInsider.xcodeproj`, SwiftUI, iOS 17+, no packages. |
| Tests | 68 `node:test` tests. | Those, plus contract, feed, questions, server, honesty, build-mode and CSP tests, plus Swift unit and UI tests. |
| Docs | `DESIGN.md` v0.3 (no cards). | `DESIGN.md` v0.4 (v3.1), `docs/product/BUILD.md`. |

Facts from orientation that shape the design:

- A plain local `node scripts/build-dist.mjs` fails today at the base commit. The data was last checked on 2026-11-23 and the build refuses data older than 7 days. This run does not weaken that gate and does not edit hospital data. Verification builds use preview mode. See open item O-011.
- The build's leak scan rejects any email address in `dist/`. CASL needs the contact address under every form.
- The CSP has `form-action 'none'` and `style-src 'self'`. So no native form posts, no `style=""` attributes and no `<style>` blocks. The mock-up uses inline styles. The site uses classes.
- `data/hospitals.json` has dates but no times, no first-seen date and no unit. The feed must not invent them.
- ELP Ready's backend loses a refund that arrives before the purchase event, and loses an Apple refund for a purchase nobody has linked. This design closes both.

---

## 2. Two shapes, and the pick

### Shape A. One server-owned entitlement, clients ask

- The server owns one `entitlements` table. Apple and Stripe events both write to it through upserts.
- Clients never decide the pass on their own for server content. The app shows the pass as active when StoreKit says so or the server says so, and sends proof (a session token or Apple's signed transaction) with each content request.
- Full question sets live on the server. The static site and the app bundle hold only the public view (free sample plus locked counts).
- Sessions are opaque random tokens stored hashed. No signing keys.

### Shape B. Signed entitlement token, static content

- After a purchase the server issues a signed token (a JWT) that says "has pass".
- Full question sets are static files, encrypted or served by a small gate that checks the token signature without a database read.
- Clients cache the token.

### Comparison

| Question | Shape A | Shape B |
|---|---|---|
| Who owns "has pass"? | One table. | The table and every token already issued. Two owners. |
| Refund turns the pass off on both platforms | The next request sees `revoked_at`. | Needs short-lived tokens plus a refresh call, which brings back the database read. |
| Secrets | One HMAC secret for code hashes. | That plus a token signing key and its rotation. |
| "Locked text never leaves the server" | True by construction. | Encrypted text is still shipped. A leaked key unlocks everything. |
| What a caller must know | Send your session or your Apple transaction. | Token format, expiry, refresh rules. |
| Cost | One database read per content request. | Fewer reads, more moving parts. |

**Pick: Shape A.** Each piece of state has one owner, there is one way to check the pass, and callers know least. Shape B saves database reads this product does not need to save.

The entitlement service itself was contested, so it went through a small arena (two independent candidates plus my own sketch). The result is in section 7 and in `decisions.md` D-010.

---

## 3. File trees

```
shared/                         one source of truth, read by web build, server and iOS
  contract.json                 copy, prices, product ids, tokens, limits, lint lists
  fixtures/
    free-sample.json            n -> free count, for 0..200 (generated, then pinned)
    feed-rules.json             display-rule cases (generated from assets/logic.js)
    entitlement.json            hasPass cases
    pass-state.json             app pass-state reducer cases
    v31-feed.json               sample feed that mirrors the v3.1 mock-ups (sample: true)
  generated/
    postings.json               bundled feed copy for the app (generated, pinned by a test)
    questions-index.json        public views of published sets (generated, pinned by a test)

content/questions/
  README.md                     how sets are made, what a source record is
  sample/sunnybrook-medicine.json      sample: true, never in a main build
  sample/sunnybrook-hospital.json      sample: true

assets/                         modules that also run in the browser
  logic.js                      existing rules + buildFeed, displayState, hospitalDisplay
  rules.js                      freeCount, isShowable, publicView, lockedSummary, hasPass
  site.js                       header state, signup form, session-aware links
  home.js                       home page (replaces app.js)
  posting.js  questions.js  pass.js  signin.js  practice.js  email.js
  styles.css                    v3.1 tokens and components (no inline styles anywhere)
  brand/logo.png                extracted from screens-v3.1.html

scripts/
  build-dist.mjs                + flags, feed, new pages, _routes.json, checks
  flags.mjs                     resolveBuild(env, argv) -> { mode, flags }
  site-pages.mjs                existing renderers + layout(), header(), footer()
  pass-pages.mjs                renderers for pass, questions, sign-in, email, legal pages
  gen-shared.mjs                writes shared/generated/* and shared/fixtures/{free-sample,feed-rules}.json
  questions.mjs                 loadQuestionSets, validateQuestionSet (used by build, server seed, tests)
  generate-questions.mjs        generator tooling skeleton (fetch list in, draft set out; never publishes)
  seed-questions.mjs            emits SQL to load published sets into D1 (owner runs it later)
  dev-server.mjs                self-closing local server: static dist + the real router + fakes
  extract-logo.mjs
  verify/                       capture-reference, capture-web, diff, contrast, a11y helpers

server/
  types.js                      JSDoc typedefs for every domain and port type
  contract.js                   loads shared/contract.json
  env.js                        readEnv(env) -> Config or throws (live-key guard, flags)
  router.js                     route table -> handler; common headers; origin check; error mapping
  http.js                       json(), readJson() with size limit, HttpError, cookie helpers
  domain/
    entitlement.js              pure: hasPass, deviceHolds, the GRANT / REVOKE / DETACH statements
    auth.js                     pure: normalizeEmail, emailKey, codeFromBytes, codeHash, timingSafeEqual, ipBucket
    stripeEvents.js             pure: stripeDecision(event), stripeSignatureOk
    appleEvents.js              pure: appleDecision(note), appleProblem(tx), appleExternalId(tx)
    consent.js                  pure: consent record builder
  handlers/
    signup.js                   signup, confirmSignup, unsubscribe
    auth.js                     requestCode, verifyCode, signOut
    account.js                  getEntitlement, deleteAccount
    checkout.js                 createCheckout
    stripeWebhook.js            stripeWebhook
    apple.js                    linkApplePurchase, appStoreNotification
    questions.js                getQuestions
  ports/
    sqliteStore.js              Store over node:sqlite in memory (tests, dev server). Never imported by functions/.
    d1Store.js                  Store over a D1 binding (production)
    mailer.js                   templates (text + html) and FakeMailer
    stripe.js                   createStripe({ secretKey, baseUrl, fetch }) real adapter over fetch
    appleVerifier.js            x5c chain + ES256 verification with Web Crypto; pinned Apple Root CA G3
    der.js                      the small DER reader appleVerifier needs
    system.js                   systemClock, systemRandom
  migrations/0001_init.sql

functions/api/[[path]].js       Pages Functions adapter: env -> ports -> router
_routes.json is generated into dist (include /api/*)

tests/                          node:test, all top-level so the existing glob runs them
  contract.test.mjs  feed.test.mjs  questions.test.mjs  flags.test.mjs  csp.test.mjs
  honesty.test.mjs   pages.test.mjs
  server-auth.test.mjs  server-entitlement.test.mjs  server-stripe.test.mjs
  server-apple.test.mjs server-signup.test.mjs  server-questions.test.mjs  server-store.test.mjs
  helpers/  fakeStripeServer.mjs  testAppleCa.mjs  builds.mjs  harness.mjs

ios/
  ExternInsider.xcodeproj/      project.pbxproj (objectVersion 77, synchronized groups), shared scheme
  Config.example.xcconfig       EI_API_BASE_URL, EI_SITE_URL (names only; #include? "Config.xcconfig")
  Info.plist  Products.storekit
  ExternInsider/
    ExternInsiderApp.swift  AppModel.swift  Router.swift  DemoLaunch.swift (#if DEBUG)
    Logic/      Contract.swift Feed.swift FeedRules.swift FreeSample.swift Questions.swift
                PassState.swift Entitlement.swift DateText.swift
    Services/   FeedClient.swift QuestionsClient.swift PassPurchasing.swift StoreKitPassStore.swift
                FakePassStore.swift AccountClient.swift Keychain.swift PushAuthorizing.swift
                SavedStore.swift Analytics.swift
    UI/         Theme.swift Components/ Home/ Posting/ Alerts/ Saved/ Questions/ Pass/ Settings/
    Assets.xcassets  PrivacyInfo.xcprivacy
  ExternInsiderTests/           Swift Testing: logic, contract parity, honesty, no-web-checkout
  ExternInsiderUITests/         XCTest UI tests driven by launch arguments

docs/DESIGN.md (v0.4)   docs/product/BUILD.md   .dev.vars.example
.claude/skills/verify-extern-insider/
```

---

## 4. The shared contract

`shared/contract.json` is the only place these values live. The web build injects them into pages, the server imports them, and Xcode copies the file into the app bundle with a "Copy shared content" build phase (the ELP Ready pattern, `cp` only). A committed copy inside `ios/` would be a second owner, so there is none.

```jsonc
{
  "version": 1,
  "brand": { "name": "Extern Insider", "site": "ontarioexterns.ca", "sender": "Rajan Chavada, Extern Insider",
             "contactEmail": "RajanChavada111@gmail.com",
             "independentLine": "…independent tracker… not affiliated with any hospital…" },
  "address": { "postal": "[postal address pending: street line needed, postal code L7A 5B1]", "pending": true },
  "legal":   { "draft": true },
  "pass": {
    "name": "Extern Insider Pass",
    "priceDisplay": "CA$9.99", "priceCents": 999, "currency": "CAD",
    "appleProductId": "io.github.rajanchavada.externinsider.pass",
    "stripeTestPriceId": "price_1UiKreJBiJE5XfTzvGvTaBHd",
    "refundText": "One-time purchase. All sales are final, except where Apple's refund policy or applicable law requires otherwise.",
    "benefits": [ "...four lines from the screens..." ],
    "alwaysFree": "...", "cantDo": "..."
  },
  "apple": { "teamId": "2FA6733X3D", "bundleId": "io.github.rajanchavada.externinsider" },
  "questions": {
    "freeMax": 5, "minSetSize": 3,
    "label": "Practice questions, not the hospital's actual questions.",
    "howMade": "...", "categories": { "behavioural": {…}, "clinical_scenario": {…}, "prioritization": {…} }
  },
  "feed": { "freshDays": 2 },
  "email": { "consentVersion": "2026-12-v1", "consentText": "Extern Insider will email you a roundup…", "placeholder": "you@school.ca" },
  "auth": { "codeLength": 6, "codeTtlMinutes": 10, "maxAttempts": 5 },
  "copy": { "...every string that appears on more than one platform..." },
  "tokens": { "navy": "#14213D", "paper": "#FBFAF7", "yellow": "#FFD60A", "ink": "#1F4F8F", "red": "#E63946",
              "canvas": "#ECE9E1", "tint": "#FFFBE0", "muted": "rgba(20,33,61,.68)", "line": "rgba(20,33,61,.14)",
              "radius": { "card": 18, "box": 16, "button": 16, "input": 12, "badge": 11, "chip": 18 } },
  "honesty": { "forbidden": [ "season pass", "subscription plan", "per month", "renews", "…" ],
               "allowedNegations": [ "No subscription", "nothing renews", "…" ] }
}
```

Rules:

- A value that two platforms show must come from here. The honesty test fails if the refund sentence or the price appears as a literal in `ios/**/*.swift` or in a hand-written HTML file.
- The app never shows `priceDisplay`. It shows StoreKit's `product.displayPrice`. `priceDisplay` is for the website only.
- `tokens` feed `assets/styles.css` (the build checks the CSS custom properties equal the contract values) and `Theme.swift` (decoded at launch).
- `address.pending` and `legal.draft` are booleans the build checks (section 14).

**Parity test.** `shared/fixtures/*.json` are run by `node:test` and by Swift Testing. The Swift test bundle copies them with its own build phase. If the JavaScript rule and the Swift rule disagree on any case, one of the two suites fails. `tests/contract.test.mjs` also regenerates the generated fixtures in memory and fails if the committed files are out of date.

---

## 5. The postings feed

### 5.1 Shape (`/feed/v1/postings.json`)

Compatible with `data-pipeline.md` section 3.7. v1 is static and generated at build time.

```ts
type Feed = {
  schema: 1
  generated_at: string            // ISO datetime, UTC
  as_of: string                   // Toronto calendar date the statuses were computed for
  oldest_check: string            // ISO date or datetime
  stale_after_days: number        // from data/hospitals.json (7)
  sample?: true                   // only on fixture feeds
  hospitals: Hospital[]
  postings: Posting[]
}
type Hospital = {
  id: string; name: string; short_name: string; initials: string
  city: string | null; region: string
  last_checked: string            // oldest check among its postings
  check_method: 'manual' | 'auto'
  fresh_until: string             // last_checked + feed.freshDays
}
type Posting = {
  id: string; hospital_id: string
  title: string; unit: string | null; location: string | null
  type: 'vacancy' | 'talent_pool' | 'unstated'
  status: 'open' | 'unconfirmed' | 'closed'
  closes_on: string | null        // YYYY-MM-DD, America/Toronto, never a time
  closes_at: string | null        // HH:MM only when the hospital states a time. null in v1 real data.
  first_seen: string | null       // null in v1 real data
  last_checked: string            // ISO date in v1. The live pipeline will send a datetime.
  check_method: 'manual' | 'auto'
  fresh_until: string
  apply_url: string | null        // https posting link. null when there is no live posting link.
  apply_host: string | null       // "sunnybrook.ca", or null when the host is not short enough to print
  source_url: string
  pay_text: string | null; positions: number | null
  open_to: string | null          // "BScN years 2 to 4, PN", built once by the build from eligibility
  note: string | null             // the plain note status() already produces (window text, reason)
  links: { label: string; url: string }[]   // extra posting links (Humber has 14)
  url: string                     // https://ontarioexterns.ca/p/{id}
}
```

Dates: v1 has only dates, so `last_checked` and `fresh_until` are ISO dates. Clients accept a date or a datetime and print a time only when one is present. Nothing invents "7:42 a.m.".

### 5.2 One mapping

`buildFeed(data, asOf, options)` lives in `assets/logic.js` next to `status()` and calls it. It does not branch on `posting_type` itself except through this table, which is keyed by the key `status()` returns:

| `status(entry, asOf).key` | `type` | `status` | `closes_on` |
|---|---|---|---|
| `open_vacancies` | `vacancy` | `open` | deadline |
| `open_talent_pool` | `talent_pool` | `open` | deadline (usually null) |
| `open_unspecified` | `unstated` | `open` | deadline |
| `closed` | from `posting_type` if it was an open type, else `unstated` | `closed` | deadline |
| `check_employer`, `typical_window` | `unstated` | `unconfirmed` | null, always |
| `unconfirmed` | from `posting_type` if it was an open type, else `unstated` | `unconfirmed` | null |

A `typical_window` entry never carries a date, so no client can show it as an upcoming opening.

### 5.3 Client display rules

The feed is frozen at build time, but a posting's state depends on the reader's date. Both clients apply the same three rules on every render:

```js
/** @returns {{ status: 'open'|'unconfirmed'|'closed', stale: boolean, daysLeft: number|null, showTimeNotStated: boolean }} */
export function displayState(posting, hospital, today, staleAfterDays)
```

1. Source link is not `https`, or the last check is more than `staleAfterDays` old: `unconfirmed`.
2. Else `closes_on` is before `today`: `closed`.
3. Else the feed's `status`.

Then:

- `stale` is true when `today` is past the hospital's `fresh_until`. A stale hospital shows the stale banner and `daysLeft` is null (day counts hidden).
- `showTimeNotStated` is true when the posting is open, has a `closes_on` and has no `closes_at`.
- A `talent_pool` is never labelled a vacancy, a position or an opening. The label table lives in the contract.
- "Open" needs an https link checked within 7 days, else "Unconfirmed". That is rule 1.

The order matches `status()` (stale before closed). `tests/feed.test.mjs` proves it: for every entry in `data/hospitals.json`, every build day `b` in a 12-day window and every view day `v >= b`, `displayState(buildFeed(data, b), v)` equals the mapped `status(entry, v)`. So there is no second mapping to drift.

Swift: `FeedRules.displayState(posting:hospital:today:staleAfterDays:)` with the same cases from `shared/fixtures/feed-rules.json`.

### 5.4 Delivery

- `dist/feed/v1/postings.json`, allow-listed in the build.
- `_headers` adds `/feed/*` with `Cache-Control: public, max-age=300, must-revalidate`. Cloudflare Pages adds the ETag itself. No CSP change.
- The website reads the feed (`home.js` fetches `/feed/v1/postings.json`). The static HTML is rendered from the same feed object at build time, so the page works before the fetch returns.
- The app fetches the feed with `If-None-Match`, caches the body on disk, and falls back to `shared/generated/postings.json` from its bundle.
- No `JobPosting` structured data. The build's HTML check stays. `tests/feed.test.mjs` adds the same check for the feed JSON.

---

## 6. Practice questions

### 6.1 Types

```ts
type Source      = { id: string; url: string; title: string; fetched_on: string; label: string }
type Category    = 'behavioural' | 'clinical_scenario' | 'prioritization'
type Format      = 'star' | 'scenario' | 'prioritization'
type Question    = { id: string; category: Category; format: Format; prompt: string;
                     from: { source: string /* Source.id */; note: string }; free: boolean }
type QuestionSet = { id: string; scope: 'posting' | 'hospital'; hospitalId: string; postingId?: string
                     title: string; generatedOn: string; status: 'draft' | 'published'; sample?: true
                     sources: Source[]; questions: Question[] }

type LockedSummary = { category: Category; count: number }
type PublicSet = Omit<QuestionSet, 'questions' | 'status'> & {
  total: number; free: Question[]; locked: LockedSummary[]
}
```

`scope: 'posting'` requires `postingId`. The validator enforces it, and Swift models scope as an enum with the posting id as an associated value, so a posting set without a posting cannot be built.

### 6.2 The free-sample rule

```js
export function freeCount(n)   // min(5, floor((n - 1) / 2)) for n >= 3, else 0
export function isShowable(n)  // n >= 3
export function publicView(set) // -> PublicSet. Throws if the set breaks a rule.
```

- `freeCount`: 12 gives 5, 9 gives 4, 6 gives 2, 3 gives 1. Always fewer than half and at most 5.
- A set with fewer than 3 questions is not shown anywhere.
- Each question carries `free: true|false`. The validator requires exactly `freeCount(n)` free questions. The author chooses which ones. The rule fixes how many. (The screens show a free sample that is not the first five in order, so position cannot decide it.)
- `publicView` returns the free questions in set order and one `LockedSummary` per category. Free plus locked equals `n`. It never returns a locked prompt, a locked id or a locked source note.
- Swift: `FreeSample.count(_:)`, plus a clamp in the view model so the app never shows more than `count(n)` free rows even if a response were wrong.

### 6.3 Where question text lives

| Place | Holds | Why |
|---|---|---|
| `content/questions/**.json` | Full sets, in the repo. | Source files for the build and the seed script. |
| `dist/questions/v1/index.json` and the HTML pages | `PublicSet` only. | Static, cacheable, safe to index. |
| `shared/generated/questions-index.json` | `PublicSet` only, for the app bundle. | Offline free sample. |
| Server `Store` (D1 table `question_sets`) | Full sets. | The only place a client can get locked text, and only with a pass. |

The build passes every set through `publicView`. No code path writes a full set into `dist/`. `tests/questions.test.mjs` builds a preview site and greps every HTML and JSON file for every locked prompt.

### 6.4 What ships

- A build includes a set only when `status === 'published'`, or when `sample === true` and the build is a preview. A `main` build never includes a sample set. With no published sets, every hospital shows the "not generated yet" state.
- Sample sets carry a visible `SAMPLE` tag on every question in preview builds.
- This build ships two sample sets that mirror the screens (12 questions for a posting, 9 for a hospital). Their source records are marked as sample links. They are not presented as real.
- `scripts/generate-questions.mjs` is a skeleton: it takes a list of fetched pages (URL, title, fetch date, text) and writes a `draft` set file. It publishes nothing and fetches nothing on its own.
- Every questions screen shows the practice label, the generated-on date, the "Sourced from" list and the "How these were made" line. The honesty test checks each one. No screen says reviewed, verified or official.
- New sets need no new purchase. The entitlement is not tied to a set, so a pass bought yesterday opens a set published today.

---

## 7. Accounts and the entitlement

This section is the arena result. See D-010 for the candidates and the grafts.

### 7.1 Data model (D1 / SQLite)

All times are unix seconds from `Clock`. "Keyed hash" means HMAC-SHA256 with the secret `AUTH_SECRET`, so a leaked database cannot be reversed by trying every 6-digit code or every IP address.

```sql
CREATE TABLE accounts (
  id         TEXT PRIMARY KEY,       -- emailKey(email): 32 hex chars of the keyed hash of 'acct:' + email
  email      TEXT NOT NULL UNIQUE,   -- trimmed, lower case. The only place a raw email is stored for an account.
  created_at INTEGER NOT NULL
);

CREATE TABLE entitlements (
  source        TEXT NOT NULL CHECK (source IN ('apple','stripe')),
  external_id   TEXT NOT NULL,       -- stripe: payment intent id. apple: originalTransactionId ('sandbox:' + id in Sandbox).
  account_id    TEXT,                -- the owner. No foreign key on purpose: the row outlives the account.
  granted_at    INTEGER,             -- null only on a row that a refund created before the purchase was seen
  revoked_at    INTEGER,             -- set once. No handler clears it.
  revoke_reason TEXT CHECK (revoke_reason IN ('refund','revoke','dispute')),
  PRIMARY KEY (source, external_id), -- one purchase, one row, so at most one owner
  CHECK (account_id IS NULL OR granted_at IS NOT NULL)
);
CREATE INDEX entitlements_by_account ON entitlements (account_id) WHERE account_id IS NOT NULL;

CREATE TABLE provider_events (       -- one receipt per provider event. No payload, so no email or card data is kept.
  source TEXT NOT NULL, event_id TEXT NOT NULL,   -- Stripe event.id or Apple notificationUUID
  type TEXT NOT NULL, external_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('grant','revoke','ignore')),
  received_at INTEGER NOT NULL,
  PRIMARY KEY (source, event_id)
);

CREATE TABLE login_codes (
  email_key  TEXT PRIMARY KEY,       -- same value as accounts.id. One live code per email. No raw email before sign-in.
  code_hash  TEXT NOT NULL,          -- keyed hash of 'code:' + email_key + ':' + code
  expires_at INTEGER NOT NULL,       -- created + 600
  attempts   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,       -- hex SHA-256 of a random 32-byte token. The token is never stored.
  account_id TEXT NOT NULL REFERENCES accounts(id),
  client     TEXT NOT NULL CHECK (client IN ('web','ios')),
  expires_at INTEGER NOT NULL        -- created + 365 days
);
CREATE INDEX sessions_by_account ON sessions (account_id);

CREATE TABLE rate_limits (           -- key = keyed hash of 'rl:' + scope + ':' + subject. Never a raw IP or email.
  key TEXT NOT NULL, window_start INTEGER NOT NULL, hits INTEGER NOT NULL,
  PRIMARY KEY (key, window_start)
);

CREATE TABLE question_sets (id TEXT PRIMARY KEY, position INTEGER NOT NULL, full_json TEXT NOT NULL);
```

### 7.2 The rule

```js
/** @param {Entitlement[]} rows one account's entitlements @returns {boolean} */
export const hasPass = (rows) => rows.some((r) => r.grantedAt != null && r.revokedAt == null)
/** True when the phone's own purchase unlocks. @param {AppleTx} tx @param {Entitlement|null} row */
export const deviceHolds = (tx, row) => tx.revocationDate == null && row?.revokedAt == null
```

Each purchase has one row, keyed by the provider's own id. The row holds three facts and each is written at most once: who owns it, when it was paid, when it was refunded. Only these three statements write `entitlements`:

```sql
-- GRANT(source, external_id, account_id, at): first owner wins, first time wins, revoked_at is not touched
INSERT INTO entitlements (source, external_id, account_id, granted_at) VALUES (?1, ?2, ?3, ?4)
ON CONFLICT (source, external_id) DO UPDATE SET
  account_id = COALESCE(entitlements.account_id, excluded.account_id),
  granted_at = COALESCE(entitlements.granted_at, excluded.granted_at);

-- REVOKE(source, external_id, reason, at): needs no account and no existing row
INSERT INTO entitlements (source, external_id, revoke_reason, revoked_at) VALUES (?1, ?2, ?3, ?4)
ON CONFLICT (source, external_id) DO UPDATE SET
  revoked_at    = COALESCE(entitlements.revoked_at, excluded.revoked_at),
  revoke_reason = COALESCE(entitlements.revoke_reason, excluded.revoke_reason);

-- DETACH(account_id): deleteAccount only. Stripe rows keep their owner id (see 7.4).
UPDATE entitlements SET account_id = NULL WHERE account_id = ?1 AND source = 'apple';
```

GRANT and REVOKE write different columns and each column is filled once. So any mix of repeats and orderings ends in the same row. Nothing else stores pass state: no status column, no cache, no token.

| Events, in arrival order | Row at the end | Pass |
|---|---|---|
| paid, full refund | owner, granted, revoked | off |
| full refund, paid | revoked row first. Owner and granted added later. | off |
| paid, refund, paid again (same or new event id) | unchanged | off |
| paid, partial refund (`refunded` false) | owner, granted | on |
| paid, dispute, refund | revoked once, reason `dispute` | off |
| Apple REFUND, then link by A | revoked row gains owner A | off |
| link by A, link by B | owner A | B gets 409 |
| link by A, A deletes account, link by B | owner B | on for B |
| paid by A, A deletes account, refund | revoked | no error |
| A holds Apple and Stripe, Apple refunded | one row revoked, one live | on |

`tests/server-entitlement.test.mjs` runs every order and repetition of a grant and a revoke through the real SQL and asserts one identical final row, then pins each line of this table through the handlers.

**One-write rule.** Each handler reads first, then makes at most one `Store.batch` (one transaction), then answers. A crash before the batch changed nothing. A crash after it changed everything, and the retry changes nothing more. No handler reads a row and then decides a write from it. Each write carries its condition in its own SQL. Rate-limit counters are an earlier, separate write.

### 7.3 Who the buyer is

- **App.** No account needed. Apple's signed transaction is the proof. The app sends it in the `X-EI-Apple-Transaction` header. The server verifies the signature, then looks for a row with that purchase id. The pass is served unless the transaction carries a `revocationDate` or the row has `revoked_at`. A read writes nothing: no row is needed until a refund creates one. So a refunded purchase stops being served even if the app replays an old signed transaction, and even if nobody ever linked it.
- **Web.** The buyer signs in with a 6-digit code before checkout. `createCheckout` needs a session and sets `client_reference_id` to the account id. Stripe's own email field proves nothing about who owns an address, so the webhook grants to `client_reference_id` and never reads Stripe's email. This adds a code step between screen 38 and Stripe's page that the flow diagram does not draw. Both arena candidates made the same choice. See D-011 and open item O-012.
- **Account id.** `emailKey(email)`, a keyed hash of the email. It is stable for an address, which is what lets a web purchase survive account deletion (7.4).
- **Sessions.** Random 32-byte tokens, stored as SHA-256. Web: `Set-Cookie: ei_session=…; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=31536000`. App: the token is returned once in the `verifyCode` body and kept in the Keychain. No signing keys.
- **Stripe `external_id`** is the payment intent id. It is the one id on all three events (`session.payment_intent`, `charge.payment_intent`, `dispute.payment_intent`), so a refund can be stored before the session is seen and with no call to Stripe inside the webhook.
- **Sandbox.** Apple Sandbox transactions are accepted on production, so App Review and TestFlight see the full sets and can use "Add email". Their ids are stored as `sandbox:<id>`, so they cannot collide with real ones and can be removed in one statement. Only a build signed by the owner's team can make a Sandbox purchase for this bundle id. Xcode local test purchases are not signed by Apple and fail the check.
- **Out of scope, written down.** `REFUND_REVERSED` and a won dispute do not turn a pass back on. `revoked_at` is write-once, and that is what makes replays and any delivery order safe. Both events are stored in `provider_events` as `ignore`. The owner can clear `revoked_at` by hand with one SQL update. Partial Stripe refunds do not revoke (`refunded === true` only). Online certificate revocation checks are not done. See D-021 and O-013.

### 7.4 Delete account

`deleteAccount` runs one batch: DETACH, delete the account's sessions, its login code, then its account row. So:

- The email, the sessions and the code are gone.
- Apple rows have no owner. The purchase is free to link to another email, and still works on the device.
- Purchase rows and event receipts stay (ids and times only), so a later refund still lands.
- Stripe rows keep `account_id`. It is a keyed hash, and the email itself is gone. If the same person proves that email again, `emailKey` gives the same id and the paid pass is back. No reclaim step exists.
- The email is also unsubscribed from the list (section 9).

The privacy draft says this in plain words. If the owner prefers "deleting gives up the web pass", remove `AND source = 'apple'` from DETACH. See O-019.

---

## 8. Server handlers

All handlers are `(req: Request, env: Config, ports: Ports) => Promise<Response>` and use only Web-standard APIs.

```js
/**
 * @typedef {Object} Ports
 * @property {Store} store            // { first(sql, ...params), all(sql, ...params), batch([{ sql, params }]) } batch = one transaction
 * @property {Mailer} mailer          // { send({ to, template, data }): Promise<void> }
 * @property {Clock} clock            // { now(): number } unix seconds
 * @property {Random} random          // { bytes(n): Uint8Array }
 * @property {StripePort} stripe      // { createCheckoutSession(params, idempotencyKey): Promise<{ id, url }> }
 * @property {AppleVerifier} apple    // { verifyTransaction(jws): Promise<AppleTx|null>, verifyNotification(signedPayload): Promise<AppleNote|null> }
 */

// Pure functions the handlers call (server/domain/*.js), all unit tested:
export function normalizeEmail(v)                       // -> string | null
export async function emailKey(email, secret)           // -> account id
export function codeFromBytes(fourBytes)                // -> 6 digits with no modulo bias, or null to draw again
export async function codeHash(emailKey, code, secret)  // -> Uint8Array
export function timingSafeEqual(a, b)                   // looks at every byte
export function ipBucket(ip)                            // IPv4 as is, IPv6 cut to /64, missing -> 'unknown'
export function stripeDecision(event)                   // -> { kind: 'grant'|'revoke'|'ignore', … }
export async function stripeSignatureOk(rawBody, header, secret, now)   // t=…,v1=… over `${t}.${rawBody}`, 300 s
export function appleExternalId(tx)                     // 'sandbox:' + id in Sandbox
export function appleProblem(tx, config)                // wrong bundle, wrong product, unknown environment, or null
export function appleDecision(note, config)             // REFUND, REVOKE -> revoke. Everything else -> ignore.
```

The `Store` is SQL. Tests and the dev server use `node:sqlite` in memory with the real migration, so the statements that run in production are the statements under test. The D1 adapter is a thin wrapper with the same three methods. See D-022.

Shared steps, one implementation each:

- **`authenticate(request)`**: token from `Authorization: Bearer`, else cookie `ei_session`. Find the session by its hash with `expires_at > now`. Returns the account or null.
- **`resolveAccess(request)`**: used by `getEntitlement` and `getQuestions`. `account = authenticate()`. If `X-EI-Apple-Transaction` is present and verifies and `appleProblem` is null, read the row for that purchase. `holder = hasPass(rows of account) || deviceHolds(tx, row)`. It writes nothing.
- **`limit(scope, subject, max, seconds)`**: one upsert with `RETURNING hits`. Over `max` gives 429 with `Retry-After`.

| Route | Handler | Auth | Success | Failure (generic) |
|---|---|---|---|---|
| `POST /api/signup` | `signup` | none | 200 `{ ok: true }` always | 400 bad input, 429 |
| `POST /api/signup/confirm` | `confirmSignup` | token in body | 200 `{ ok: true, email }` | 400 `invalid_token` |
| `POST /api/unsubscribe` | `unsubscribe` | token in body or query | 200 `{ ok: true }` (safe to repeat) | 400 `invalid_token` |
| `POST /api/auth/request-code` | `requestCode` | none | 200 `{ ok: true }` for every email | 400 bad input, 429 |
| `POST /api/auth/verify-code` | `verifyCode` | none | 200 `{ email, hasPass, token? }` + cookie on web | 400 `invalid_code` for wrong, expired, used and locked alike |
| `POST /api/auth/sign-out` | `signOut` | session | 200, cookie cleared | |
| `GET /api/entitlement` | `getEntitlement` | session or Apple transaction | 200 `{ signedIn, email?, hasPass, refunded }` | |
| `POST /api/checkout` | `createCheckout` | session | 200 `{ url }` | 401, 409 `already_active`, 429 |
| `POST /api/stripe/webhook` | `stripeWebhook` | Stripe signature | 200 `{ received: true }` | 400 `invalid_signature` |
| `POST /api/apple/link` | `linkApplePurchase` | session | 200 `{ active }` | 400 `invalid_transaction`, 401, 409 `already_linked` |
| `POST /api/apple/notifications` | `appStoreNotification` | Apple signature | 200 `{ received: true }` | 400 `invalid_payload` |
| `GET /api/questions[?set=id]` | `getQuestions` | session or Apple transaction, both optional | 200 `{ access: 'full', sets: QuestionSet[] }` for a holder, else `{ access: 'sample', sets: PublicSet[] }` | 503 on a store error. Never the full sets by mistake. |
| `POST /api/account/delete` | `deleteAccount` | session | 200 `{ deleted: true }` | 401 |

Boundary rules (applied once, in `router.js` and `http.js`):

- Body limit 16 KB, 256 KB for the two webhooks. JSON object only. Unknown fields ignored. Emails trimmed, lowercased, at most 254 characters.
- State-changing routes are `POST` with `Content-Type: application/json`. A non-GET request that has an `Origin` header must have it equal to `SITE_URL`, else 403. Browsers always send `Origin` on POST. The app, Stripe and Apple send none.
- `getEntitlement` never returns 401. A bad or expired token reads as `signedIn: false` and the client drops it.
- No CORS headers. Same origin only.
- Every response: `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, JSON content type. Errors are `{ error: '<code>' }` with no detail. Codes, tokens and emails are never logged.
- `readEnv(env)` runs first on every request. It refuses to serve (500 `misconfigured`) when `STRIPE_SECRET_KEY` starts with `sk_live_` or `rk_live_` and the environment is not production. In a non-production environment `STRIPE_PRICE_ID` defaults to the test price from the contract. In production it is required.
- Flags at run time: when the environment is production and `EI_LAUNCH` is not `1`, every route returns 404.

Sign-in rules:

- Code: 6 digits from `Random` with no modulo bias. Stored as a keyed hash. Expires after 10 minutes.
- `requestCode` reads no account. A new email and a known email do the same work and get the same 200. Accounts are created on the first successful `verifyCode`.
- `verifyCode` counts the try before checking it, in one statement, so parallel guesses share five tries: `UPDATE login_codes SET attempts = attempts + 1 WHERE email_key = ? AND attempts < 5 AND expires_at > ? RETURNING code_hash`. Then a constant-time compare (against a fixed dummy when there is no row). Then `DELETE … RETURNING` uses the code up, so it works once. After 5 wrong tries the code is dead.
- Limits: `requestCode` 3 per email per 15 minutes, 10 per email per day, 10 per IP per 15 minutes. `verifyCode` 30 per IP per 15 minutes. `signup` 3 per email and 10 per IP per hour. `createCheckout` and `linkApplePurchase` 10 per account per hour. Question reads with Apple proof: 60 per purchase per hour, so a copied transaction serves about one reader.
- The IP comes from `CF-Connecting-IP`, bucketed (IPv6 cut to /64). It is only ever used inside a keyed hash for a rate-limit key.

Webhooks:

- `stripeWebhook`: read the raw body text, check `Stripe-Signature` with `stripeSignatureOk`, map the event with the pure `stripeDecision(event)`, then one batch: `INSERT OR IGNORE` the event receipt, and GRANT or REVOKE. 200 for every verified event. A store error gives 500 so Stripe retries.
  - `checkout.session.completed` with `mode: 'payment'`, `payment_status: 'paid'`, `metadata.app === 'extern-insider'`, a well-formed `client_reference_id` and a `payment_intent`: grant.
  - `charge.refunded` with `refunded === true`: revoke by `payment_intent`, reason `refund`.
  - `charge.dispute.created`: revoke by `payment_intent`, reason `dispute`. The money is taken back when the dispute opens.
  - Anything else: receipt stored as `ignore`.
- `appStoreNotification`: `verifyNotification(signedPayload)` (which also verifies the nested signed transaction), `appleDecision`, then one batch: the receipt by `notificationUUID`, and REVOKE for `REFUND` and `REVOKE` at `revocationDate ?? signedDate`.
- `linkApplePurchase`: one batch: GRANT to the signed-in account, REVOKE too if the transaction carries a `revocationDate`, then read the row. Another owner on the row gives 409 `already_linked`. Otherwise 200 `{ active }`.
- `createCheckout`: refuses with 409 when the account already has a pass. Sets `payment_method_types: ['card']`, so "completed" always means paid. Sends a Stripe idempotency key (account id plus a 10-minute window), so a double tap or a retry returns the same session. It writes no entitlement. The success page polls `getEntitlement` every 2 seconds for up to 30 seconds, because only the webhook writes the pass.

`AppleVerifier` (real adapter): splits the JWS, requires `alg: ES256` and a three-certificate `x5c`, checks the root equals the pinned Apple Root CA G3 (a test pins its SHA-256 fingerprint), verifies each certificate signature and validity dates with Web Crypto, verifies the JWS with the leaf key, then checks `bundleId`, `productId`, and `environment`. Tests build a throwaway certificate authority at test time and inject it as the trusted root. No key or certificate is committed.

---

## 9. Email list (CASL)

```sql
CREATE TABLE subscribers (
  email TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('pending','confirmed','unsubscribed')),
  confirm_token_hash TEXT, manage_token_hash TEXT,
  created_at TEXT NOT NULL, confirmed_at TEXT, unsubscribed_at TEXT
);
CREATE TABLE consent_records (
  id TEXT PRIMARY KEY, email TEXT NOT NULL,
  kind TEXT NOT NULL,                    -- 'email_roundup'
  text_version TEXT NOT NULL, text_shown TEXT NOT NULL,
  surface TEXT NOT NULL,                 -- 'web-home', 'web-mobile', 'web-pass-checkbox', 'ios-first-open', 'ios-priming', 'ios-alerts-off', 'ios-add-email-checkbox'
  granted_at TEXT NOT NULL, confirmed_at TEXT, withdrawn_at TEXT
);
```

- **Consent action.** Pressing the signup button is the consent. No checkbox on signup forms. The optional roundup checkboxes on the pass page and the add-email screen start empty and call the same `signup` handler, so there is one way to subscribe.
- **Double opt-in.** `signup` stores a `pending` subscriber and a consent record, and hands the `Mailer` a confirmation message. Nobody is `confirmed` until `confirmSignup` receives the token. The emailed link opens `/email/confirmed?t=…`, a static page whose script posts the token. A link scanner that only fetches the URL confirms nothing.
- **Consent record.** Time, the exact text and its version, the form used, and the address. No IP address is stored: the confirm click already proves control of the address, and the law does not ask for an IP. Rate limiting uses a hashed IP that expires with its window. See D-012.
- **Unsubscribe.** Every list email carries a link to `/email/unsubscribe?t=…` and the `List-Unsubscribe` and `List-Unsubscribe-Post` headers. `unsubscribe` works without sign-in and can be called twice.
- **Under every form:** the consent text, the sender, the postal address, the contact address and a Privacy Policy link, all from the contract.
- **Independence.** Buying never calls `signup`. Subscribing never touches entitlements. `deleteAccount` also marks the email `unsubscribed`.
- **Mailer port.** `Mailer.send({ to, template, data }) => Promise<void>`. Templates: `confirm-signup`, `sign-in-code`, `roundup`. Each has plain text and HTML with the footer. Only `FakeMailer` (an array in memory) exists. Nothing is sent.
- **Postal address.** `address.pending` is true. A `main` build with signup on fails with a message naming the missing street line.

---

## 10. Website

Still static HTML, CSS and ESM. No framework, no bundler, no new dependency.

### 10.1 Pages

| URL | File in `dist/` | Frame | Flag |
|---|---|---|---|
| `/` | `index.html` | 15, 19 | restyle unflagged. Signup form: `signup`. Pass card: `pass`. |
| `/p/{id}` | `p/{id}.html` | 16, 20 | page unflagged. Questions card: `questions`. |
| `/hospitals` | `hospitals.html` | (not drawn: "Which 16?") | unflagged |
| `/email` | `email.html` | 18 | `signup` |
| `/email/sent` | `email/sent.html` | 21 | `signup` |
| `/email/confirmed` | `email/confirmed.html` | 17 | `signup` |
| `/email/unsubscribe` | `email/unsubscribe.html` | (not drawn) | `signup` |
| `/questions` | `questions.html` | (not drawn: index) | `questions` |
| `/questions/{hospitalId}` | `questions/{hospitalId}.html` | 37, 43 | `questions` |
| `/practice?set={id}` | `practice.html` | 41 | `questions` |
| `/pass` | `pass.html` | 38 | `pass` |
| `/pass/active` | `pass/active.html` | 40 | `pass` |
| `/sign-in` | `sign-in.html` | 42 | `pass` |
| `/privacy`, `/terms` | `privacy.html`, `terms.html` | (drafts) | any flag on |
| Stripe's page | not ours | 39 | redirect only |

Existing pages (`/what-is-a-clinical-extern-ontario`, `/guides`, `/guides/*`, `404`) get the shared header and footer and the new tokens. Their content does not change.

### 10.2 Structure

- `scripts/site-pages.mjs` gains `layout({ title, description, nav, body, scripts, flags })`, `header()` and `footer()`. Every generated page goes through `layout`. The two hand-written pages keep their bodies and take the header and footer by placeholder replacement, the way the home page already takes its results.
- The v3.1 tables on the home page are rendered at build time from the feed and re-rendered by `home.js` from the fetched feed with the reader's date. Both call the same row renderer, exported from one module, so the markup cannot differ.
- The mock-up's desktop frames are 1280 CSS px wide, drawn at 75%. The site is built at that width and must also hold at 980 px and 393 px with no horizontal scroll.
- The "Your criteria" matcher on the current home page is not in v3.1. It leaves the page. `eligibility()` and its tests stay in `logic.js`. The posting page shows the listed requirements as "Open to". See D-013.

### 10.3 Behaviour and CSP

- Signup: a `<form>` whose submit handler calls `fetch('/api/signup')` and prevents the native submit. Same-origin fetch passes `connect-src 'self'`.
- Checkout: `fetch('/api/checkout')` returns a URL, then `location.assign(url)`. A navigation is not a form post. No Stripe.js.
- Session-aware parts (the "Sign in" link, the unlocked practice set) ask `GET /api/entitlement`.
- No inline scripts, no inline styles, no third-party scripts.
- **CSP change: none planned.** `tests/csp.test.mjs` pins the full string.
- Analytics: the six pass events are added to the `ALLOWED` list in `assets/analytics.js`. They carry `from` and nothing personal.

### 10.4 Leak scan

The scan stays. One change: before scanning, the build removes exact occurrences of `brand.contactEmail` and `email.placeholder` from the text it scans. Any other address still fails the build. A test proves both halves.

---

## 11. iOS app

SwiftUI, iPhone only, portrait, iOS 17.0 minimum, Swift 6, no packages. The project file copies the shape of ELP Ready's (objectVersion 77, synchronized folder groups, files outside the synced folders listed by hand). It adds a UI test target.

### 11.1 Logic types (all `nonisolated`, `Sendable`, unit tested)

```swift
enum PostingType: String, Decodable { case vacancy, talentPool = "talent_pool", unstated }
enum PostingStatus: String, Decodable { case open, unconfirmed, closed }
enum CheckMethod: String, Decodable { case manual, auto }
struct FeedDate: Decodable, Equatable { let day: String; let time: String? }   // parses a date or a datetime

struct Hospital: Decodable, Identifiable { let id, name, shortName, initials: String; let city: String?
  let lastChecked: FeedDate; let checkMethod: CheckMethod; let freshUntil: FeedDate }
struct Posting: Decodable, Identifiable { let id, hospitalId, title: String; let unit, location: String?
  let type: PostingType; let status: PostingStatus; let closesOn: String?; let closesAt: String?
  let firstSeen: String?; let lastChecked: FeedDate; let applyURL: URL?; let applyHost: String?
  let sourceURL: URL; let openTo: String?; let note: String?; /* … */ }
struct Feed: Decodable { let generatedAt: String; let staleAfterDays: Int; let hospitals: [Hospital]; let postings: [Posting] }

struct DisplayState: Equatable { let status: PostingStatus; let stale: Bool; let daysLeft: Int?; let showTimeNotStated: Bool }
enum FeedRules { static func displayState(_ p: Posting, hospital: Hospital, today: String, staleAfterDays: Int) -> DisplayState }

enum FreeSample { static func count(_ n: Int) -> Int; static func isShowable(_ n: Int) -> Bool }

enum QuestionScope: Equatable { case posting(id: String), hospital }
struct Question: Decodable, Identifiable { let id: String; let category: Category; let format: Format; let prompt: String; let from: SourceRef }
struct LockedSummary: Decodable, Equatable { let category: Category; let count: Int }
struct PublicSet: Decodable, Identifiable { /* total, free, locked, sources, generatedOn, scope */ }
struct QuestionSet: Decodable, Identifiable { /* full set, only ever decoded from the server */ }

enum PassSource: Equatable, Sendable { case apple, web }
enum PassState: Equatable, Sendable {
  case unknown, loading, unavailable, notPurchased, pending
  case active(PassSource)          // no active state without a source
  case refunded
}
enum StoreState: Equatable, Sendable { case loading, unavailable, ready(owned: Bool, revoked: Bool), pending }
enum ServerState: Equatable, Sendable { case signedOut, unknown, noPass, active, refunded }
enum Entitlement {
  static func passState(store: StoreState, server: ServerState) -> PassState   // pure reducer, fixture-tested
}
```

Reducer rules: the pass is active when StoreKit owns it (`active(.apple)`) or the signed-in account has it (`active(.web)`). Apple wins when both are true. `refunded` only when a source reports a refund and no source is active. The view never reads two booleans.

### 11.2 Services (protocols, so tests inject fakes)

```swift
@MainActor protocol PassPurchasing: AnyObject, Observable {
  var state: StoreState { get }
  var displayPrice: String? { get }              // StoreKit's product.displayPrice. nil until loaded.
  var signedTransaction: String? { get }         // JWS of the current entitlement, for the server
  func start()                                   // loads the product, listens to Transaction.updates
  func reload() async                            // "Try again"
  func buy() async -> BuyOutcome                 // .purchased, .pending, .cancelled, .failed
  func restore() async -> RestoreOutcome         // .found, .none
}
```

- `StoreKitPassStore`: `Product.products(for:)`, `purchase()` with `.success(.verified)`, `.pending`, `.userCancelled`, `transaction.finish()`, entitlement from `Transaction.currentEntitlements` with `revocationDate == nil`, a `Transaction.updates` listener, restore through `AppStore.sync()`.
- `FakePassStore`: deterministic. Chosen by `-EIStore loading|unavailable|pending|notPurchased|purchased|restoreNone|restoreFound|refunded`.
- The Buy button is hidden until `displayPrice` is non-nil. The price is never a literal.
- `AccountClient` (protocol `AccountServing`): `requestCode`, `verifyCode`, `linkApplePurchase`, `entitlement`, `deleteAccount`, `signup`. Token in the Keychain (`kSecClassGenericPassword`, this-device-only).
- `FeedClient`: URLSession, ETag, disk cache, bundled fallback. `QuestionsClient`: public index plus full sets with the session token or the Apple transaction header.
- `PushAuthorizing`: wraps `UNUserNotificationCenter`. The priming screen appears once, after the first save, never on first launch. The day-before closing reminder is a local notification. Remote "new posting" push is not built (O-014).
- `Analytics`: a no-op port with the six pass events.

### 11.3 Screens and routes

One `Route` enum covers every screen. `DemoLaunch` (DEBUG only) maps launch arguments to a starting route and injected fakes so each of the 29 app frames opens directly:

```
-EIScreen <frame id without "screen-">     e.g. paywall-pending, home-stale, questions-locked
-EIStore  <state>                          fake store state
-EIFeed   v31|empty|stale|offline          fixture feed (v31 mirrors the mock-ups)
-EINow    2026-12-02T09:41:00-05:00        fixed clock
-EIPush   undetermined|allowed|denied|off
-EIAccount none|signedIn|signedInNoPass|linked|linkedElsewhere
```

Rules the UI holds: one yellow primary button per screen. The pass screen is a pushed screen, never a sheet, and never the first screen. No price outside the pass screen. No link, button or text that leads to the web checkout. Tap targets at least 44 pt. Dynamic Type supported. The refund sentence and practice label come from the contract.

### 11.4 Identifiers and signing

Team `2FA6733X3D`. Bundle id `io.github.rajanchavada.externinsider` (tests `.tests`, UI tests `.uitests`). `CODE_SIGN_STYLE = Automatic`. Builds target the simulator only, with `CODE_SIGNING_ALLOWED=NO` if signing complains. `Products.storekit` mirrors the product (CAD 9.99, non-consumable, "Extern Insider Pass", storefront CAN) and is referenced by the scheme's Run and Test actions.

---

## 12. State ownership

| State | Single owner | Readers |
|---|---|---|
| Hospital and posting facts | `data/hospitals.json` | build |
| A posting's status as of the build day | `status()` in `assets/logic.js` | `buildFeed` |
| A posting's state today | `displayState` (JS) and its fixture-pinned Swift port | home, posting page, app |
| Copy, price, ids, tokens, limits | `shared/contract.json` | build, server, app |
| Whether a set is public | the set file's `status` and `sample` plus the build mode | build |
| How many questions are free | `freeCount` | validator, `publicView`, app clamp |
| Locked question text | server `Store` | `getQuestions` only |
| Who has the pass | `entitlements` table through `hasPass` | `getEntitlement`, `getQuestions`, `createCheckout` |
| Whether Apple thinks this device owns the pass | StoreKit, through `PassPurchasing` | `Entitlement.passState` |
| What the pass screen shows | `PassState` from the reducer | SwiftUI views |
| Sign-in | `sessions` table | router |
| Email consent | `subscribers` and `consent_records` | `signup`, `confirmSignup`, `unsubscribe` |
| Which features a build contains | `resolveBuild()` in `scripts/flags.mjs` | `build-dist.mjs` and nothing else |
| Which features the API serves | `readEnv()` in `server/env.js` | router |
| Saved postings, tracker stages, alert choices | `SavedStore` on the device | app views |

---

## 13. Sequence diagrams

### 13.1 Buy in the app, then add an email

```mermaid
sequenceDiagram
  participant U as Student
  participant A as iOS app
  participant SK as StoreKit
  participant S as Server
  U->>A: Buy the pass
  A->>SK: product.purchase()
  SK-->>A: success(verified transaction)
  A->>SK: transaction.finish()
  A->>A: PassState = active(apple)
  A->>S: GET /api/questions (X-EI-Apple-Transaction: JWS)
  S->>S: verify JWS, check no revoked row for this purchase (no write)
  S-->>A: full sets
  U->>A: Add email
  A->>S: POST /api/auth/request-code
  S-->>U: 6-digit code (Mailer)
  A->>S: POST /api/auth/verify-code
  S-->>A: session token
  A->>S: POST /api/apple/link (JWS)
  S->>S: link row to account if unowned
  S-->>A: { active: true } or 409 already_linked
```

### 13.2 Buy on the web, then sign in on the app

```mermaid
sequenceDiagram
  participant U as Student
  participant W as Website
  participant S as Server
  participant ST as Stripe
  participant A as iOS app
  U->>W: email on /pass, Buy
  W->>S: request-code, then verify-code
  S-->>W: session cookie
  W->>S: POST /api/checkout
  S->>ST: create Checkout Session (client_reference_id = account id)
  S-->>W: { url }
  W->>ST: location.assign(url)
  U->>ST: pays
  ST->>S: checkout.session.completed (signed)
  S->>S: verify signature, grant upsert, record event id
  ST-->>W: redirect to /pass/active
  W->>S: GET /api/entitlement (polls briefly)
  S-->>W: hasPass true
  U->>A: Already bought on the web? Sign in
  A->>S: request-code, verify-code
  S-->>A: token, hasPass true
  A->>A: PassState = active(web)
```

### 13.3 Refund on either platform

```mermaid
sequenceDiagram
  participant AP as Apple
  participant ST as Stripe
  participant S as Server
  participant A as iOS app
  participant W as Website
  alt Apple refund
    AP->>S: notification REFUND (signed)
    S->>S: verify, dedupe by notificationUUID, revoke upsert by originalTransactionId
    AP-->>A: Transaction.updates (revocationDate set)
  else Stripe refund
    ST->>S: charge.refunded (refunded: true)
    S->>S: verify, dedupe by event id, revoke upsert by payment intent
  end
  A->>S: GET /api/entitlement
  S-->>A: hasPass false, refunded true
  A->>A: PassState = refunded, questions lock again
  W->>S: GET /api/questions?set={id}
  S-->>W: access: sample
```

### 13.4 Email signup

```mermaid
sequenceDiagram
  participant U as Student
  participant W as Website or app
  participant S as Server
  participant M as Mailer (fake)
  U->>W: types address, presses the signup button
  W->>S: POST /api/signup { email, surface, consentVersion }
  S->>S: store pending subscriber + consent record
  S->>M: confirm-signup message
  S-->>W: 200 (same reply for every address)
  U->>W: opens the emailed link /email/confirmed?t=…
  W->>S: POST /api/signup/confirm { token }
  S->>S: status = confirmed, consent.confirmed_at
  S-->>W: 200
```

---

## 14. Flags, build modes, CSP

`scripts/flags.mjs`:

```js
/** @returns {{ mode: 'main'|'preview', flags: { pass: boolean, questions: boolean, signup: boolean } }} */
export function resolveBuild(env, argv)
```

- `mode` is `preview` when Cloudflare builds a non-`main` branch (`CF_PAGES=1` and `CF_PAGES_BRANCH !== 'main'`, the rule the build already uses) or when `--preview` is passed. Everything else is `main`, including a plain local build. Unknown means `main`, so the safe case is the default.
- Flags are all on in `preview`. In `main` they are all off unless `EI_LAUNCH=1`.
- The restyle and the feed are not flagged.
- `build-dist.mjs` calls `resolveBuild` once and passes `flags` to the renderers. No renderer reads the environment.

Build checks, each with a message that names the fix:

| Check | Fails when |
|---|---|
| Postal address | `mode === 'main'`, `flags.signup` and `address.pending` |
| Legal drafts | `mode === 'main'`, any flag on and `legal.draft` |
| Sample content | `mode === 'main'` and any included question set has `sample: true` |
| Tokens | a CSS custom property in `styles.css` differs from the contract |
| Locked text | any locked prompt appears in any `dist/` file |
| Existing checks | unchanged: allow-list, leak scan, `JobPosting`, JSON-LD parse, stale data |

Server side: `readEnv` derives the environment from `EI_ENV` (`production` or `preview`), falling back to `CF_PAGES_BRANCH`. It applies the live-key guard and the launch flag from section 8.

**CSP.** No change. The pinned string is:

```
default-src 'self'; script-src 'self' https://cloud.umami.is; connect-src 'self' https://gateway.umami.is https://cloud.umami.is; img-src 'self' data:; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
```

`_headers` does not apply to Pages Functions responses, so the router sets its own headers.

---

## 15. Test plan

Behaviour, not internals. Each line is a test that fails if the rule breaks.

**Free sample and questions** (`tests/questions.test.mjs`, `FreeSampleTests.swift`)
- For every n from 0 to 200: `freeCount(n)` is fewer than half of n, at most 5, and matches `shared/fixtures/free-sample.json`. n = 3, 6, 9, 12 give 1, 2, 4, 5.
- Sets with n < 3 are absent from the index and from every page.
- Free plus locked equals n for every set.
- No locked prompt in any built HTML or JSON file, and none in a `getQuestions` reply without a pass. With a pass the reply contains all n.
- A set with the wrong number of `free` flags fails validation.

**Entitlement** (`tests/server-entitlement.test.mjs`, `server-stripe`, `server-apple`)
- Every order and repetition of a grant and a revoke, run through the real SQL, ends in one identical row.
- Apple only, Stripe only, both. Refund one of two: pass stays. Refund the only one: pass off on web and app replies.
- Replayed Stripe event and replayed Apple notification: one effect. A replayed "paid" after a refund does not turn the pass on.
- `charge.refunded` before `checkout.session.completed`: pass ends off.
- Apple `REFUND` before link, then link with an old transaction: `{ active: false }`. An app with no account that replays that transaction gets the sample view.
- Second account links the same Apple purchase: 409. After the first account is deleted: 200.
- Delete an account that bought on the web, then a refund arrives: no error, row revoked. Sign in again with the same email before any refund: pass is back.
- Partial refund: no change. Bad signature: 400 and no change. Wrong `metadata.app`: no change. `REFUND_REVERSED`: stored, no change.
- Live-key guard: a `sk_live_` key in a preview environment gives 500 on every route.

**Auth** (`tests/server-auth.test.mjs`)
- Expired code fails. A used code fails the second time. Five wrong attempts lock the code, and the right code then fails. Rate limit returns 429. Replies for known and unknown emails are identical. Cookie has `HttpOnly`, `Secure`, `SameSite=Lax`. A cookie request with a foreign `Origin` is refused. The `FakeMailer` message contains the code and no log line does.

**CASL** (`tests/server-signup.test.mjs`, `tests/pages.test.mjs`, `tests/flags.test.mjs`)
- No signup form has a checkbox. The roundup checkboxes are unchecked in the HTML.
- A new signup is `pending`. Only the token confirms it. The consent record holds time, text, version and surface, and no IP.
- Unsubscribe works without a session and twice in a row.
- Buying creates no subscriber. Subscribing creates no entitlement.
- Every signup form is followed by sender, purpose, unsubscribe, contact and postal address.
- A `main` build with `EI_LAUNCH=1` fails while the postal address is pending, and the message names the street line.

**Honesty lint** (`tests/honesty.test.mjs`, `HonestyTests.swift`), over every built page (preview build) and every Swift string literal
- None of: "Season Pass", subscription offers, "per month", "renews" outside the approved negations, countdowns, "students bought", "people bought", testimonials, "reviewed", "verified", "official questions", "get you the job", "apply for you" outside the approved negation.
- No talent pool row contains "vacancy", "open position" or "opening" as its label.
- Every open posting with a date and no time shows "Time not stated". Every posting shows a last-checked stamp.
- Every questions page has the practice label and a "Sourced from" line.
- The refund sentence on the pass page, the pass-active page and the app pass screen equals the contract constant. The Swift sources contain no copy of it.
- The app has no string with "stripe", "checkout", "/pass" or a web payment link.

**Build** (`tests/flags.test.mjs`, `tests/csp.test.mjs`, existing tests)
- A `main` build without `EI_LAUNCH` has no pass, questions, sign-in or email pages, no signup form, no pass card and no link to any of them.
- A preview build has all of them. A `main` build never contains sample sets.
- The CSP equals the pinned string. Every new file is allow-listed. The leak scan passes with the contact address and still fails with another address.
- The 68 existing tests still pass.

**Feed** (`tests/feed.test.mjs`, `FeedRulesTests.swift`)
- The equivalence property from 5.3. A `typical_window` entry has no date. A talent pool is `talent_pool`. No `JobPosting` in the feed. Committed generated files are current.

**Store** (`tests/server-store.test.mjs`): the migration applies to an empty `node:sqlite` database. `batch` is all-or-nothing. The D1 adapter passes the same checks through a D1-shaped wrapper over `node:sqlite`. Every server test is skipped with a visible message if `node:sqlite` cannot be imported (Node older than 22.13).

**iOS** (`xcodebuild test`, iPhone 16 simulator)
- Unit: free sample, feed rules, pass-state reducer, contract decode, honesty, no web checkout link.
- UI: each frame opens by launch argument and shows its required strings. Buy, restore found, restore none, pending, cancelled, unavailable and refunded run through the fake store. Priming appears after the first save and not on first launch.

---

## 16. Work plan

One feature, one owner (me). Units end in a check and a commit.

```mermaid
graph TD
  U1[U1 shared contract, rules, feed, flags, sample sets] --> U2[U2 website pages]
  U1 --> U3[U3 server handlers]
  U1 --> U4[U4 iOS project, logic, services, components]
  U4 --> U5[U5 iOS tracker screens 01-14]
  U4 --> U6[U6 iOS questions, pass, account screens 22-36]
  U2 --> U7[U7 rule tests across web and iOS, docs]
  U3 --> U7
  U5 --> U7
  U6 --> U7
  U7 --> V[Phase 3 verification]
```

| Unit | May touch | Check |
|---|---|---|
| U1 | `shared/**`, `content/questions/**`, `assets/logic.js`, `assets/rules.js`, `scripts/{flags,gen-shared,questions,build-dist}.mjs`, `tests/{contract,feed,questions,flags,csp}.test.mjs` | `npm test`, preview build |
| U2 | `index.html`, `404.html`, the explainer, `assets/*.js` except `logic.js` and `rules.js`, `assets/styles.css`, `scripts/{site-pages,pass-pages,build-dist}.mjs`, `tests/{pages,honesty}.test.mjs`, `tests/guides.test.mjs` | `npm test`, preview and main builds |
| U3 | `server/**`, `functions/**`, `scripts/{dev-server,seed-questions}.mjs`, `tests/server-*.test.mjs`, `tests/helpers/**`, `.dev.vars.example` | `npm test` |
| U4 | `ios/**` | `xcodebuild build` and unit tests |
| U5 | `ios/ExternInsider/UI/{Home,Posting,Alerts,Saved}/**`, its UI tests | `xcodebuild test` |
| U6 | `ios/ExternInsider/UI/{Questions,Pass,Settings}/**`, its UI tests | `xcodebuild test` |
| U7 | docs, cross-platform tests | everything |

Throughput checkpoint (feature playbook):

- **Blocking first steps.** U1. Every other unit reads the contract, the rules and the feed. U4 blocks U5 and U6.
- **Independent workstreams.** U2, U3 and U4 run in parallel after U1. They touch different folders and different test files. `scripts/build-dist.mjs` is written by U1 and then only by U2.
- **Shared mutable state.** One git index in one worktree. Workers commit with explicit paths and never `git add -A`. Each worker runs only its own test files while it works and the full suite before it commits. iOS workers use their own simulator and their own `-derivedDataPath`. U5 and U6 run one after the other if the first leaves the build broken for the second.
- **Smallest safe decomposition.** Six implementer runs. Fewer would overflow one agent's context on the iOS screens. More would put two writers on `build-dist.mjs` or the project file.

Verification after the build follows section 6 of the run brief: golden images first (already captured, 43 frames), then one build shared by all iOS workers, then the swarm.

---

## 17. Decisions

Full entries are in `decisions.md`. Summary:

| Id | Decision |
|---|---|
| D-005 | Cloudflare Pages Functions + D1, not Supabase. The site is already on Pages, the earlier pipeline design chose D1, and the code-based sign-in is small enough to own. |
| D-006 | A plain local build counts as `main`. Preview needs Cloudflare's branch variable or `--preview`. |
| D-007 | `fresh_until` is the last check plus 2 days in v1, the same age the release gate already uses for open entries. |
| D-008 | Feed dates stay dates. No invented times. |
| D-009 | Which questions are free is a flag on each question. The count is fixed by the rule and enforced by the validator. |
| D-010 | Entitlement service: arena result (section 7). |
| D-011 | Web checkout needs a signed-in account. A code step sits between the pass page and Stripe. |
| D-012 | No IP address in the consent record. |
| D-013 | The "Your criteria" matcher leaves the home page because v3.1 does not draw it. The logic and tests stay. |
| D-014 | Leak scan: exact-match exception for the contact address and the input placeholder. |
| D-015 | Pixel thresholds for visual checks, set before the first comparison. |
| D-016 | Desktop frames are compared at a 1280 px viewport, not 980. The mock-up draws 1280 at 75%. |
| D-017 | iOS 17.0 minimum. |
| D-018 | Apple verification without a library. No OCSP. Sandbox accepted on production. |
| D-019 | Superseded by D-021. |
| D-020 | A `main` launch build fails while the legal pages are drafts. |
| D-021 | `revoked_at` is write-once. `REFUND_REVERSED` and a won dispute are stored and change nothing. |
| D-022 | The `Store` port is SQL. Tests run the real statements on `node:sqlite`. |
| D-023 | The account id is a keyed hash of the email, so a web purchase survives account deletion. |
