# Content review: practice sets and interview guide (2026-12-03)

What was reviewed: the 7 general practice sets in `content/questions/general/` and the guide in `content/pass/interview-guide.json`.

How: a separate Claude session, read-only. Command:

```
claude -p "<review prompt>" --allowedTools Read Grep Glob --disallowedTools Bash Edit Write WebFetch WebSearch Agent
```

No `--dangerously-skip-permissions`. The reviewer could only read files. It checked clinical accuracy, scope of practice, tone and the honesty rules.

## Result

No must-fix findings. 7 should-fix and 5 nits. All 12 were accepted and fixed (table at the end).

After the fixes: `node scripts/check-data.mjs` exit 0, `npm test` 275 pass / 0 fail, the content self-check passes, guide 1,878 words.

## The review, as written

**Overall verdict:** The content is safe and close to ready. I found no must-fix items. No tip tells an extern to act outside their role, and the content names no hospital. It also has no statistics, quotes, dates, seasons or claims about chances, and the guide clearly says it is independent. There are seven should-fix items:
- One tip on sudden shortness of breath makes getting the RN depend on whether you feel worried.
- One free hand hygiene question is unclear about when to clean your hands.
- Two places say medication is outside the extern role as a fact for every hospital, and no listed source supports it.
- One tip uses "trained for" as the test for what you may do, which is weaker than the rest of the content.
- One guide line suggests a pattern across real extern interviews.
- One source note names a CNO standard that the linked page does not show directly.

The rest are wording nits. Canadian spelling is correct everywhere, and there are no em or en dashes.

