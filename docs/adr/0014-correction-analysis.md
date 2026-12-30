# ADR-0014: Mistakes found by a parallel structured call, a closed list of categories, one policy per mode, the mode in the profile

- **Status**: accepted (accuracy and timing on the real model still to measure, tasks T058 and T059)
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
before. `DeliverCorrectionsStep` starts the second half beside the reply too: once the analysis answers, it saves
the mistakes and sends the cards. `AwaitCorrectionsStep`, after the reply is written, holds `done` back for the
part the reply did not cover. Only the limit `CORRECTION_ANALYSIS_TIMEOUT_MS` (4 s, counted from the start of the
analysis) ends the call. A late or failed analysis means no card for that message and a log line with the kind of
failure only. The analyser knows only the `StructuredLlm` port (the same one as topic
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
`cardShown`, then sends the cards as one `corrections` event as soon as they are known and always **before**
`done` (so the learner never sees the reply finish and a card jump in). Until 2026-12-25 the event waited for the
last audio of the reply; a card known after 2 s could then be seen after 8 s (SC-003). When the learner presses
Stop, talks over the partner or loses the connection, or the reply fails, the turn ends at once but the delivery
goes on: the message is stored, so its mistakes are saved and a reload shows the cards (FR-006, FR-019). `GET /sessions/:id/mistakes` lists them; a dismissed one stays saved but is
hidden from the list. A failure anywhere in these steps ends in "no card", never in a failed reply (FR-026).

**Spoken messages are corrected as they were said (2026-12-29).** Speech recognition repairs grammar, so a missing -ed or
-s never reached the analysis. `TranscribeAudioStep` now asks `POST /assess/endings` of pronunciation-svc, whose sound model
knows no grammar, and takes off the endings that were not said before the text is shown, stored and analysed. It is done
before the reply and not beside it, so the message on the page and the card always quote the same words; the price is about
0.1 s for each second of speech. When it fails, the recognised text is used. A larger Whisper model and a prompt with learner
mistakes were tried and rejected (`docs/metrics.md`, "Spoken grammar mistakes").

**"Say it again".** `POST /assess/custom` of pronunciation-svc scores a recording against any sentence of 1–200
characters with the feature 008 engine, keeps nothing and sends no progress event. It answers `matchesSentence`:
true when the engine does not report a mismatch, at least 80 % of the words were heard and the overall score is at
least 30. A different sentence gets no score.

*Checked on the real engine (T054, 2026-12-22)* with 10 corrected sentences of the keyed set read by the two offline
Windows voices, so synthetic speech and not learners:

| What was said | Confirmed with the 80 % rule alone | Confirmed with the minimum score too | Overall score |
| --- | --- | --- | --- |
| The corrected sentence | 10 of 10 | 10 of 10 | 74–82 |
| Another sentence (every pair of the 10) | 20 of 90 | 0 of 90 | at most 18 |
| The first 70 % of the sentence | 2 of 10 | 2 of 10 | 19–58 |
| The first half | 0 of 10 | 0 of 10 | 10–43 |
| Silence | 0 of 1 | 0 of 1 | 0 |
| The sentence with the mistake still in it | 9 of 10 | 9 of 10 | 47–79 |

The 80 % rule alone was not enough: the engine aligns any speech to the words asked for and often "hears" most of them.
A clip with every final sound dropped scores 47, so 30 leaves room for a weak accent. The last row is a limit, not a
fault of the threshold: a mistake of one word is a small difference, so repeating it is still confirmed.

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Ask the reply model to correct inside its own answer | One call, no extra cost | The correction is prose, so no card, no saved list, and the reply gets longer; Fluency First needs a recast, the others need data | Cannot give four lines, kinds or a saved list |
| Wait for the analysis, then reply | Cards and reply arrive together | Every reply is slower by the analysis time | Breaks FR-007 and SC-003 |
| A second request from the web for the cards | Reply untouched | An extra endpoint, polling, and a card can arrive after the learner moved on | More moving parts, worse screen |
| The mode on the session row | Natural place for "this session" | Two places to change, a new endpoint; the learner expects the choice to stay | A profile field already reaches every device |
| Free-text categories | The model can say anything | Cannot count a repeat reliably; the list of mistakes cannot group | A closed list of 14 is enough for Balanced's "repeated" |
| An `if` on the mode in the step | Short | Every new mode edits the same code | One class per mode keeps Open/Closed |

### Update 2026-12-29: the partner's own explanations are read again

- A reply that explains a word or a rule can teach something wrong, and nobody but the learner reads it. `CheckExplanationStep` asks the
  analysis model to answer the question itself first and then judge the reply. When the reply is wrong, a line "Sửa lại: …" is added under it.
- The line is part of the reply, so it needs no new event, no new column and no new screen, and the model sees it in its next turn.
- Only such replies are checked. The words are on the page already, but the turn ends up to `CORRECTION_ANALYSIS_TIMEOUT_MS` later. A check that
  fails changes nothing.
- With one local model the partner checks itself and can repeat its own mistake; with Gemini the check is another model.

### Update 2026-12-29: a local model looks twice at its corrections

- `qwen2.5-echo` "corrected" 15 of 50 right sentences. When the local model gave the answer (also when it only stands in for Gemini) the analyser now asks again, for each correction,
  which of the two sentences is right, and keeps the card only when the learner's sentence is wrong and the new one is right. No answer means no card.
- Asked "is this sentence correct?" the model approved half of the real mistakes; asked to compare two sentences it does not.
- Gemini is not asked again: it had 0 of 50 false corrections, and its free requests are few.
- A correction that is only a part ("the tallest") is put back into the message by code, for every model.
- The second look has its own `CORRECTION_ANALYSIS_TIMEOUT_MS`, so with a local model a card can come up to twice that limit after the message.

### Update 2026-12-29: small steps for a local model

- One answer that finds, sorts and explains is too much for a 7B model. When the local model answered, `LocalReview` now works in small steps: the model writes the message
  again without mistakes; code (`sentence-edits.ts`) finds the changed places, also in the corrections of the list; the model compares each place with
  what the learner said (the second look above); the model chooses the reason.
- The reasons are written by a person (`grammar-notes.ts`), and code lets the model choose only notes that fit the changed words. When none fits, the card says only what
  was changed. The rule names are then always the same, which helps to find earlier mistakes of the same rule.
- Voting between several rewrites was tried and was not better. An instruction with all grammar notes for the whole message was tried before and helped little.
- Price: one more model call for a right message, three or more for a message with mistakes. They cost no money but take time; the reply does
  not wait for them, `done` and the cards do.
- Gemini still answers in one call.

### Update 2026-12-30: only the rewritten message proposes a card

- On sentences of real learners (`docs/metrics.md`) the list of the local model was the main source of wrong cards, and the check often agreed with
  them. Now a card needs the rewritten message; the list only lends its more natural wording.
- On 240 new sentences right sentences "corrected" fell from 15 % to 7 %, and wrong sentences with a right card fell from 69 % to 63 %. A wrong
  correction is worse for a learner than a missed one, so the loss is accepted.
- Voting between more rewrites was tried again on these harder sentences: two more calls for no gain, so it is still not used.

### Update 2026-12-30: a second model must agree

- The rewrite and the check of a local model are the same model, so it often agrees with its own mistake. `LocalReview` now also asks **GECToR**
  (Omelianchuk and others, 2020), a small model that only marks words to change and does nothing else. It runs in `pronunciation-svc`
  (`POST /assess/grammar`), which has PyTorch already.
- Rule: a place the language model changed gets a card only when GECToR finds a change there *possible* (0.35 on its bias towards "leave
  it"); a change GECToR is *certain* of (0.5) is added. All of them still pass the check. The two numbers were chosen on known sentences.
- On 120 wrong and 120 right sentences that were not used to choose the rule: 96 % of the cards are right (before 85 %), 1 right sentence harmed
  (before 8), and 65 wrong sentences with a right card (before 76). Fewer cards, but cards that can be trusted.
- The second model is an opinion, not a need. Without the files, after 4 s or after an error, the rule of the update above applies. Port
  `GrammarChecker`, adapter `HttpGrammarChecker`. Gemini's answers do not use it.
- A word that is not in the dictionary (`apps/conversation-svc/dictionary/`) is called a spelling mistake by code; the model is not asked for the reason.
- The natural sentence on the card is replaced by the plain correction when it is only a piece of a sentence or GECToR would change it.
- Tried and not used: asking the language model separately about tense and about articles. One gave more wrong cards, the other one more
  article of 89.

### Update 2026-12-30: the larger GECToR of 2024, and places worth a second look

- The first GECToR (RoBERTa base, 2020) is replaced by the one of 2024 (RoBERTa large, Omelianchuk and others, "Pillars of Grammatical Error
  Correction"). The rule stays; *possible* is now 0.2 and *certain* 0.5, chosen on known sentences again. The numbers are in `docs/metrics.md`.
- Price: 1.4 GB on disk instead of 0.5, about 3 GB of memory for `pronunciation-svc`, 0.1 to 0.5 s a message on a CPU. A message in which
  nothing is possible is read once, not twice.
- A place that one of the two models would change, but that gets no card, is a **doubt**. In Accuracy First at most two are shown under the message
  ("Bạn xem lại chỗ này nhé"), with the place only: no correction, and a line that says the app is not sure. They are not saved and do not count as
  weak points. The other modes do not show them, because they interrupt less on purpose.
- Tried and not used: twelve examples of mistakes in the rewrite instruction. Better on known sentences, no better on new ones.

### Update 2026-12-30: the question before is read too

- "I go to the market." is right alone and wrong after "What did you do yesterday?". Every step above saw the message alone, so these mistakes
  were missed. With a local model `LocalReview` now also takes the last question of the partner's message just before.
- One narrow request (`answer-rewrite`): does the time of the verbs, and he, she, it or they, fit the question? The general request with the question
  in front of it was tried first: it rewrote the question itself or put its words into right answers.
- GECToR cannot agree here, because it reads one sentence. So a card needs three other things: code finds the same verb in another form or another
  person (`answer-edit.ts`), the comparison says the learner's answer is wrong, and a second question says it cannot stay. The last one is there
  because "No, he lives in another city." is right after "Did he go with you?".
- The reason on the card is written by a person and chosen by code. Without a question nothing more is asked.
- Gemini does not get the question: this was not measured with it.

**The model files are not in this repository** (1.4 GB). Put these five in `~/.cache/gector-2024` (or the folder in `GRAMMAR_MODEL_DIR`):

| File | From |
| --- | --- |
| `gector-2024-roberta-large.th` | the link in the README of <https://github.com/grammarly/pillars-of-gec> |
| `labels.txt` | `data/output_vocabulary/` of <https://github.com/grammarly/gector> |
| `verb-form-vocab.txt` | `data/` of <https://github.com/grammarly/gector> |
| `vocab.json`, `merges.txt` | `roberta-base` on Hugging Face |

Licence: the code of GECToR is Apache 2.0, but its authors do not state a licence for the weights, and a retrained copy by others is for
non-commercial use only. Use them for study; ask before anything commercial.

## Consequences (Hệ quả)

- **Easier**: a new mode is one policy class and one registry line; tests and CI run on the fake analysis, with
  scripted answers per sentence; the saved list needs no extra work for feature 010.
- **Harder**: one more model call per learner turn, so the free-tier request limit is reached sooner (the
  measuring scripts wait between turns); the analysis is only as good as the model, so SC-001 is measured, not assumed.
- **Limits**: the analysis time limit, the 80 % rule and the minimum score of 30 are not tuned on real learners; "Say it
  again" checks that the sentence was said, not that the corrected word replaced the wrong one.
- **Measured** with `gemini-3.1-flash-lite` (`docs/metrics.md`): 47 of 50 mistaken sentences corrected and no correct one
  touched (2026-12-24, SC-001 met, when the provider answers); the reply is not slower and 19 of 20 messages had their card
  within 4 s (2026-12-25, SC-003 met; 7 of 10 while the cards still waited for the end of the reply). A card lost to a late
  analysis is not a lost mistake: the report of the session still lists it. The engine numbers of "Say it again" are above.
