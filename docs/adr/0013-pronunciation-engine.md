# ADR-0013: OpenPronounce behind a scoring port, a fake for tests, hints as rules, progress by events

- **Status**: accepted (the engine adapter and its measured numbers wait for phase 3, see "Still to measure")
- **Date**: 2026-12-15
- **Related**: SD-14, SD-20; feature `008-pronunciation-practice` (FR-001–FR-025,
  SC-001–SC-010), research R1, R2, R4, R5, R8, tasks T017–T022, T085

## Context (Bối cảnh)

Pronunciation practice must tell a Vietnamese learner **which word and which sound** was wrong, not only give a
number. That needs a model that compares the sounds heard with the sounds expected, and the pieces around it
pull in different directions:

- **A heavy model, a light CI.** The scoring engine downloads about 2.4 GB of Wav2Vec2 checkpoints and is slow
  on a laptop CPU. CI, a laptop without the models and every unit test must still run the whole service.
- **No invented scores** (FR-024, SC-010). A score, a colour or a tip may only come from the engine on the
  learner's own recording; a speech-to-text match alone is not a basis.
- **Privacy** (FR-017). Recordings are never kept or logged; the service stays stateless (SD-14).
- **Progress without coupling.** Scores must reach the learner's progress without pronunciation-svc owning a
  database or waiting for user-svc.

One developer, one instance of each service in the demo, a public repository, a laptop-only demo.

## Decision (Quyết định)

**Engine: the `openpronounce` package, behind `PronunciationAssessor`.** `assess(waveform, expected_text)` returns
total, accuracy, fluency and prosody scores (0–100), every word with a confidence that human raters would reject
it, the expected and heard sounds of each wrong word, an audio-quality verdict (`silent`, `too_short`, `noisy`…)
and the pitch (`prosody.f0`) of the recording. An adapter turns that into the engine-neutral `RawAssessment`;
`rating.py` turns it into what the browser receives. `FakeAssessor` fills the same port (scripted numbers,
`FAKE_WRONG_WORDS`) for tests, CI and interface demos. `ASSESSOR_ENGINE` chooses one (Factory Method), and
**the fake is refused when `NODE_ENV=production`** by both the settings and the factory.

**Version and licence.** The version is pinned when the adapter lands (phase 3, in `uv.lock`). OpenPronounce
0.5 and later is AGPL-3.0 (0.1–0.4 are MIT), with a paid commercial licence. EchoLingo's repository is public and
the package is used unmodified, so the AGPL network clause is met by publishing the source; if the repository
ever became private, the licence or the engine would have to change. The dependency is an optional extra
(`engine`), so the default install, CI and every test do not pull it in.

**Models and CPU.** Models live in the existing `model-cache` volume (`MODEL_CACHE_DIR`, `HF_HOME`), loaded once
in the lifespan and warmed up (Singleton); `/health` stays `starting` until then and compose gives the first
start 900 s. torch comes from the CPU wheel index (no CUDA download). `PRONUNCIATION_FAST=true` loads one
checkpoint instead of two: faster, a little less exact; it is the fallback if SC-002 (8 s) is missed.

**Bounded scoring.** `ConcurrencyLimitedAssessor` (Decorator) allows `ASSESS_CONCURRENCY` runs, `ASSESS_QUEUE_MAX`
waiting and `ASSESS_TIMEOUT_SEC` each; the next request gets 503 `ASSESS_BUSY` with `Retry-After`, a slow one 504.
An engine that raises while scoring becomes 503 `UPSTREAM_UNAVAILABLE` with no score in the body; only the kind of
failure is logged.

**Hints as rules.** Each Vietnamese-learner problem is a `HintRule` (Strategy) that reads the wrong sounds of a
word and its spelling; the `HintEngine` merges the matches, one hint per group, worst first. The Vietnamese
wording and the mouth drawings are static content owned by the service (JSON and original SVG), reviewed by hand.

**Model line and pitch.** The model voice is speech-svc's `/tts` through a `ReferenceAudio` port; its pitch is
scored once per `(sentence, speed)` and remembered (Decorator). If it cannot be had, `pitch.reference` is null
and the page says so; the score and tips still arrive.

**Progress by event.** After a scored attempt of quality `ok`, a background task publishes
`pronunciation.assessed` (3 tries, 60 s) and forgets it; user-svc consumes it into `progress_daily` and
`pronunciation_group_scores` in one transaction guarded by the event id (`processed_events`).

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| A cloud scoring API (for example Azure Pronunciation Assessment) | No model to host, mature | A key and a bill; the learner's voice leaves the machine | Breaks FR-017 and the laptop-only demo |
| Our own Wav2Vec2 phoneme comparison | No licence question, full control | Weeks of work to reach what the package already does (alignment, confidence, scores from human ratings) | One developer; the engine is behind a port, so it can still be replaced |
| `pronounce-assess` | Lighter | Version 0.1.0, early, licence unknown | Too little to rely on for a graded demo |
| Speech-to-text and compare the words | Reuses speech-svc, tiny | Says nothing about sounds; a clearly spoken wrong sound can still be transcribed right | Cannot give "expected sounds vs heard" and breaks FR-024 |
| Keep scores in pronunciation-svc | No event, no consumer | A database for a stateless service; scores split from the rest of the progress | SD-14 and clarified scope: progress belongs to user-svc |
| An outbox in pronunciation-svc so no attempt is ever lost | Exactly once across restarts | Needs a database | Accepted loss: only an attempt whose retry window (60 s) overlaps a restart |
| One `if` per sound problem in a hint function | Short | A growing switch; every new rule edits the same function | Rules behind one interface keep Open/Closed |

## Consequences (Hệ quả)

- **Easier**: every test and CI run uses the fake, no download, no torch; a new hint is one class and one registry
  line; a better engine is one adapter and one factory line; the service has no database and no stored audio.
- **Harder**: the first start downloads about 2.4 GB and may take minutes (compose `start_period` 900 s); the real
  engine is only exercised by tests marked `slow` with `REAL_PRONUNCIATION=1`, so CI cannot catch a break in it.
- **AGPL**: the public-repository condition above; the package is never modified or vendored.
- **Limits**: one scoring slot and a short waiting room by default; the thresholds `RATING_YELLOW` and `RATING_RED`
  and the IPA assumptions of the hint rules were written against the engine's documentation, not against real
  output yet.
- **Still to measure (phase 3 and the owner acceptance task)**: time per sentence (decode, assess, reference) and
  peak memory on the demo machine with `scripts/measure-pronunciation.mjs`; whether `phones[]` is present for every
  wrong word; the exact `reasons` strings; the thresholds on 20 recordings (SC-002, SC-003). No spike number is
  claimed here because none has been measured.
- **We would notice it was wrong if** a 10-word sentence needs more than about 6 s of engine time (then: fast
  mode, and if still slow amend SC-002), if wrong words come back without sounds (then: our own alignment as the
  documented fallback), or if the licence terms stop fitting the repository.
