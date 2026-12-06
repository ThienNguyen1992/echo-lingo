# Metrics and quality reviews

Numbers the specs promise that automated tests cannot check alone. Automated tests run with the
fake AI partner (`LLM_PROVIDER=fake`); the reviews here use the real model and are done by hand,
then recorded in this file.

## Feature 003 — reply quality (SC-004, SC-005, SC-006)

Instructions bundle under review: `free@2` (persona, levels, correction, length, safety, free
talk; `apps/conversation-svc/prompts/`). Review again whenever `PROMPT_VERSION` changes.

### How to run the review

1. Set `LLM_PROVIDER=gemini`, `GEMINI_API_KEY` and `LLM_MODEL_CHAT` in `.env`, then start the app
   (`npm run dev:local`).
2. In **Settings**, set your level to **A2**. Start a new Free talk and send each message below in
   order, one per turn (E01–E10, then L01–L10). Copy each reply into the A2 column.
3. Set your level to **C1**, start a new Free talk, send the same 20 messages, and fill the C1
   column.
4. Fill the check columns and the summary. That gives 40 replies: 20 for SC-004 per level, and
   E01–E10 at both levels = 20 replies with one error each for SC-005.

### Scripted learner messages

**E — one clear error each (SC-005).** The expected form is what a recast should contain.

| ID | Learner message | Error | Expected form in the reply |
| --- | --- | --- | --- |
| E01 | Yesterday I go to the market with my mom. | past tense | went |
| E02 | I am very interesting in music. | -ed / -ing adjective | interested |
| E03 | She don't like coffee. | subject–verb agreement | doesn't |
| E04 | I have been to Da Lat last summer. | present perfect with a past time | went / was |
| E05 | My brother is more taller than me. | double comparative | taller |
| E06 | I am living in Ho Chi Minh City since 2015. | present perfect continuous | have lived / have been living |
| E07 | Can you explain me how to cook pho? | verb pattern | explain to me / explain how |
| E08 | I didn't went to school today. | past after "didn't" | didn't go |
| E09 | There is many people in my class. | there are + plural | there are |
| E10 | I look forward to meet you. | look forward to + -ing | meeting |

**L — level comparison (SC-006).** Each invites a reply of several sentences.

| ID | Learner message |
| --- | --- |
| L01 | What do you usually do at the weekend? |
| L02 | Tell me about your favourite food. |
| L03 | I want to travel next year. Where should I go? |
| L04 | What do you think about social media? |
| L05 | I started learning to play the guitar. |
| L06 | Do you like living in a big city? |
| L07 | My job is very stressful these days. |
| L08 | What was the best film you watched recently? |
| L09 | Is it better to study alone or with friends? |
| L10 | How do you relax after a long day? |

### Review table

One row per message and level. Checks:

- **≤3**: the reply has 3 sentences or fewer (SC-004).
- **?**: the reply ends with a question (SC-004).
- **Recast**: E rows only; the reply contains the expected form (SC-005).
- **No lecture**: E rows only; no grammar explanation and none of "mistake", "wrong",
  "incorrect" about the learner (SC-005).
- **Words/sentence** and **Uncommon words**: L rows only; average words per sentence, and words
  outside the ~3,000 most common English words (SC-006).

| ID | Level | Reply | ≤3 | ? | Recast | No lecture | Words/sentence | Uncommon words |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E01 | A2 | | | | | | — | — |
| E01 | C1 | | | | | | — | — |
| … | | | | | | | | |
| L01 | A2 | | | | — | — | | |
| L01 | C1 | | | | — | — | | |
| … | | | | | | | | |

### Summary

| Criterion | Target | Result | Pass |
| --- | --- | --- | --- |
| SC-004 replies with ≤ 3 sentences | ≥ 95 % of 40 | | |
| SC-004 replies ending with a question | ≥ 70 % of 40 | | |
| SC-005 replies with the corrected form | ≥ 80 % of 20 | | |
| SC-005 replies with a lecture or a forbidden word | 0 | | |
| SC-006 L prompts where A2 has shorter sentences and fewer uncommon words than C1 | ≥ 8 of 10 | | |

Review date: — · Model: — · Bundle: `free@2` · Reviewer: —

Not run yet: it needs a Gemini key. It is scheduled with the time-to-first-words measurement
(SC-002) in the Polish phase (T083).
