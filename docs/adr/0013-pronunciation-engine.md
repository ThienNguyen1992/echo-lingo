# ADR-0013: OpenPronounce behind a scoring port, a fake for tests, hints as rules, progress by events

- **Status**: accepted (engine spike done 2026-12-15 on synthetic clips; accuracy on real learners still to measure)
- **Date**: 2026-12-15
- **Related**: SD-14, SD-20; feature `008-pronunciation-practice` (FR-001–FR-025,
  SC-001–SC-010), research R1, R2, R4, R5, R8, tasks T017–T022, T085

## Context (Bối cảnh)

Pronunciation practice must tell a Vietnamese learner **which word and which sound** was wrong, not only give a
number. That needs a model that compares the sounds heard with the sounds expected, and the pieces around it
pull in different directions:

- **A heavy model, a light CI.** The scoring engine downloads Wav2Vec2 checkpoints (about 1.2 GB each, 2.4 GB
  for both) and runs on a laptop CPU. CI, a laptop without the models and every unit test must still run the whole service.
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

**Version and licence.** Version **1.1.0**, pinned in `uv.lock`. Its metadata says AGPL-3.0-or-later (0.5 and
later are AGPL; 0.1–0.4 were MIT), with a paid commercial licence. EchoLingo's repository is public and
the package is used unmodified, so the AGPL network clause is met by publishing the source; if the repository
ever became private, the licence or the engine would have to change. The dependency is an optional extra
(`engine`), so the default install, CI and every test do not pull it in.

**Models and CPU.** Models live in the existing `model-cache` volume (`MODEL_CACHE_DIR`, `HF_HOME`), loaded once
in the lifespan and warmed up (Singleton); `/health` stays `starting` until then and compose gives the first
start 900 s. torch comes from the CPU wheel index (no CUDA download). The engine is always called with
`acoustic=False, transcription=False, prosody=False` (the setting `PRONUNCIATION_FAST` was removed: it would
have switched nothing). Reasons, from the spike: the default mode makes a reference voice through **Google's
TTS over the network** (text leaves the machine and the internet is needed), loads a second 1.2 GB checkpoint
for word transcription (which this service must not use to score, FR-024) and gives the same trained scores
and word reports as the mode used here; only the phone recogniser `facebook/wav2vec2-lv-60-espeak-cv-ft`
(about 1.2 GB) is loaded. English phonemes come from the bundled CMUdict, so `espeak-ng` is not needed to score.
The engine's own pitch has no gaps and a 32 ms hop, so the pitch comes from the service's own pYIN
(`librosa`, 20 ms hop, `None` where unvoiced), which keeps the chart's gaps (FR-009).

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
- **Harder**: the first start downloads about 1.2 GB and took 51 s on the development laptop with a fast link
  (14 s from the cache; compose `start_period` 900 s covers a slow link); the real engine is only exercised by
  tests marked `slow` with `REAL_PRONUNCIATION=1`, so CI cannot catch a break in it. CI installs the `engine`
  extra (torch CPU) with `uv sync --all-extras`, which makes its Python job longer.
- **AGPL**: the public-repository condition above; the package is never modified or vendored.
- **Limits**: one scoring slot and a short waiting room by default; the thresholds `RATING_YELLOW` and `RATING_RED`
  are the documented defaults, not tuned on real learners.
- **Spike numbers (2026-12-15, development laptop, CPU, three synthetic clips of 2.2–2.4 s, see research.md
  "Spike results")**: scoring takes **0.5–0.8 s** per sentence; peak memory of the process **1.8 GB**; load
  with the model cached 14 s. A 10-word sentence is about twice as long, so SC-002 (8 s) stands with a wide
  margin. `phones[]` was present for every word, so the self-written alignment (PR-08) is **not needed**.
- **Findings that shaped the adapter**: the word-level `confidence` stays near 0 when a sound is clearly
  replaced (/θ/ heard as /t/: word 0.006, sound 0.603), so a word takes the highest confidence of its differing
  sounds; a differing sound below 0.5 is shown as right; the engine's `reasons` are free text, reduced to the
  one code `mismatch`.
- **Still to measure (owner acceptance task T090)**: the thresholds and the share of false alarms on real
  learners. On the clean synthetic clip the final /z/ of "is" was heard as missing with confidence 0.83, so a
  clean reading can already show one red word.
- **We would notice it was wrong if** wrong sounds are not caught on real learners (then: tune the thresholds,
  and if still poor a second engine behind the same port), or if the licence terms stop fitting the repository.