| # | Severity | File | Location | Quote | Problem | Suggested fix |
|---|---|---|---|---|---|---|
| 1 | should-fix | content/questions/general/general-patient-safety-sbar.json | general-patient-safety-sbar / q3, tip 1 | "If you are worried, use the call bell to bring the RN to you" | Sudden shortness of breath is a sudden change. "If you are worried" makes getting the RN conditional. That clashes with q4, which says to call for help right away for a sudden change. | "This is a sudden change. Use the call bell to bring the RN now, and stay with the patient. If they look very unwell, use the hospital's emergency process." |
| 2 | should-fix | content/questions/general/general-infection-prevention.json | general-infection-prevention / q1, tip 2 (a free question) | "including when you leave with the tray" | The timing is unclear. A reader could clean their hands while still holding the used tray, then touch it again. The tray is part of the patient environment, so the 4th Moment comes after the last contact with it. | "Clean them again after you set the used tray down, before you touch anything else." |
| 3 | should-fix | content/questions/general/general-patient-safety-sbar.json | general-patient-safety-sbar / q6, tip 1 | "Medications are not part of an extern's role." | States a duty set by each hospital as a fact for every hospital. The cited source (the extern guide page) says nothing about medications. | "Do not hand the patient any medication, including their own. Decisions about medications belong to the RN under hospital policy." |
| 4 | should-fix | content/pass/interview-guide.json | scenario-and-safety, block 6 | "That includes giving medication, explaining test results" | Presents giving medication as outside the extern role at every hospital. The guide cites no source for that. | "That includes explaining test results, handing a patient any medication without the RN, or doing a skill the extern job description does not include." |
| 5 | should-fix | content/questions/general/general-behavioural-star.json | general-behavioural-star / q8, tip 3 | "never means doing tasks you were not trained for" | Being trained, for example on placement, does not mean the extern role allows the task. Other tips get this right: extern-role q2 says "Your extern role may allow less", and q8 says "trained for and allowed to do in this role". | "Good care never means doing tasks outside your role, even ones you learned on placement." |
| 6 | should-fix | content/pass/interview-guide.json | common-questions, block 1 | "Extern interviews tend to draw on the same kinds of questions." | Claims a pattern across real extern interviews with no source. It reads as insider knowledge. | "The practice sets in Extern Insider are grouped into the types below." |
| 7 | should-fix | content/questions/general/general-communication-teamwork.json | general-communication-teamwork / q1, `from.note` | "the CNO's practice standard on conflict prevention and management" | Names a specific CNO standard, but the listed source is only CNO's Standards & Guidelines index page. If the standard is not listed there now, the source does not support the note. | Check that the standard appears on the listed page and link to it directly. Otherwise cite `cno-code` ("the CNO Code of Conduct (working respectfully with the health care team)"). |
| 8 | nit | content/pass/interview-guide.json | how-interviews-run, heading and list | "How extern interviews often run" / "Panels often end" | "Often" claims to know how often hospitals do things, with no source. The intro disclaimer helps but does not remove the claim. | Heading: "What an interview can look like". Use "may" instead of "often" in the list. |
| 9 | nit | content/pass/interview-guide.json | prepare, block 1; scenario-and-safety, block 1 | "A panel wants to see three things" / "The panel wants to see that" | States as fact what every panel wants. | "Aim to show three things:" and "Aim to show that you would keep the patient safe…" |
| 10 | nit | content/questions/general/general-infection-prevention.json | general-infection-prevention / q1, tips 3 to 5 | "Use alcohol-based hand rub or soap and running water" / "After: body fluid exposure risk" | Public Health Ontario teaches hand rub as the preferred choice unless hands are visibly soiled, but the tip treats both methods as equal. Tips 3 and 4 also read as fragments. | "The 4 Moments are: before touching the patient or their environment, before an aseptic procedure, after a body fluid exposure risk, and after touching the patient or their environment." Then: "Alcohol-based hand rub is the preferred choice. Use soap and running water when your hands are visibly soiled." |
| 11 | nit | content/questions/general/general-extern-role.json | general-extern-role / q5, prompt | "You take a patient's vital signs as part of your role" | Reads as if vital signs are always an extern duty. This varies by hospital. The last tip already allows for that. | "Imagine your role includes taking vital signs. A patient's readings look very different from earlier in the shift. What do you do?" |
| 12 | nit | content/questions/general/*.json (6 of the 7 sets) | `cno-code` source and notes, e.g. extern-role q3, behavioural q7 | "(working within your knowledge and skill)", "(referring needs that are outside your scope)" | The CNO Code is for nurses, not externs or students. Without a note saying so, a reader may think it sets an extern's scope. The contract's `noAnswerKey` line covers part of this. | Add one line where sources are shown: "The CNO Code is written for nurses. We use it as a general guide to professional behaviour. Your hospital sets an extern's duties." |

**By area**
- **Clinical accuracy:** Findings 1, 2 and 10. The rest checks out: the point-of-care risk assessment, additional precautions on top of routine practices, the N95 fit-test rule, removing PPE in the order the hospital teaches, not moving a fallen patient, not using restraints, PHIPA-style privacy, and staying home when sick.
- **Scope of practice:** Findings 3, 4, 5 and 11. Every scenario keeps the extern with the patient and has them call for help and tell the RN, charge nurse or preceptor.
- **Tone:** No em or en dashes and no US spellings in any of the 8 files. "Practise" and "practice", "judgement", "behavioural" and "neighbour" are used correctly. The only wording issue is the fragments in finding 10.
- **Honesty:** Findings 6, 7, 8, 9 and 12. The content names no hospital and has no statistics, quotes, "past candidates", dates, seasons or claims about chances. It also never says a hospital endorses it.

## What we changed

| # | Decision | Change |
|---|---|---|
| 1 | Accepted | sbar q3: "This is a sudden change. Use the call bell to bring the RN now, and stay with the patient. If they look very unwell, use the hospital's emergency process." |
| 2 | Accepted | infection q1: "Clean them again after you set the used tray down, before you touch anything else." |
| 3 | Accepted | sbar q6: "Do not hand the patient any medication, including their own. Decisions about medications belong to the RN under hospital policy." |
| 4 | Accepted | guide, scenario-and-safety: "...explaining test results, handing a patient any medication without the RN, or doing a skill the extern job description does not include." |
| 5 | Accepted | STAR q8: "Good care never means doing tasks outside your role, even ones you learned on placement." |
| 6 | Accepted | guide, common-questions: "The practice sets in Extern Insider are grouped into the types below." |
| 7 | Accepted | communication q1 now cites the CNO Code of Conduct ("working respectfully with the health care team"). The unused standards index source was dropped from that set. |
| 8 | Accepted | guide heading is now "What an interview can look like". "often" became "may" in the list. |
| 9 | Accepted | guide: "Aim to show three things:" and "Aim to show that you would keep the patient safe..." |
| 10 | Accepted | infection q1: the 4 Moments as two full sentences (two befores, two afters), and "Alcohol-based hand rub is the preferred choice. Use soap and running water when your hands are visibly soiled." |
| 11 | Accepted | extern-role q5: "Imagine your role includes taking vital signs. A patient's readings look very different from earlier in the shift. What do you do?" |
| 12 | Accepted | guide, "A note on these materials": "Some questions point to the College of Nurses of Ontario Code of Conduct. The Code is written for nurses. We use it as a general guide to professional behaviour. Your hospital sets an extern's duties." |
