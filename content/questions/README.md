# Practice question sets

Each `.json` file in this folder is one set of practice questions for a hospital, for one posting, or for every posting (`general/`).

These are practice questions that Extern Insider writes from public pages. They are not a hospital's own interview questions. No hospital has seen or approved anything in this folder, and nothing here comes from hospital staff or past interviews. There is no answer key.

## What is in a set

```jsonc
{
  "id": "sunnybrook-medicine",          // lowercase letters, digits and dashes
  "scope": "posting",                   // "posting", "hospital" or "general"
  "hospitalId": "sunnybrook-health-sciences-centre",   // the hospital id the postings feed uses. Not on a general set
  "postingId": "sunnybrook",            // only on a posting set: the posting id the feed uses
  "title": "Clinical Extern, Medicine",
  "generatedOn": "2026-12-01",          // the day the set was written
  "status": "draft",                    // "draft" or "published"
  "sample": true,                       // only on sample sets, see below
  "sources": [ /* source records */ ],
  "questions": [ /* questions */ ]
}
```

A question:

```jsonc
{
  "id": "q1",
  "category": "behavioural",            // behavioural, clinical_scenario, prioritization or motivation
  "format": "star",                     // star, scenario, prioritization or open
  "prompt": "Tell us about a time you noticed a change in a patient. What did you do first?",
  "tips": ["Pick one clear example from a placement."],   // optional: what a strong answer covers
  "from": { "source": "posting", "note": "a requirement in the hospital's posting" },
  "free": true
}
```

## What a source record is

A source record is one public page that someone read before writing the set. Every question points at one source record by its `id`, and adds a short note that is shown after "Sourced from:".

```jsonc
{
  "id": "posting",                      // unique inside the set
  "url": "https://...",                 // must be https
  "title": "The page's title",
  "fetched_on": "2026-12-01",           // the day the page was read
  "label": "the posting on sunnybrook.ca"   // the words shown in the "Sourced from" list
}
```

Only use pages anyone can open: the hospital's posting, its values page, its careers page, a public standard for nurses, and common interview formats such as STAR. Do not copy questions from other websites or forums. Do not use anything a hospital employee or a past candidate told you.

## The free sample

Every question says `"free": true` or `"free": false`. The author picks which questions are free. The number is fixed by a rule:

- A set of n questions has `min(5, floor((n - 1) / 2))` free questions. So 12 gives 5, 9 gives 4, 6 gives 2 and 3 gives 1.
- A set with fewer than 3 questions has no free sample and is not shown anywhere.

A set with the wrong number of free questions fails the check and the build stops.

Locked questions never go into the website's files. The public only sees the free questions, plus a count of locked questions in each category. On the web the full set is only sent by the server, and only to someone with a pass.

The iPhone app also carries every published set in full, with the interview guide (`content/pass/interview-guide.json`), in `pass-content.json`. It opens them only when the App Store purchase is active, so a purchase works with no server.

## How a set is made

1. Read the public pages and save a list of them as source records in a JSON file.
2. Run `node scripts/generate-questions.mjs sources.json --out drafts/my-set.json`. It writes a draft with the source records filled in and an empty question list. It does not go online and it does not write any questions.
3. A person writes the questions, picks the free ones and checks every prompt against its source.
4. Move the file into this folder. It still says `"status": "draft"`, so no build shows it.
5. When the set is ready, change the status to `"published"`.

`npm test` checks every file in this folder. `node scripts/gen-shared.mjs` then updates `shared/generated/questions-index.json`, which holds the public view of the published sets.

## What ships

- `"status": "published"` sets go into every build that has the questions feature on.
- `"status": "draft"` sets go nowhere.
- Sets in `sample/` are made-up examples that match the design mock-ups. They say `"sample": true`, their source links are placeholders, and they stay drafts. They show only in preview builds, with a SAMPLE tag on every question. A build of `main` never includes them.

## Wording rules

Never write that a question is the hospital's own, or that a hospital or a nurse has checked it. Call them practice questions. Do not promise an interview or a job.
