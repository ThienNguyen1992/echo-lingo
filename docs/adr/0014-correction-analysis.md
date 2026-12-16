# ADR-0014: Mistakes found by a parallel structured call, a closed list of categories, one policy per mode, the mode in the profile

- **Status**: accepted (accuracy and timing on the real model still to measure, tasks T058 and T059; the
  80 % rule of "Say it again" still to check on the real engine, task T054)
- **Date**: 2026-12-16
- **Related**: SD-20; feature `012-correction-modes` (FR-001–FR-028, SC-001–SC-009), research R1, R2, R3, R5, R8,
  tasks T013–T021, T054, T058, T059

## Context (Bối cảnh)

The learner picks how the partner corrects them: Fluency First (never interrupt, save for the report), Balanced
(a card for an important mistake, at most one per turn) and Accuracy First (a card for every mistake, at most
three). The pieces pull in different directions:

- **The reply must not wait.** The partner's first words must come as fast as without corrections (SC-003:
  at most 0.5 s slower, a card within 4 s in 9 of 10 messages).
- **A mistake must be a mistake of the learner's words.** A card quotes what the learner wrote, so a model that
  invents text, or finds a "mistake" in a correct sentence, breaks trust (SC-001: at least 80 % found, at most
  5 of 50 correct sentences touched).
- **Three behaviours, one pipeline.** Each mode decides only *which* found mistakes get a card; finding,
  saving and listing them is the same work (FR-013: every mistake is saved in every mode, for feature 010).
- **A switch in the middle of a session** applies from the very next message (FR-002), on any device (FR-003).
- **Privacy** (FR-028). What the learner said and what was corrected is never logged.

One developer, a public repository, a laptop demo with a free-tier model.

## Decision (Quyết định)

**A separate structured call, started beside the reply.** `StartAnalysisStep` starts `MistakeAnalyser.analyse`
right after the learner message is stored, as a promise that is not awaited. The partner's reply streams as
before. `DeliverCorrectionsStep` awaits the promise after the reply is written, so it only waits for the part
the reply did not cover. The call is aborted by its own limit `CORRECTION_ANALYSIS_TIMEOUT_MS` (4 s, counted from
the start of the analysis) and by Stop. A late or failed analysis means no card for that message and a log line
with the kind of failure only. The analyser knows only the `StructuredLlm` port (the same one as topic
generation), so tests and CI use the fake.

**Closed categories, checked after parsing.** The model answers `{ mistakes: [...] }` under a JSON schema made
from zod. Each item has the wrong part (`wrong`), the corrected sentence, a more natural way, an explanation in
Vietnamese, a kind (`grammar` or `wording`; pronunciation comes from the score, not from the model), one of 14
categories and whether it changes the meaning. After parsing, `acceptableMistakes` drops an item whose `wrong`
is not in the message, whose texts are too long or missing, or whose corrected sentence equals the message, keeps
at most 5, and orders them by position. A message of fewer than two words, or without letters, is not sent at all.

**One policy per mode (Strategy).** `CorrectionPolicy` picks the cards from the found mistakes;
`FluencyFirstPolicy` (none), `BalancedPolicy` (at most one: a mistake that changes the meaning, or one whose
category was seen earlier in the session) and `AccuracyFirstPolicy` (all, at most three, the rest counted in
`hiddenCount`). `PolicyRegistry` finds the policy by mode; there is no `switch` on the mode anywhere else.

**The mode lives in the profile.** `correctionMode` is a field of the user-svc profile (default `balanced`),
changed with the existing `PATCH /users/me`. `ResolveCorrectionModeStep` reads it at the start of every turn and
never caches it, so a switch made on the settings page or in the chat header applies to the next message and
survives reload, sign-out and another device. The mode in force is copied onto each saved mistake.

**Every mistake is saved, card or not.** `DeliverCorrectionsStep` saves all found mistakes in one write with
`cardShown`, then sends the cards as one `corrections` event, **before** `done` (so the learner never sees the
reply finish and a card jump in). `GET /sessions/:id/mistakes` lists them; a dismissed one stays saved but is
hidden from the list. A failure anywhere in these steps ends in "no card", never in a failed reply (FR-026).

**"Say it again".** `POST /assess/custom` of pronunciation-svc scores a recording against any sentence of 1–200
characters with the feature 008 engine, keeps nothing and sends no progress event. It answers `matchesSentence`:
true when the engine does not report a mismatch and at least 80 % of the words were heard. A different sentence
gets no score.

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Ask the reply model to correct inside its own answer | One call, no extra cost | The correction is prose, so no card, no saved list, and the reply gets longer; Fluency First needs a recast, the others need data | Cannot give four lines, kinds or a saved list |
| Wait for the analysis, then reply | Cards and reply arrive together | Every reply is slower by the analysis time | Breaks FR-007 and SC-003 |
| A second request from the web for the cards | Reply untouched | An extra endpoint, polling, and a card can arrive after the learner moved on | More moving parts, worse screen |
| The mode on the session row | Natural place for "this session" | Two places to change, a new endpoint; the learner expects the choice to stay | A profile field already reaches every device |
| Free-text categories | The model can say anything | Cannot count a repeat reliably; the list of mistakes cannot group | A closed list of 14 is enough for Balanced's "repeated" |
| An `if` on the mode in the step | Short | Every new mode edits the same code | One class per mode keeps Open/Closed |

## Consequences (Hệ quả)

- **Easier**: a new mode is one policy class and one registry line; tests and CI run on the fake analysis, with
  scripted answers per sentence; the saved list needs no extra work for feature 010.
- **Harder**: one more model call per learner turn, so the free-tier request limit is reached sooner (the
  measuring scripts wait between turns); the analysis is only as good as the model, so SC-001 is measured, not assumed.
- **Limits**: the analysis time limit and the 80 % rule are defaults, not tuned on real learners.
- **Measured**: no real-model number yet. Task T058 (`scripts/eval-corrections.mjs`, 100 keyed sentences in
  `apps/conversation-svc/test/fixtures/correction-set.json`) records SC-001 and task T059
  (`scripts/measure-corrections.mjs`) records SC-003, both in `docs/metrics.md`; task T054 records the engine
  numbers of "Say it again" here.
